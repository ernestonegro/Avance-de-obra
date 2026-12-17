import { useEffect, useMemo, useRef, useState } from 'react'
import { leerBorrador, borradorTieneContenido } from '../../lib/borrador'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, SearchX, MapPin, History } from 'lucide-react'
import { useFeedAvances } from '../../hooks/useFeedAvances'
import { useResumenObra } from '../../hooks/useResumenObra'
import ResumenObra from './ResumenObra'
import { useObraActiva, useProyectos } from '../../hooks/useProyectos'
import { claveDia } from '../../lib/fechas'
import { ETAPAS } from '../../lib/constantes'
import FiltrosFeed from './FiltrosFeed'
import CarpetaDia from './CarpetaDia'
import Aviso from '../../components/ui/Aviso'
import Boton from '../../components/ui/Boton'
import { SkeletonTarjetaAvance } from '../../components/ui/Skeleton'

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Valores inválidos en la URL (enlace viejo o editado a mano) romperían la consulta.
const obraValida = (v) => (v && RE_UUID.test(v) ? v : '')
const etapaValida = (v) => (ETAPAS.some((e) => e.valor === v) ? v : '')

/** Aviso de un avance que quedó sin enviar en este celular (se cerró la app, sin señal…). */
function AvisoBorrador() {
  const [borrador, setBorrador] = useState(null)
  useEffect(() => {
    leerBorrador().then((b) => borradorTieneContenido(b) && setBorrador(b))
  }, [])
  if (!borrador) return null
  const n = borrador.fotos.length
  return (
    <Link
      to="/nuevo"
      className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-neutral-950 bg-yellow-400 px-4 py-3 font-bold text-neutral-950 shadow-sm active:bg-yellow-500"
    >
      <History className="size-6 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        {borrador.registradoEn ? 'Tenés un avance a medio enviar' : 'Tenés un avance sin terminar'}
        {n > 0 && ` (${n} foto${n !== 1 ? 's' : ''})`}
        <span className="block text-sm font-medium">Tocá para {borrador.registradoEn ? 'terminar de enviarlo' : 'seguir cargándolo'}</span>
      </span>
    </Link>
  )
}

export default function FeedAvances() {
  const [params, setParams] = useSearchParams()
  const [obraActiva, setObraActiva] = useObraActiva()
  const { proyectos } = useProyectos()

  // Filtros en la URL: sobreviven a recargar la página y se pueden compartir.
  // Sin parámetro "obra" se usa la obra activa; "obra=" vacío significa "todas".
  const filtros = {
    obra: params.has('obra') ? obraValida(params.get('obra')) : obraValida(obraActiva),
    etapa: etapaValida(params.get('etapa')),
  }

  const cambiarFiltros = (nuevos) => {
    const p = new URLSearchParams()
    p.set('obra', nuevos.obra)
    if (nuevos.etapa) p.set('etapa', nuevos.etapa)
    setParams(p, { replace: true })
    if (nuevos.obra !== filtros.obra && nuevos.obra) setObraActiva(nuevos.obra)
  }

  const { avances, cargando, cargandoMas, hayMas, error, recargar, cargarMas } = useFeedAvances({
    proyectoId: filtros.obra,
    etapa: filtros.etapa,
  })

  // Una carpeta por día y obra (el parte diario). Mientras haya más páginas, el día más
  // viejo puede estar incompleto: se muestra recién cuando llega entero.
  const carpetas = useMemo(() => {
    const mapa = new Map()
    for (const a of avances) {
      const dia = claveDia(a.registrado_en)
      const k = `${dia}|${a.proyecto_id}`
      if (!mapa.has(k)) mapa.set(k, { clave: k, dia, avances: [] })
      mapa.get(k).avances.push(a)
    }
    const lista = [...mapa.values()]
    const dias = new Set(lista.map((c) => c.dia))
    if (hayMas && dias.size > 1) {
      const ultimo = lista[lista.length - 1].dia
      return lista.filter((c) => c.dia !== ultimo)
    }
    return lista
  }, [avances, hayMas])

  // Scroll infinito con fallback de botón.
  const centinela = useRef(null)
  useEffect(() => {
    const el = centinela.current
    // Con error no se auto-reintenta: evita un bucle de pedidos sin señal (queda el botón).
    if (!el || !hayMas || error) return
    const obs = new IntersectionObserver((entradas) => entradas[0].isIntersecting && cargarMas(), { rootMargin: '600px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [cargarMas, hayMas, error])

  const hayFiltros = filtros.etapa
  const obraSeleccionada = proyectos.find((p) => p.id === filtros.obra)
  const { resumen, cargando: cargandoResumen, recargar: recargarResumen } = useResumenObra(filtros.obra)
  const actualizar = () => {
    recargar()
    recargarResumen()
  }

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Encabezado de página */}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-widest text-neutral-500 uppercase">Bitácora</p>
          <h1 className="truncate text-2xl font-black lg:text-4xl">{obraSeleccionada?.nombre ?? 'Todas las obras'}</h1>
          {obraSeleccionada?.direccion && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-neutral-600">
              <MapPin className="size-4 shrink-0" aria-hidden /> {obraSeleccionada.direccion}
            </p>
          )}
        </div>
        <Link
          to="/nuevo"
          className="hidden min-h-12 shrink-0 items-center gap-2 rounded-xl bg-yellow-400 px-5 font-black text-neutral-950 shadow-sm transition hover:bg-yellow-300 lg:inline-flex"
        >
          <Plus className="size-5" strokeWidth={3} aria-hidden /> Nuevo avance
        </Link>
      </div>

      <AvisoBorrador />

      <ResumenObra resumen={resumen} cargando={cargandoResumen} />

      <FiltrosFeed proyectos={proyectos} filtros={filtros} onCambiar={cambiarFiltros} onRecargar={actualizar} recargando={cargando} />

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

      {cargando && avances.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Cargando bitácora">
          <SkeletonTarjetaAvance />
          <SkeletonTarjetaAvance />
          <SkeletonTarjetaAvance />
        </div>
      ) : !error && avances.length === 0 ? (
        <div className="space-y-4 rounded-2xl bg-white px-4 py-12 text-center shadow-sm ring-1 ring-neutral-200">
          <span className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-neutral-100">
            <SearchX className="size-9 text-neutral-500" aria-hidden />
          </span>
          <p className="text-lg font-bold">{hayFiltros ? 'No hay avances con estos filtros.' : 'Todavía no hay avances registrados.'}</p>
          {hayFiltros ? (
            <Boton variante="secundario" onClick={() => cambiarFiltros({ obra: filtros.obra, etapa: '' })}>
              Quitar filtros
            </Boton>
          ) : (
            <Link
              to="/nuevo"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-yellow-400 px-5 font-bold text-neutral-950 hover:bg-yellow-300 active:bg-yellow-500"
            >
              <Plus className="size-5" aria-hidden /> Cargar el primero
            </Link>
          )}
        </div>
      ) : (
        <div className={`space-y-8 transition-opacity ${cargando ? 'opacity-50' : ''}`}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {carpetas.map((c) => (
              <CarpetaDia
                key={c.clave}
                dia={c.dia}
                avances={c.avances}
                obra={proyectos.find((p) => p.id === c.avances[0].proyecto_id) ?? c.avances[0].proyecto}
                mostrarObra={!filtros.obra}
              />
            ))}
          </div>

          <div ref={centinela} />
          {cargandoMas && (
            <div>
              <SkeletonTarjetaAvance />
            </div>
          )}
          {hayMas && !cargandoMas && (
            <div>
              <Boton variante="secundario" bloque onClick={cargarMas}>
                Cargar más
              </Boton>
            </div>
          )}
          {!hayMas && avances.length > 0 && <p className="py-4 text-center text-sm font-bold text-neutral-500">— Fin de la bitácora —</p>}
        </div>
      )}

    </div>
  )
}
