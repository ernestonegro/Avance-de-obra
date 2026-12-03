import { useCallback, useMemo, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, FolderOpen, Camera, ClipboardList, Users, Printer, AlertTriangle, MapPin } from 'lucide-react'
import { useParteDiario } from '../../hooks/useParteDiario'
import { useObraActiva, useProyectos } from '../../hooks/useProyectos'
import { urlFoto } from '../../lib/supabase'
import { etiquetaEtapa, estadoPorValor } from '../../lib/constantes'
import { tituloDia, tituloDiaCompleto, hora } from '../../lib/fechas'
import TarjetaAvance from './TarjetaAvance'
import Lightbox from './Lightbox'
import Aviso from '../../components/ui/Aviso'
import { Skeleton, SkeletonTarjetaAvance } from '../../components/ui/Skeleton'

const RE_DIA = /^\d{4}-\d{2}-\d{2}$/
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ALERTAS = new Set(['requiere_material', 'demora_imprevisto'])

function Kpi({ icono: Icono, valor, etiqueta }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-neutral-200 lg:p-4">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-neutral-950 text-yellow-400">
        <Icono className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-2xl leading-none font-black">{valor}</p>
        <p className="truncate text-sm font-bold text-neutral-600">{etiqueta}</p>
      </div>
    </div>
  )
}

export default function ParteDiario() {
  const { fecha } = useParams()
  const [params] = useSearchParams()
  const [obraActiva] = useObraActiva()
  const { proyectos } = useProyectos()
  const obraId = [params.get('obra'), obraActiva].find((v) => v && RE_UUID.test(v)) || ''
  const diaValido = RE_DIA.test(fecha ?? '')

  const { avances, cargando, error, recargar, quitar, anterior, siguiente } = useParteDiario(obraId, fecha)
  const obra = proyectos.find((p) => p.id === obraId) ?? avances[0]?.proyecto

  // Todas las fotos del día juntas; cada una recuerda de qué registro viene (para el visor).
  const fotos = useMemo(() => avances.flatMap((a) => a.fotos.map((f) => ({ ...f, avance: a }))), [avances])
  const etapas = [...new Set(avances.map((a) => a.etapa))]
  const autores = [...new Set(avances.map((a) => a.autor_nombre))]
  const alertas = avances.filter((a) => ALERTAS.has(a.estado))

  const [visor, setVisor] = useState(null)
  const abrirDesdeRegistro = useCallback((avance, i) => setVisor(fotos.findIndex((f) => f.id === avance.fotos[i].id)), [fotos])

  if (!diaValido || !obraId) return <Navigate to="/" replace />

  const titulo = tituloDia(fecha)
  const enlaceDia = (d) => `/dia/${d}?obra=${obraId}`
  const navDias = (
    <div className="no-imprimir flex gap-2">
      <Link
        to={anterior ? enlaceDia(anterior) : '#'}
        aria-disabled={!anterior}
        className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl px-3 font-bold ring-2 ring-neutral-950 sm:flex-none ${anterior ? 'bg-white hover:bg-neutral-50' : 'pointer-events-none opacity-30'}`}
      >
        <ChevronLeft className="size-5" aria-hidden /> Día anterior
      </Link>
      <Link
        to={siguiente ? enlaceDia(siguiente) : '#'}
        aria-disabled={!siguiente}
        className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl px-3 font-bold ring-2 ring-neutral-950 sm:flex-none ${siguiente ? 'bg-white hover:bg-neutral-50' : 'pointer-events-none opacity-30'}`}
      >
        Día siguiente <ChevronRight className="size-5" aria-hidden />
      </Link>
    </div>
  )

  return (
    <div className="space-y-5 lg:space-y-6">
      <Link to={`/?obra=${obraId}`} className="no-imprimir inline-flex min-h-11 items-center gap-2 font-bold text-neutral-700 hover:text-neutral-950">
        <ArrowLeft className="size-5" aria-hidden /> Volver a la bitácora
      </Link>

      {/* Encabezado del parte */}
      <header className="overflow-hidden rounded-2xl bg-neutral-950 text-white shadow-sm">
        <div className="franja-obra h-2" aria-hidden />
        <div className="flex flex-wrap items-end justify-between gap-4 p-5 lg:p-6">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-bold tracking-widest text-yellow-400 uppercase">
              <FolderOpen className="size-4" aria-hidden /> Parte diario
            </p>
            <h1 className="mt-1 text-2xl leading-tight font-black lg:text-4xl">{tituloDiaCompleto(fecha)}</h1>
            {obra && (
              <p className="mt-1 text-lg font-bold text-neutral-200">
                {obra.nombre}
                {(titulo === 'Hoy' || titulo === 'Ayer') && <span className="ml-2 rounded-full bg-yellow-400 px-2 py-0.5 text-sm text-neutral-950">{titulo}</span>}
              </p>
            )}
            {obra?.direccion && (
              <p className="mt-0.5 flex items-center gap-1 text-neutral-400">
                <MapPin className="size-4 shrink-0" aria-hidden /> {obra.direccion}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={cargando || !avances.length}
            className="no-imprimir inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 font-bold text-neutral-950 transition hover:bg-yellow-400 disabled:opacity-50"
          >
            <Printer className="size-5" aria-hidden /> Imprimir / PDF
          </button>
        </div>
      </header>

      {navDias}

      {error && (
        <Aviso
          tipo="error"
          accion={
            <button onClick={recargar} className="min-h-11 px-2 font-bold underline">
              Reintentar
            </button>
          }
        >
          {error}
        </Aviso>
      )}

      {cargando && !avances.length ? (
        <div className="space-y-4" aria-busy="true" aria-label="Cargando parte diario">
          <div className="grid grid-cols-3 gap-3">
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
          </div>
          <SkeletonTarjetaAvance />
        </div>
      ) : !error && !avances.length ? (
        <div className="space-y-3 rounded-2xl bg-white px-4 py-12 text-center shadow-sm ring-1 ring-neutral-200">
          <p className="text-lg font-bold">No hay registros este día.</p>
          <Link to={`/?obra=${obraId}`} className="font-bold underline">
            Volver a la bitácora
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Kpi icono={ClipboardList} valor={avances.length} etiqueta={`registro${avances.length !== 1 ? 's' : ''}`} />
            <Kpi icono={Camera} valor={fotos.length} etiqueta={`foto${fotos.length !== 1 ? 's' : ''}`} />
            <Kpi icono={Users} valor={autores.length} etiqueta={autores.join(', ')} />
          </div>

          {/* Resumen: qué se trabajó y qué quedó pendiente */}
          <section className="evitar-corte space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200 lg:p-5">
            <h2 className="text-lg font-black">Qué se hizo</h2>
            <div className="flex flex-wrap gap-1.5">
              {etapas.map((e) => (
                <span key={e} className="rounded-full bg-yellow-100 px-3 py-1 font-bold text-yellow-950 ring-1 ring-yellow-300">
                  {etiquetaEtapa(e)}
                </span>
              ))}
            </div>
            {alertas.length > 0 && (
              <ul className="space-y-1.5 border-t border-neutral-200 pt-3">
                {alertas.map((a) => (
                  <li key={a.id} className="flex gap-2 text-[0.95rem]">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-700" aria-hidden />
                    <span>
                      <strong>{estadoPorValor(a.estado).etiqueta}</strong> · {etiquetaEtapa(a.etapa)} ({hora(a.registrado_en)} h)
                      {a.comentario && <span className="text-neutral-700"> — {a.comentario}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Todas las fotos del día juntas */}
          {fotos.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-lg font-black">
                <Camera className="size-5" aria-hidden /> Fotos del día <span className="text-neutral-500">({fotos.length})</span>
              </h2>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
                {fotos.map((f, i) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setVisor(i)}
                    className="group evitar-corte relative aspect-square overflow-hidden rounded-xl bg-neutral-200"
                    aria-label={`Ampliar foto ${i + 1}: ${etiquetaEtapa(f.avance.etapa)}`}
                  >
                    <img
                      src={urlFoto(f.thumb_path)}
                      crossOrigin="anonymous"
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/75 to-transparent px-1.5 pt-4 pb-1 text-left text-[0.7rem] font-bold text-white">
                      {hora(f.avance.registrado_en)} · {etiquetaEtapa(f.avance.etapa)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Detalle de cada registro, en orden de hora */}
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-black">
              <ClipboardList className="size-5" aria-hidden /> Registros del día
            </h2>
            <div className="grid gap-4 xl:grid-cols-2">
              {avances.map((a) => (
                <div key={a.id} className="evitar-corte">
                  <TarjetaAvance avance={a} fotosCompactas onAbrirFoto={abrirDesdeRegistro} onBorrado={() => quitar(a.id)} />
                </div>
              ))}
            </div>
          </section>

          {navDias}
        </>
      )}

      {visor !== null && fotos[visor] && <Lightbox fotos={fotos} indice={visor} avance={fotos[visor].avance} onCerrar={() => setVisor(null)} />}
    </div>
  )
}
