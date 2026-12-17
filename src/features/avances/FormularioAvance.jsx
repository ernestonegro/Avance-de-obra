import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Send, RotateCcw, Lock, ChevronDown, CheckCircle2, X, ArrowLeft, CalendarDays, WifiOff, History, FolderOpen } from 'lucide-react'
import { useObraActiva, useProyectos } from '../../hooks/useProyectos'
import { useSubirAvance } from '../../hooks/useSubirAvance'
import { ETAPAS } from '../../lib/constantes'
import { hoyISO, restarDias, tituloDia, claveDia, fechaCortaDesdeDia } from '../../lib/fechas'
import SelectorObra from '../../components/ui/SelectorObra'
import SelectorFotos from './SelectorFotos'
import Boton from '../../components/ui/Boton'
import BarraProgreso from '../../components/ui/BarraProgreso'
import Aviso from '../../components/ui/Aviso'
import { Skeleton } from '../../components/ui/Skeleton'

const CLAVE_ULTIMA_ETAPA = 'bitacora:ultima-etapa'

function leerUltimaEtapa() {
  try {
    const v = localStorage.getItem(CLAVE_ULTIMA_ETAPA) || ''
    return ETAPAS.some((e) => e.valor === v) ? v : ''
  } catch {
    return ''
  }
}

function Seccion({ paso, titulo, htmlFor, children, extra }) {
  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 text-base font-black tracking-wide uppercase">
          {paso && (
            <span className="flex size-7 items-center justify-center rounded-full bg-yellow-400 text-sm text-neutral-950" aria-hidden>
              {paso}
            </span>
          )}
          {htmlFor ? <label htmlFor={htmlFor}>{titulo}</label> : titulo}
        </h2>
        {extra}
      </div>
      {children}
    </section>
  )
}

export default function FormularioAvance() {
  const navigate = useNavigate()
  const { proyectos, cargando: cargandoObras, error: errorObras, recargar: recargarObras } = useProyectos()
  const [obraActiva, setObraActiva] = useObraActiva()
  const subida = useSubirAvance()

  const [etapa, setEtapa] = useState(leerUltimaEtapa)
  const [comentario, setComentario] = useState('')
  const [notaInterna, setNotaInterna] = useState('')
  const [mostrarNota, setMostrarNota] = useState(false)
  const [errorValidacion, setErrorValidacion] = useState('')
  const [fecha, setFecha] = useState(() => hoyISO())
  const hoy = hoyISO()
  const fechaMinima = restarDias(hoy, 60)

  // Recuperar lo que quedó sin enviar (la app se cerró, se cortó la señal…). Si el envío
  // ya había empezado, se retoma solo: el usuario ya había tocado "Registrar".
  const [recuperado, setRecuperado] = useState(false)
  const restauradoRef = useRef(false)
  useEffect(() => {
    const { cargando, campos, envioPendiente } = subida.borrador
    if (cargando || restauradoRef.current) return
    restauradoRef.current = true
    if (!campos) return
    if (campos.etapa) setEtapa(campos.etapa)
    setComentario(campos.comentario || '')
    setNotaInterna(campos.notaInterna || '')
    if (campos.notaInterna) setMostrarNota(true)
    if (campos.fecha) setFecha(campos.fecha)
    if (campos.proyectoId) setObraActiva(campos.proyectoId)
    setRecuperado(true)
    if (envioPendiente && campos.proyectoId && campos.etapa) subida.enviar(campos)
  }, [subida.borrador, subida.enviar, setObraActiva]) // eslint-disable-line react-hooks/exhaustive-deps

  // Cada cambio del formulario queda en el borrador del celular.
  const { actualizarCampos } = subida
  useEffect(() => {
    if (!restauradoRef.current) return
    actualizarCampos({ proyectoId: obraActiva, etapa, comentario, notaInterna, fecha })
  }, [actualizarCampos, obraActiva, etapa, comentario, notaInterna, fecha])

  // Fecha sugerida: si todas las fotos (con fecha EXIF) son de un mismo día anterior.
  const diasFotos = [...new Set(subida.fotos.filter((f) => f.comprimida?.tomadaEnExif).map((f) => claveDia(f.comprimida.tomadaEn)))]
  const fechaSugerida =
    diasFotos.length === 1 && diasFotos[0] !== fecha && diasFotos[0] < hoy && diasFotos[0] >= fechaMinima && !subida.borrador.envioPendiente
      ? diasFotos[0]
      : null

  const obrasCargables = proyectos

  // Si hay una sola obra, o la recordada ya no está disponible, seleccionar automáticamente.
  // Si la carga falló (sin señal) no se toca: se conserva la obra recordada.
  useEffect(() => {
    if (cargandoObras || errorObras) return
    const existe = obrasCargables.some((p) => p.id === obraActiva)
    if (!existe) setObraActiva(obrasCargables.length === 1 ? obrasCargables[0].id : '')
  }, [cargandoObras, errorObras, obrasCargables, obraActiva, setObraActiva])

  // Avisar si se intenta cerrar la pestaña con una subida en curso.
  useEffect(() => {
    if (!subida.enviando) return
    const h = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [subida.enviando])

  const bloqueado = subida.enviando

  // "Cancelar" aparece donde estaba "Registrar": se habilita con demora para que un
  // doble toque (guantes, apuro) no cancele la subida que acaba de empezar.
  const [puedeCancelar, setPuedeCancelar] = useState(false)
  useEffect(() => {
    if (!subida.enviando) return setPuedeCancelar(false)
    const t = setTimeout(() => setPuedeCancelar(true), 1500)
    return () => clearTimeout(t)
  }, [subida.enviando])

  const alEnviar = async (e) => {
    e.preventDefault()
    setErrorValidacion('')
    if (!obraActiva) return setErrorValidacion('Elegí la obra.')
    if (!etapa) return setErrorValidacion('Elegí la etapa / rubro.')
    if (subida.fotos.length === 0 && !comentario.trim()) {
      return setErrorValidacion('Agregá al menos una foto o un comentario.')
    }
    try {
      localStorage.setItem(CLAVE_ULTIMA_ETAPA, etapa)
    } catch {
      /* ignorar */
    }
    const ok = await subida.enviar({ proyectoId: obraActiva, etapa, comentario, notaInterna, fecha })
    if (ok) {
      document.getElementById('contenido')?.scrollTo({ top: 0, behavior: 'smooth' })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const cargarOtro = () => {
    subida.reiniciar()
    setComentario('')
    setNotaInterna('')
    setMostrarNota(false)
    setFecha(hoyISO())
    setRecuperado(false)
  }

  if (subida.fase === 'listo') {
    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-neutral-200 lg:mt-10 lg:p-10">
        <span className="mx-auto flex size-24 items-center justify-center rounded-full bg-green-50">
          <CheckCircle2 className="size-16 text-green-700" aria-hidden />
        </span>
        <h1 className="text-2xl font-black">Avance registrado</h1>
        <p className="text-neutral-700">
          {subida.fotos.length > 0 ? `${subida.fotos.length} foto(s) subidas correctamente.` : 'Nota guardada correctamente.'}
        </p>
        <div className="space-y-3 pt-2">
          <Boton tamano="lg" variante="acento" bloque onClick={cargarOtro}>
            Cargar otro avance
          </Boton>
          {subida.resultado ? (
            <Boton
              tamano="lg"
              variante="secundario"
              icono={FolderOpen}
              bloque
              onClick={() => navigate(`/dia/${subida.resultado.dia}?obra=${subida.resultado.proyectoId}`)}
            >
              Ver el parte del {tituloDia(subida.resultado.dia).toLowerCase().startsWith('hoy') ? 'día' : fechaCortaDesdeDia(subida.resultado.dia)}
            </Boton>
          ) : (
            <Boton tamano="lg" variante="secundario" bloque onClick={() => navigate('/')}>
              Ver bitácora
            </Boton>
          )}
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={alEnviar} className="space-y-5 lg:space-y-6" noValidate>
      <div className="flex items-center gap-2">
        {!bloqueado && (
          <Link to="/" className="-ml-2 flex size-12 items-center justify-center rounded-xl active:bg-neutral-100" aria-label="Volver a la bitácora">
            <ArrowLeft className="size-7" />
          </Link>
        )}
        <div>
          <p className="text-sm font-bold tracking-widest text-neutral-500 uppercase">Bitácora</p>
          <h1 className="text-2xl font-black lg:text-4xl">Nuevo avance</h1>
        </div>
      </div>

      {recuperado && !bloqueado && (
        <Aviso
          tipo="info"
          accion={
            <button type="button" onClick={cargarOtro} className="min-h-11 px-2 font-bold underline">
              Descartar
            </button>
          }
        >
          <span className="inline-flex items-center gap-1.5">
            <History className="size-4 shrink-0" aria-hidden /> Recuperamos el avance que estabas cargando
            {subida.fotos.length > 0 && ` (${subida.fotos.length} foto${subida.fotos.length !== 1 ? 's' : ''})`}.
          </span>
        </Aviso>
      )}

      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
      <div className="space-y-4">

      <Seccion paso={1} titulo="Obra y fecha" htmlFor="obra-form">
        {cargandoObras ? (
          <Skeleton className="h-12 w-full rounded-xl" />
        ) : errorObras ? (
          <Aviso
            tipo="error"
            accion={
              <button type="button" onClick={recargarObras} className="min-h-11 px-2 font-bold underline">
                Reintentar
              </button>
            }
          >
            {errorObras}
          </Aviso>
        ) : obrasCargables.length === 0 ? (
          <Aviso tipo="info">
            Todavía no hay obras cargadas.{' '}
            <Link to="/obras" className="font-bold underline">
              Crear una obra
            </Link>
          </Aviso>
        ) : (
          <SelectorObra
            id="obra-form"
            proyectos={obrasCargables}
            valor={obraActiva}
            onCambiar={setObraActiva}
            // Con fotos ya subidas (rutas bajo esta obra) no se puede cambiar de obra.
            disabled={bloqueado || subida.fotos.some((f) => f.subida)}
          />
        )}

        {/* Fecha del parte: en qué carpeta del día queda el avance */}
        <div className="space-y-2 border-t border-neutral-200 pt-3">
          <p className="flex items-center gap-1.5 text-sm font-bold text-neutral-700">
            <CalendarDays className="size-4" aria-hidden /> Fecha del parte
          </p>
          {subida.borrador.envioPendiente ? (
            <p className="rounded-xl bg-neutral-100 px-3 py-2.5 font-bold">{tituloDia(fecha)} · {fechaCortaDesdeDia(fecha)}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {[
                [hoy, 'Hoy'],
                [restarDias(hoy, 1), 'Ayer'],
              ].map(([valor, etiqueta]) => (
                <button
                  key={valor}
                  type="button"
                  disabled={bloqueado}
                  onClick={() => setFecha(valor)}
                  aria-pressed={fecha === valor}
                  className={`min-h-12 min-w-20 rounded-xl border-2 px-4 font-bold transition ${
                    fecha === valor ? 'border-neutral-950 bg-neutral-950 text-white' : 'border-neutral-300 bg-white active:bg-neutral-100'
                  }`}
                >
                  {etiqueta}
                </button>
              ))}
              <input
                type="date"
                value={fecha}
                min={fechaMinima}
                max={hoy}
                disabled={bloqueado}
                onChange={(e) => e.target.value && e.target.value <= hoy && e.target.value >= fechaMinima && setFecha(e.target.value)}
                aria-label="Otra fecha del parte"
                className={`campo-fecha min-h-12 min-w-0 flex-1 basis-36 rounded-xl border-2 px-3 font-bold ${
                  fecha !== hoy && fecha !== restarDias(hoy, 1) ? 'border-neutral-950' : 'border-neutral-300'
                }`}
              />
            </div>
          )}
          {fechaSugerida && (
            <Aviso
              tipo="info"
              accion={
                <button type="button" onClick={() => setFecha(fechaSugerida)} className="min-h-11 px-2 font-bold underline">
                  Usar {fechaCortaDesdeDia(fechaSugerida)}
                </button>
              }
            >
              Las fotos son del {tituloDia(fechaSugerida).toLowerCase() === 'ayer' ? 'día de ayer' : fechaCortaDesdeDia(fechaSugerida)}.
            </Aviso>
          )}
        </div>
      </Seccion>

      <Seccion paso={2} titulo="Etapa / Rubro">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Etapa o rubro">
          {ETAPAS.map((e) => {
            const activa = etapa === e.valor
            const Icono = e.icono
            return (
              <button
                key={e.valor}
                type="button"
                role="radio"
                aria-checked={activa}
                disabled={bloqueado}
                onClick={() => setEtapa(e.valor)}
                className={`flex min-h-12 items-center gap-2 rounded-xl border-2 px-3 text-left text-[0.95rem] leading-tight font-bold transition ${
                  activa ? 'border-neutral-950 bg-neutral-950 text-white' : 'border-neutral-200 bg-white hover:border-neutral-400 active:bg-neutral-100'
                }`}
              >
                <Icono className={`size-5 shrink-0 ${activa ? 'text-yellow-400' : 'text-neutral-500'}`} aria-hidden />
                {e.etiqueta}
              </button>
            )
          })}
        </div>
      </Seccion>

      </div>

      <div className="space-y-4">
      <Seccion paso={3} titulo="Fotos">
        <SelectorFotos fotos={subida.fotos} onAgregar={subida.agregarArchivos} onQuitar={subida.quitarFoto} bloqueado={bloqueado} />
      </Seccion>

      <Seccion paso={4} titulo="Comentario técnico" htmlFor="comentario" extra={<span className="text-sm text-neutral-500">{comentario.length}/4000</span>}>
        <textarea
          id="comentario"
          value={comentario}
          onChange={(e) => setComentario(e.target.value.slice(0, 4000))}
          disabled={bloqueado}
          rows={4}
          placeholder="Ej.: Se completó revoque grueso en muros del dormitorio 2. Faltan mochetas."
          className="w-full rounded-xl border-2 border-neutral-300 p-3 text-base placeholder:text-neutral-500 focus:border-neutral-950 disabled:opacity-60"
        />
        <p className="text-sm text-neutral-600">Visible para el cliente en los reportes.</p>
      </Seccion>

      <section className="rounded-2xl border-2 border-dashed border-amber-500 bg-amber-50">
        <button
          type="button"
          onClick={() => setMostrarNota((v) => !v)}
          aria-expanded={mostrarNota}
          className="flex min-h-12 w-full items-center gap-2 px-3 font-bold text-amber-900"
        >
          <Lock className="size-5" aria-hidden />
          <span className="flex-1 text-left">Nota interna {notaInterna && '(con texto)'}</span>
          <ChevronDown className={`size-5 transition-transform ${mostrarNota ? 'rotate-180' : ''}`} aria-hidden />
        </button>
        {mostrarNota && (
          <div className="space-y-1 px-3 pb-3">
            <textarea
              value={notaInterna}
              onChange={(e) => setNotaInterna(e.target.value.slice(0, 4000))}
              disabled={bloqueado}
              rows={3}
              aria-label="Nota interna"
              placeholder="Sólo para el equipo: costos, proveedores, problemas con subcontratos…"
              className="w-full rounded-xl border-2 border-amber-700 bg-white p-3 text-base placeholder:text-neutral-500"
            />
            <p className="text-sm text-amber-900">No aparece en reportes al cliente salvo que se incluya explícitamente.</p>
          </div>
        )}
      </section>
      </div>
      </div>

      {/* Barra de acción pegada abajo (sticky): alcanzable con el pulgar y, a diferencia
          de "fixed", ocupa su lugar, así nunca tapa el final del formulario. */}
      <div className="pb-safe sticky bottom-0 z-30 -mx-4 border-t-2 border-neutral-950 bg-white lg:bottom-4 lg:mx-0 lg:rounded-2xl lg:border-2 lg:pb-0 lg:shadow-xl">
        <div className="space-y-2 px-4 pt-3 lg:flex lg:items-center lg:gap-4 lg:space-y-0 lg:p-3">
          {!bloqueado && !(errorValidacion || subida.error) && (
            <p className="hidden flex-1 text-sm text-neutral-600 lg:block">
              {subida.fotos.length} foto{subida.fotos.length !== 1 && 's'} · {subida.preparando ? 'preparando fotos…' : 'listas para subir'}
            </p>
          )}
          {(errorValidacion || subida.error) && (
            <div className="lg:flex-1">
              <Aviso tipo="error">{errorValidacion || subida.error}</Aviso>
            </div>
          )}

          {bloqueado && (
            <div className="space-y-1 lg:flex-1">
              <div className="flex justify-between text-sm font-bold">
                <span className="inline-flex items-center gap-1.5">
                  {subida.esperandoSenal && <WifiOff className="size-4" aria-hidden />}
                  {subida.fase === 'guardando' ? 'Guardando registro…' : subida.esperandoSenal ? 'Sin señal: sigue sola al volver' : 'Subiendo fotos…'}
                </span>
                <span>{subida.progresoTotal}%</span>
              </div>
              <BarraProgreso valor={subida.progresoTotal} etiqueta="Progreso total de la subida" />
              <p className="text-xs text-neutral-600">Si se corta la señal o se cierra la app no se pierde nada: al volver, sigue desde donde quedó.</p>
            </div>
          )}

          <div className="flex gap-2 lg:w-72 lg:shrink-0">
            {bloqueado ? (
              <Boton tamano="lg" variante="secundario" icono={X} onClick={subida.cancelar} disabled={!puedeCancelar || subida.fase === 'guardando'} bloque>
                Cancelar
              </Boton>
            ) : (
              <Boton
                type="submit"
                tamano="lg"
                variante="acento"
                icono={subida.fase === 'error' ? RotateCcw : Send}
                bloque
                disabled={obrasCargables.length === 0}
              >
                {subida.fase === 'error' ? 'Reintentar' : 'Registrar avance'}
              </Boton>
            )}
          </div>
        </div>
      </div>
    </form>
  )
}
