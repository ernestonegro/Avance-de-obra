/*
 * Borrador del avance en curso, guardado en el celular (IndexedDB).
 *
 * En obra, con 4G floja, una carga puede tardar minutos. Si en el medio el iPhone
 * cierra la app (cambiar a WhatsApp, bloquear la pantalla, poca memoria), antes se
 * perdía todo y había que volver a elegir las fotos. Ahora se guardan los datos del
 * formulario, las fotos YA COMPRIMIDAS (~400 KB c/u, no los originales de varios MB)
 * y cuáles ya llegaron a Supabase, para reanudar sin repetir nada.
 *
 * Todo es "mejor esfuerzo": si IndexedDB no está disponible (navegación privada,
 * almacenamiento lleno) la app funciona igual que antes, sólo que sin borrador.
 */

const DB = 'bitacora-obra'
const STORE = 'borrador'
const CLAVE = 'actual'

let conexion = null

function abrir() {
  if (conexion) return conexion
  conexion = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('Sin IndexedDB'))
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB bloqueada'))
  }).catch((e) => {
    conexion = null
    throw e
  })
  return conexion
}

async function operar(modo, fn) {
  const db = await abrir()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, modo)
    const req = fn(tx.objectStore(STORE))
    tx.oncomplete = () => resolve(req?.result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

/**
 * @typedef {{
 *   avanceId: string,
 *   campos: { proyectoId: string, etapa: string, comentario: string, notaInterna: string, fecha: string },
 *   registradoEn: string | null,   // se fija al tocar "Registrar": hay un envío a medio hacer
 *   fotos: Array<{ id: string, comprimida: object, subida: object | null }>,
 *   actualizado: number,
 * }} Borrador
 */

/** @returns {Promise<Borrador | null>} */
export async function leerBorrador() {
  try {
    const b = await operar('readonly', (s) => s.get(CLAVE))
    // Un borrador de hace más de 7 días ya no sirve (y ocupa lugar).
    if (b && Date.now() - b.actualizado > 7 * 24 * 3600 * 1000) {
      await borrarBorrador()
      return null
    }
    return b ?? null
  } catch {
    return null
  }
}

/** @param {Borrador} borrador */
export async function guardarBorrador(borrador) {
  try {
    await operar('readwrite', (s) => s.put({ ...borrador, actualizado: Date.now() }, CLAVE))
    return true
  } catch {
    return false
  }
}

export async function borrarBorrador() {
  try {
    await operar('readwrite', (s) => s.delete(CLAVE))
  } catch {
    /* sin borrador */
  }
}

/** ¿Hay algo que valga la pena guardar? */
export const borradorTieneContenido = (b) => Boolean(b && (b.fotos?.length || b.campos?.comentario?.trim() || b.campos?.notaInterna?.trim()))
