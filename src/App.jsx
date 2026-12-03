import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import AppShell from './components/layout/AppShell'
import FeedAvances from './features/avances/FeedAvances'
import ParteDiario from './features/avances/ParteDiario'
import FormularioAvance from './features/avances/FormularioAvance'
import GeneradorReporte from './features/reportes/GeneradorReporte'
import ReportePublico from './features/reportes/ReportePublico'
import Proyectos from './features/proyectos/Proyectos'
import Avisos from './features/avisos/Avisos'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Reporte para el cliente: vista acotada e imprimible, sin la navegación de la app */}
        <Route path="/r/:token" element={<ReportePublico />} />
        <Route element={<AppShell />}>
          <Route index element={<FeedAvances />} />
          <Route path="dia/:fecha" element={<ParteDiario />} />
          <Route path="nuevo" element={<FormularioAvance />} />
          <Route path="reportes" element={<GeneradorReporte />} />
          <Route path="obras" element={<Proyectos />} />
          <Route path="avisos" element={<Avisos />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
