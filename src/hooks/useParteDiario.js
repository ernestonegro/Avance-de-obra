import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, mensajeError } from '../lib/supabase'
import { claveDia, restarDias } from '../lib/fechas'
import { SELECT_AVANCE } from './useFeedAvances'

/**
 * Todos los registros de una obra en un día (YYYY-MM-DD, hora del dispositivo, igual que
 * las carpetas de la bitácora), en orden cronológico.
 */
export function useParteDiario(proyectoId, dia) {
  const [avances, setAvances] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [vecinos, setVecinos] = useState({ anterior: null, siguiente: null })
  const consulta = useRef(0)

  const recargar = useCallback(async () => {
    const id = ++consulta.current
    if (!proyectoId || !/^\d{4}-\d{2}-\d{2}$/.test(dia ?? '')) return
    setCargando(true)
    setError('')
    try {
      // Margen de un día a cada lado (cubre cualquier zona horaria) y se filtra acá.
      const { data, error } = await supabase
        .from('avances')
        .select(SELECT_AVANCE)
        .eq('proyecto_id', proyectoId)
        .gte('registrado_en', `${restarDias(dia, 1)}T00:00:00Z`)
        .lt('registrado_en', `${restarDias(dia, -2)}T00:00:00Z`)
        .order('registrado_en', { ascending: true })
        .order('id', { ascending: true })
      if (error) throw error
      // Día anterior / siguiente con registros (medianoche local del dispositivo).
      const [y, m, d] = dia.split('-').map(Number)
      const inicio = new Date(y, m - 1, d).toISOString()
      const fin = new Date(y, m - 1, d + 1).toISOString()
      const vecino = (op, valor, asc) =>
        supabase.from('avances').select('registrado_en').eq('proyecto_id', proyectoId)[op]('registrado_en', valor)
          .order('registrado_en', { ascending: asc }).limit(1)
          .then(({ data }) => (data?.[0] ? claveDia(data[0].registrado_en) : null))
      const [anterior, siguiente] = await Promise.all([vecino('lt', inicio, false), vecino('gte', fin, true)])
      if (id !== consulta.current) return
      setVecinos({ anterior, siguiente })
      setAvances(
        data
          .filter((a) => claveDia(a.registrado_en) === dia)
          .map((a) => ({ ...a, fotos: [...a.fotos].sort((x, y) => x.orden - y.orden) })),
      )
    } catch (e) {
      if (id === consulta.current) setError(mensajeError(e))
    } finally {
      if (id === consulta.current) setCargando(false)
    }
  }, [proyectoId, dia])

  useEffect(() => {
    recargar()
  }, [recargar])

  const quitar = useCallback((avanceId) => setAvances((prev) => prev.filter((a) => a.id !== avanceId)), [])

  return { avances, cargando, error, recargar, quitar, ...vecinos }
}
