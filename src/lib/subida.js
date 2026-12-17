import { SUPABASE_URL, BUCKET_FOTOS, headersApi } from './supabase'

/*
 * Subida directa al endpoint REST de Supabase Storage usando XMLHttpRequest.
 * supabase-js usa fetch, que no expone progreso de subida; con XHR podemos
 * mostrar una barra real, crítico con 4G inestable.
 */

class ErrorSubida extends Error {
  constructor(mensaje, { status = 0, reintentable = false } = {}) {
    super(mensaje)
    this.status = status
    this.reintentable = reintentable
  }
}

function esDuplicado(xhr) {
  if (xhr.status === 409) return true
  try {
    const c = JSON.parse(xhr.responseText)
    return String(c.statusCode) === '409' || /already exists|Duplicate/i.test(c.error || c.message || '')
  } catch {
    return false
  }
}

function subirUnaVez({ ruta, blob, onProgreso, signal }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const rutaCodificada = ruta.split('/').map(encodeURIComponent).join('/')
    xhr.open('POST', `${SUPABASE_URL}/storage/v1/object/${BUCKET_FOTOS}/${rutaCodificada}`)
    for (const [k, v] of Object.entries(headersApi())) xhr.setRequestHeader(k, v)
    xhr.setRequestHeader('Content-Type', blob.type || 'image/jpeg')
    xhr.setRequestHeader('cache-control', 'max-age=31536000')
    // Sin x-upsert: desde la app nunca se sobrescribe una foto existente.
    // Sin tope fijo corto: con 4G floja una foto puede tardar minutos y está bien mientras
    // avance. Lo que se corta es una subida TRABADA (sin progreso), que si no quedaba
    // colgada hasta el timeout antes de reintentar.
    xhr.timeout = 10 * 60_000
    let ultimoAvance = Date.now()
    let trabada = false
    const vigia = setInterval(() => {
      if (Date.now() - ultimoAvance > SIN_PROGRESO_MS) {
        trabada = true
        xhr.abort()
      }
    }, 5000)
    const terminar = () => clearInterval(vigia)

    xhr.upload.onprogress = (e) => {
      ultimoAvance = Date.now()
      if (e.lengthComputable) onProgreso?.(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onloadend = terminar
    xhr.onload = () => {
      // 409 = el archivo ya existe: un intento anterior llegó completo pero se perdió la
      // respuesta por mala señal (Storage no guarda subidas parciales).
      if ((xhr.status >= 200 && xhr.status < 300) || esDuplicado(xhr)) {
        onProgreso?.(100)
        resolve(ruta)
        return
      }
      let mensaje = `Error ${xhr.status} al subir la foto`
      try {
        const cuerpo = JSON.parse(xhr.responseText)
        mensaje = cuerpo.message || cuerpo.error || mensaje
      } catch {
        /* respuesta no JSON */
      }
      const reintentable = xhr.status >= 500 || xhr.status === 408 || xhr.status === 429
      reject(new ErrorSubida(mensaje, { status: xhr.status, reintentable }))
    }
    xhr.onerror = () => reject(new ErrorSubida('Se cortó la conexión durante la subida', { reintentable: true }))
    xhr.ontimeout = () => reject(new ErrorSubida('La subida tardó demasiado (señal débil)', { reintentable: true }))
    xhr.onabort = () =>
      reject(trabada ? new ErrorSubida('La subida se trabó (señal débil): reintentando', { reintentable: true }) : cancelada())

    if (signal) {
      if (signal.aborted) {
        terminar()
        return reject(cancelada())
      }
      signal.addEventListener('abort', () => xhr.abort(), { once: true })
    }
    xhr.send(blob)
  })
}

const cancelada = () => new ErrorSubida('Subida cancelada')
const SIN_PROGRESO_MS = 30_000

function esperar(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(cancelada())
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(new ErrorSubida('Subida cancelada'))
    }, { once: true })
  })
}

function esperarConexion(signal) {
  if (signal?.aborted) return Promise.reject(cancelada())
  if (navigator.onLine) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const alVolver = () => resolve()
    window.addEventListener('online', alVolver, { once: true })
    signal?.addEventListener('abort', () => {
      window.removeEventListener('online', alVolver)
      reject(new ErrorSubida('Subida cancelada'))
    }, { once: true })
  })
}

/**
 * Sube un blob con reintentos y backoff exponencial (1s, 2s, 4s, 8s…).
 * Si el dispositivo está offline, espera a recuperar señal antes de reintentar.
 */
export async function esperarSenal(signal) {
  return esperarConexion(signal)
}

/**
 * @param {{ ruta: string, blob: Blob, onProgreso?: (pct:number)=>void, onEsperandoSenal?: (si:boolean)=>void, signal?: AbortSignal, intentos?: number }} p
 */
export async function subirArchivo({ ruta, blob, onProgreso, onEsperandoSenal, signal, intentos = 6 }) {
  let ultimoError
  for (let i = 0; i < intentos; i++) {
    if (!navigator.onLine) {
      onEsperandoSenal?.(true)
      await esperarConexion(signal)
      onEsperandoSenal?.(false)
    }
    try {
      return await subirUnaVez({ ruta, blob, onProgreso, signal })
    } catch (e) {
      ultimoError = e
      if (!e.reintentable || signal?.aborted || i === intentos - 1) break
      onProgreso?.(0)
      await esperar(Math.min(1000 * 2 ** i, 15_000), signal)
    }
  }
  throw ultimoError
}
