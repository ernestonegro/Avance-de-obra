import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, mensajeError, esErrorDeRed } from '../lib/supabase'
import { comprimirFoto } from '../lib/imagenes'
import { subirArchivo, esperarSenal } from '../lib/subida'
import { avisarAvance } from '../lib/push'
import { leerBorrador, guardarBorrador, borrarBorrador, borradorTieneContenido } from '../lib/borrador'
import { claveDia, hoyISO } from '../lib/fechas'

/*
 * Estados por foto:
 *   comprimiendo → preparada (lista para subir, ya comprimida)
 *   → esperando (sin señal) / subiendo → lista | error
 * Peso en la barra de cada foto: compresión 25 %, principal 65 %, miniatura 10 %.
 *
 * · Las fotos se comprimen en segundo plano apenas se agregan: al tocar "Registrar" sólo
 *   falta subir, y en memoria queda la versión liviana en lugar del original de 3–6 MB.
 * · Todo se guarda en el celular (lib/borrador.js): si la app se cierra a mitad de la
 *   carga, al volver se reanuda sin volver a subir lo que ya llegó.
 * · El UUID del avance se mantiene hasta que el alta se confirma: reintentar nunca
 *   duplica registros (crear_avance es idempotente).
 */

const AUTOR = 'Ernesto' // siempre carga la misma persona (la base exige un nombre)
const nuevoId = () => crypto.randomUUID()
const pausa = (ms) => new Promise((r) => setTimeout(r, ms))

// Algunas galerías de Android entregan archivos sin tipo MIME: se aceptan por extensión.
const esImagen = (a) => a.type.startsWith('image/') || (!a.type && /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(a.name))

/** Momento que se guarda como fecha del registro: ahora si es hoy, el mediodía si es otro día. */
function momentoDelParte(fecha) {
  if (!fecha || fecha === hoyISO()) return new Date().toISOString()
  const [y, m, d] = fecha.split('-').map(Number)
  return new Date(y, m - 1, d, 12).toISOString()
}

/** Mantiene la pantalla encendida mientras se sube (si se bloquea, iOS frena la subida). */
async function pedirPantallaEncendida() {
  try {
    return (await navigator.wakeLock?.request('screen')) ?? null
  } catch {
    return null
  }
}

export function useSubirAvance() {
  const [fotos, setFotos] = useState([])
  const [fase, setFase] = useState('editando') // editando | enviando | guardando | listo | error
  const [error, setError] = useState('')
  const [borrador, setBorrador] = useState({ cargando: true, campos: null, envioPendiente: false })
  const [resultado, setResultado] = useState(null) // { proyectoId, dia } del último avance guardado

  const avanceIdRef = useRef(nuevoId())
  const registradoEnRef = useRef(null)
  const camposRef = useRef(null)
  const comprimidasRef = useRef(new Map()) // id → comprimida (fuente de verdad sin esperar al render)
  const subidasRef = useRef(new Map()) // id → datos de la foto ya subida
  const enCompresionRef = useRef(new Map()) // id → Promise
  const abortRef = useRef(null)
  const enCursoRef = useRef(false) // evita dos envíos simultáneos por doble toque
  const fotosRef = useRef(fotos)
  fotosRef.current = fotos
  const [versionBorrador, setVersionBorrador] = useState(0)
  const tocarBorrador = useCallback(() => setVersionBorrador((v) => v + 1), [])

  // Liberar object URLs al desmontar.
  useEffect(() => () => fotosRef.current.forEach((f) => URL.revokeObjectURL(f.preview)), [])

  const actualizarFoto = useCallback((id, cambios) => {
    setFotos((prev) => prev.map((f) => (f.id === id ? { ...f, ...(typeof cambios === 'function' ? cambios(f) : cambios) } : f)))
  }, [])

  // ---------------------------------------------------------------- borrador
  useEffect(() => {
    let vivo = true
    leerBorrador().then((b) => {
      if (!vivo) return
      if (!borradorTieneContenido(b)) {
        setBorrador({ cargando: false, campos: null, envioPendiente: false })
        return
      }
      avanceIdRef.current = b.avanceId
      registradoEnRef.current = b.registradoEn
      camposRef.current = b.campos
      const restauradas = b.fotos
        .filter((f) => f.comprimida?.principal)
        .map((f) => {
          comprimidasRef.current.set(f.id, f.comprimida)
          if (f.subida) subidasRef.current.set(f.id, f.subida)
          return {
            id: f.id,
            archivo: null,
            preview: URL.createObjectURL(f.comprimida.miniatura || f.comprimida.principal),
            estado: f.subida ? 'lista' : 'preparada',
            progreso: f.subida ? 100 : 25,
            comprimida: f.comprimida,
            subida: f.subida ?? null,
            error: '',
          }
        })
      setFotos(restauradas)
      setBorrador({ cargando: false, campos: b.campos, envioPendiente: Boolean(b.registradoEn) })
    })
    return () => {
      vivo = false
    }
  }, [])

  // Guardar cuando cambia algo que importa (no en cada punto de progreso).
  const firma = fotos.map((f) => `${f.id}:${f.comprimida ? 1 : 0}${f.subida ? 1 : 0}`).join('|')
  useEffect(() => {
    if (borrador.cargando || fase === 'listo') return
    const t = setTimeout(() => {
      const b = {
        avanceId: avanceIdRef.current,
        campos: camposRef.current,
        registradoEn: registradoEnRef.current,
        fotos: fotosRef.current
          .filter((f) => comprimidasRef.current.has(f.id))
          .map((f) => ({ id: f.id, comprimida: comprimidasRef.current.get(f.id), subida: subidasRef.current.get(f.id) ?? null })),
      }
      if (borradorTieneContenido(b)) guardarBorrador(b)
      else borrarBorrador()
    }, 400)
    return () => clearTimeout(t)
  }, [firma, versionBorrador, borrador.cargando, fase])

  /** El formulario avisa sus campos para que queden en el borrador. */
  const actualizarCampos = useCallback(
    (campos) => {
      const antes = JSON.stringify(camposRef.current)
      camposRef.current = campos
      if (JSON.stringify(campos) !== antes) tocarBorrador()
    },
    [tocarBorrador],
  )

  // ---------------------------------------------------------------- compresión
  const asegurarComprimida = useCallback(
    (foto) => {
      const lista = comprimidasRef.current.get(foto.id)
      if (lista) return Promise.resolve(lista)
      if (enCompresionRef.current.has(foto.id)) return enCompresionRef.current.get(foto.id)
      if (!foto.archivo) return Promise.reject(new Error('La foto ya no está disponible: quitala y volvé a agregarla.'))

      actualizarFoto(foto.id, { estado: 'comprimiendo', progreso: 0, error: '' })
      const promesa = comprimirFoto(foto.archivo, (p) => actualizarFoto(foto.id, { progreso: Math.round(p * 0.25) }))
        .then((comprimida) => {
          comprimidasRef.current.set(foto.id, comprimida)
          // La vista previa pasa a la miniatura: libera la memoria del original (clave en iPhone).
          const preview = URL.createObjectURL(comprimida.miniatura)
          actualizarFoto(foto.id, (f) => {
            URL.revokeObjectURL(f.preview)
            return { comprimida, archivo: null, preview, progreso: 25, estado: f.estado === 'comprimiendo' ? 'preparada' : f.estado }
          })
          return comprimida
        })
        .catch((e) => {
          actualizarFoto(foto.id, { estado: 'error', error: e.message || 'No se pudo preparar la foto' })
          throw e
        })
        .finally(() => enCompresionRef.current.delete(foto.id))
      enCompresionRef.current.set(foto.id, promesa)
      return promesa
    },
    [actualizarFoto],
  )

  // Cola de compresión en segundo plano, de a una foto (cuidar la memoria del celular).
  const colaActivaRef = useRef(false)
  const comprimirEnFondo = useCallback(async () => {
    if (colaActivaRef.current) return
    colaActivaRef.current = true
    try {
      for (;;) {
        const siguiente = fotosRef.current.find(
          (f) => f.archivo && !comprimidasRef.current.has(f.id) && !enCompresionRef.current.has(f.id) && f.estado !== 'error',
        )
        if (!siguiente) break
        await asegurarComprimida(siguiente).catch(() => {})
        await pausa(0) // dejar que React aplique el estado antes de buscar la siguiente
      }
    } finally {
      colaActivaRef.current = false
    }
  }, [asegurarComprimida])

  useEffect(() => {
    if (fotos.some((f) => f.archivo && !f.comprimida && f.estado === 'pendiente')) comprimirEnFondo()
  }, [fotos, comprimirEnFondo])

  /** Agrega imágenes y devuelve cuántos archivos se descartaron por no ser imágenes. */
  const agregarArchivos = useCallback((archivos) => {
    const lista = Array.from(archivos)
    const nuevas = lista.filter(esImagen).map((archivo) => ({
      id: nuevoId(),
      archivo,
      preview: URL.createObjectURL(archivo),
      estado: 'pendiente',
      progreso: 0,
      comprimida: null,
      subida: null,
      error: '',
    }))
    setFotos((prev) => [...prev, ...nuevas])
    return lista.length - nuevas.length
  }, [])

  const quitarFoto = useCallback((id) => {
    if (enCursoRef.current) return
    comprimidasRef.current.delete(id)
    subidasRef.current.delete(id)
    setFotos((prev) => {
      const f = prev.find((x) => x.id === id)
      if (f) URL.revokeObjectURL(f.preview)
      return prev.filter((x) => x.id !== id)
    })
  }, [])

  // ---------------------------------------------------------------- subida
  const procesarFoto = useCallback(
    async (foto, proyectoId, signal) => {
      const yaSubida = subidasRef.current.get(foto.id)
      if (yaSubida) return yaSubida
      const comprimida = await asegurarComprimida(foto)
      const base = `${proyectoId}/${avanceIdRef.current}/${foto.id}`
      const storage_path = `${base}.jpg`
      const thumb_path = `${base}_m.jpg`
      const enEspera = (si) => actualizarFoto(foto.id, { estado: si ? 'esperando' : 'subiendo' })

      actualizarFoto(foto.id, { estado: 'subiendo', progreso: 25, error: '' })
      await subirArchivo({
        ruta: storage_path,
        blob: comprimida.principal,
        signal,
        onEsperandoSenal: enEspera,
        onProgreso: (p) => actualizarFoto(foto.id, { progreso: 25 + Math.round(p * 0.65) }),
      })
      await subirArchivo({
        ruta: thumb_path,
        blob: comprimida.miniatura,
        signal,
        onEsperandoSenal: enEspera,
        onProgreso: (p) => actualizarFoto(foto.id, { progreso: 90 + Math.round(p * 0.1) }),
      })

      const subida = {
        storage_path,
        thumb_path,
        ancho: comprimida.ancho,
        alto: comprimida.alto,
        bytes: comprimida.principal.size,
        tomada_en: comprimida.tomadaEn,
      }
      subidasRef.current.set(foto.id, subida)
      actualizarFoto(foto.id, { estado: 'lista', progreso: 100, subida })
      return subida
    },
    [actualizarFoto, asegurarComprimida],
  )

  /**
   * Sube las fotos de a una (con señal débil, en serie es más estable que en paralelo)
   * y luego registra el avance en una sola transacción.
   * @param {{ proyectoId: string, etapa: string, comentario: string, notaInterna: string, fecha: string }} campos
   */
  const enviar = useCallback(
    async (campos) => {
      if (enCursoRef.current) return false
      enCursoRef.current = true
      const { proyectoId, etapa, comentario, notaInterna, fecha } = campos
      camposRef.current = campos
      // La fecha del parte se fija al tocar "Registrar": si la subida termina mañana, el
      // avance igual queda en la carpeta del día en que se cargó.
      if (!registradoEnRef.current) registradoEnRef.current = momentoDelParte(fecha)
      tocarBorrador()
      setBorrador((b) => ({ ...b, envioPendiente: true }))
      setError('')
      setFase('enviando')
      const controlador = new AbortController()
      abortRef.current = controlador
      let pantalla = await pedirPantallaEncendida()
      // iOS suelta el wake lock al pasar a segundo plano: se pide de nuevo al volver.
      const alVolver = async () => {
        if (document.visibilityState === 'visible' && enCursoRef.current) pantalla = await pedirPantallaEncendida()
      }
      document.addEventListener('visibilitychange', alVolver)

      try {
        const lista = fotosRef.current
        const subidas = []
        let fallo = null

        for (const [i, foto] of lista.entries()) {
          if (controlador.signal.aborted) break
          try {
            // El orden sale siempre de la posición actual, no de un intento previo.
            subidas.push({ ...(await procesarFoto(foto, proyectoId, controlador.signal)), orden: i })
          } catch (e) {
            fallo = fallo ?? e
            actualizarFoto(foto.id, { estado: 'error', error: e.message || 'Error' })
          }
        }

        if (fallo || controlador.signal.aborted) {
          setFase('error')
          setError(
            controlador.signal.aborted
              ? 'Envío pausado. Las fotos ya subidas quedan guardadas: tocá "Reintentar" para seguir.'
              : `No se pudieron subir todas las fotos: ${mensajeError(fallo)}. Tocá "Reintentar": sólo se suben las que faltan (o quitá la que falla).`,
          )
          return false
        }

        setFase('guardando')
        const parametros = {
          p_id: avanceIdRef.current,
          p_proyecto_id: proyectoId,
          p_autor_nombre: AUTOR,
          p_etapa: etapa,
          p_estado: 'avance_normal',
          p_comentario: comentario,
          p_nota_interna: notaInterna,
          p_fotos: subidas,
          p_registrado_en: registradoEnRef.current,
        }
        // Si se corta la red al guardar, se reintenta: la RPC es idempotente.
        let errorRpc = null
        for (let intento = 0; intento < 5; intento++) {
          if (intento > 0) {
            await esperarSenal()
            await pausa(Math.min(1000 * 2 ** (intento - 1), 8000))
          }
          ;({ error: errorRpc } = await supabase.rpc('crear_avance', parametros))
          // Base sin la migración de "fecha del parte": se guarda igual, con la hora del servidor.
          if (errorRpc?.code === 'PGRST202' && 'p_registrado_en' in parametros) {
            delete parametros.p_registrado_en
            ;({ error: errorRpc } = await supabase.rpc('crear_avance', parametros))
          }
          if (!errorRpc || !esErrorDeRed(errorRpc)) break
        }
        if (errorRpc) {
          setFase('error')
          setError(
            subidas.length
              ? `Las fotos se subieron pero no se pudo guardar el registro: ${mensajeError(errorRpc)}. Tocá "Reintentar".`
              : `No se pudo guardar el registro: ${mensajeError(errorRpc)}`,
          )
          return false
        }
        avisarAvance(parametros.p_id) // notificación al equipo, sin esperar
        await borrarBorrador()
        setBorrador({ cargando: false, campos: null, envioPendiente: false })
        setResultado({ proyectoId, dia: claveDia(registradoEnRef.current) })
        setFase('listo')
        return true
      } finally {
        enCursoRef.current = false
        document.removeEventListener('visibilitychange', alVolver)
        pantalla?.release?.().catch(() => {})
      }
    },
    [actualizarFoto, procesarFoto, tocarBorrador],
  )

  const cancelar = useCallback(() => abortRef.current?.abort(), [])

  /** Empieza de cero (después de guardar, o para descartar un borrador). */
  const reiniciar = useCallback(() => {
    fotosRef.current.forEach((f) => URL.revokeObjectURL(f.preview))
    comprimidasRef.current.clear()
    subidasRef.current.clear()
    registradoEnRef.current = null
    camposRef.current = null
    avanceIdRef.current = nuevoId()
    setFotos([])
    setFase('editando')
    setError('')
    setResultado(null)
    setBorrador({ cargando: false, campos: null, envioPendiente: false })
    borrarBorrador()
  }, [])

  const progresoTotal = fotos.length
    ? Math.round(fotos.reduce((s, f) => s + f.progreso, 0) / fotos.length)
    : fase === 'listo'
      ? 100
      : 0

  return {
    fotos,
    fase,
    error,
    progresoTotal,
    enviando: fase === 'enviando' || fase === 'guardando',
    esperandoSenal: fotos.some((f) => f.estado === 'esperando'),
    preparando: fotos.some((f) => f.estado === 'comprimiendo' || (f.archivo && !f.comprimida && f.estado !== 'error')),
    borrador,
    resultado,
    agregarArchivos,
    quitarFoto,
    actualizarCampos,
    enviar,
    cancelar,
    reiniciar,
  }
}
