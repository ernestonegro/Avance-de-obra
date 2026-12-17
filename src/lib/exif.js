/*
 * Fecha de toma (EXIF DateTimeOriginal) de una foto JPEG, leyendo sólo el comienzo del
 * archivo. Sirve para proponer la fecha correcta del parte cuando se cargan fotos de la
 * galería sacadas otro día (file.lastModified no es confiable en la galería del iPhone).
 * Devuelve null si no hay EXIF o no se puede leer: nunca tira error.
 */

const TAG_EXIF_IFD = 0x8769
const TAG_FECHA_ORIGINAL = 0x9003
const TAG_FECHA = 0x0132

function leerTexto(vista, inicio, largo) {
  let t = ''
  for (let i = 0; i < largo && inicio + i < vista.byteLength; i++) {
    const c = vista.getUint8(inicio + i)
    if (c === 0) break
    t += String.fromCharCode(c)
  }
  return t
}

function buscarEnIfd(vista, tiff, offsetIfd, le, tagBuscado) {
  if (tiff + offsetIfd + 2 > vista.byteLength) return null
  const n = vista.getUint16(tiff + offsetIfd, le)
  for (let i = 0; i < n; i++) {
    const e = tiff + offsetIfd + 2 + i * 12
    if (e + 12 > vista.byteLength) return null
    if (vista.getUint16(e, le) === tagBuscado) {
      const cantidad = vista.getUint32(e + 4, le)
      const valor = vista.getUint32(e + 8, le)
      return { cantidad, valor }
    }
  }
  return null
}

function aFecha(texto) {
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(texto || '')
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m.map(Number)
  if (y < 2000) return null
  const f = new Date(y, mo - 1, d, h, mi, s) // hora local del dispositivo (la de la obra)
  return Number.isNaN(f.getTime()) ? null : f
}

/** @param {Blob} archivo @returns {Promise<Date | null>} */
export async function fechaDeToma(archivo) {
  try {
    const buf = await archivo.slice(0, 256 * 1024).arrayBuffer()
    const v = new DataView(buf)
    if (v.getUint16(0) !== 0xffd8) return null // no es JPEG
    let p = 2
    while (p + 4 < v.byteLength) {
      const marcador = v.getUint16(p)
      const largo = v.getUint16(p + 2)
      if (marcador === 0xffe1 && leerTexto(v, p + 4, 4) === 'Exif') {
        const tiff = p + 10
        const le = v.getUint16(tiff) === 0x4949
        const ifd0 = v.getUint32(tiff + 4, le)
        const exif = buscarEnIfd(v, tiff, ifd0, le, TAG_EXIF_IFD)
        const original = exif && buscarEnIfd(v, tiff, exif.valor, le, TAG_FECHA_ORIGINAL)
        const general = buscarEnIfd(v, tiff, ifd0, le, TAG_FECHA)
        const tag = original || general
        return tag ? aFecha(leerTexto(v, tiff + tag.valor, Math.min(tag.cantidad, 20))) : null
      }
      if ((marcador & 0xff00) !== 0xff00 || marcador === 0xffda) return null // empezó la imagen
      p += 2 + largo
    }
  } catch {
    /* sin EXIF legible */
  }
  return null
}
