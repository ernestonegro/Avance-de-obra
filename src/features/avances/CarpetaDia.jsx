import { Link } from 'react-router-dom'
import { Folder, ChevronRight, Camera, ClipboardList, Building2, AlertTriangle, Users } from 'lucide-react'
import { urlFoto } from '../../lib/supabase'
import { etiquetaEtapa } from '../../lib/constantes'
import { partesDia, tituloDia } from '../../lib/fechas'

const ALERTAS = new Set(['requiere_material', 'demora_imprevisto'])

/**
 * Carpeta del parte diario: un día de una obra con todo lo registrado.
 * @param {{ dia: string, obra: { id, nombre } | null, avances: any[], mostrarObra: boolean }} props
 */
export default function CarpetaDia({ dia, obra, avances, mostrarObra }) {
  const fotos = avances.flatMap((a) => a.fotos)
  const etapas = [...new Set(avances.map((a) => a.etapa))]
  const autores = [...new Set(avances.map((a) => a.autor_nombre))]
  const alertas = avances.filter((a) => ALERTAS.has(a.estado)).length
  const partes = partesDia(dia)
  const titulo = tituloDia(dia)
  const portada = fotos.slice(0, 4)

  return (
    <Link
      to={`/dia/${dia}?obra=${avances[0].proyecto_id}`}
      className="group flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-neutral-200 transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:ring-4 focus-visible:ring-yellow-400"
    >
      {/* Pestaña de carpeta */}
      <div className="flex items-center gap-3 bg-neutral-950 px-4 py-3 text-white">
        <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-yellow-400 text-neutral-950">
          <span className="text-xl leading-none font-black">{partes.numero}</span>
          <span className="text-[0.65rem] font-black tracking-wider uppercase">{partes.mes}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-widest text-yellow-400 uppercase">
            <Folder className="size-3.5" aria-hidden /> Parte diario
          </p>
          <p className="truncate text-lg leading-tight font-black">
            {titulo === 'Hoy' || titulo === 'Ayer' ? `${titulo} · ${partes.semana}` : partes.semana.charAt(0).toUpperCase() + partes.semana.slice(1)}
          </p>
        </div>
        <ChevronRight className="size-6 shrink-0 text-neutral-400 transition group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
      </div>

      {/* Portada: hasta 4 fotos del día */}
      {portada.length > 0 ? (
        <div className={`grid gap-0.5 bg-neutral-200 ${portada.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {portada.map((f, i) => (
            <div key={f.id} className={`relative bg-neutral-200 ${portada.length === 1 ? 'aspect-[16/9]' : portada.length === 3 && i === 0 ? 'row-span-2' : 'aspect-[4/3]'}`}>
              <img src={urlFoto(f.thumb_path)} crossOrigin="anonymous" alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
              {i === 3 && fotos.length > 4 && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-2xl font-black text-white">+{fotos.length - 4}</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex h-20 items-center justify-center gap-2 bg-neutral-100 text-sm font-bold text-neutral-500">
          <Camera className="size-4" aria-hidden /> Sin fotos
        </div>
      )}

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        {mostrarObra && obra && (
          <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-neutral-100 px-2.5 py-1 text-sm font-bold text-neutral-800">
            <Building2 className="size-3.5" aria-hidden /> {obra.nombre}
          </p>
        )}
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold text-neutral-800">
          <span className="inline-flex items-center gap-1">
            <ClipboardList className="size-4" aria-hidden /> {avances.length} registro{avances.length !== 1 && 's'}
          </span>
          <span className="inline-flex items-center gap-1">
            <Camera className="size-4" aria-hidden /> {fotos.length} foto{fotos.length !== 1 && 's'}
          </span>
          <span className="inline-flex min-w-0 items-center gap-1">
            <Users className="size-4 shrink-0" aria-hidden /> <span className="truncate">{autores.join(', ')}</span>
          </span>
        </p>
        <div className="flex flex-wrap gap-1.5">
          {etapas.map((e) => (
            <span key={e} className="rounded-full bg-yellow-100 px-2.5 py-0.5 text-sm font-bold text-yellow-950 ring-1 ring-yellow-300">
              {etiquetaEtapa(e)}
            </span>
          ))}
        </div>
        {alertas > 0 && (
          <p className="inline-flex items-center gap-1.5 self-start rounded-lg bg-red-50 px-2.5 py-1 text-sm font-bold text-red-800 ring-1 ring-red-200">
            <AlertTriangle className="size-4" aria-hidden /> {alertas} con material pendiente o demora
          </p>
        )}
      </div>
    </Link>
  )
}
