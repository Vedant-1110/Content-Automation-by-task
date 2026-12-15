import '@fontsource-variable/inter/wght.css'
import './styles/index.css'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AppRoutes } from './routes/AppRoutes'
import { DashboardProvider } from './providers/dashboard'

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <DashboardProvider>
      <AppRoutes />
    </DashboardProvider>
  </BrowserRouter>,
)
