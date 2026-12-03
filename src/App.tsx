import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { ThemeProvider } from './hooks/ThemeProvider'
import { AppLayout } from './layouts/AppLayout'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './modules/dashboard/DashboardPage'
import { PosPage } from './modules/pos/PosPage'
import { PrintJobsPage } from './modules/print-jobs/PrintJobsPage'
import { InventoryPage } from './modules/inventory/InventoryPage'
import { ModulePage } from './pages/ModulePage'
import { SettingsPage } from './pages/SettingsPage'
import { StaffPage } from './modules/staff/StaffPage'
import { PreviewStaffPage } from './pages/PreviewStaffPage'
import { UnauthorizedPage } from './pages/UnauthorizedPage'
import { ProtectedRoute } from './routes/ProtectedRoute'
import { allNav } from './routes/navigation'

function AuthenticatedRoutes() {
  return <AuthProvider><Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/unauthorized" element={<UnauthorizedPage />} />
    <Route element={<ProtectedRoute unauthenticatedTo="/preview/pos" />}><Route element={<AppLayout />}>
      <Route index element={<DashboardPage mode="live" />} />
    </Route></Route>
    <Route element={<ProtectedRoute />}><Route element={<AppLayout />}>
      <Route element={<ProtectedRoute area="pos" />}><Route path="pos" element={<PosPage mode="live" />} /></Route>
      <Route element={<ProtectedRoute area="print_jobs" />}><Route path="print-jobs" element={<PrintJobsPage mode="live" />} /></Route>
      <Route element={<ProtectedRoute area="inventory" />}><Route path="inventory" element={<InventoryPage mode="live" />} /></Route>
      {allNav.filter(item => !['/', '/pos', '/print-jobs', '/inventory', '/settings', '/staff'].includes(item.path)).map(item => <Route key={item.path} element={<ProtectedRoute area={item.area} />}><Route path={item.path.slice(1)} element={<ModulePage />} /></Route>)}
      <Route element={<ProtectedRoute area="staff" />}><Route path="staff" element={<StaffPage />} /></Route>
      <Route element={<ProtectedRoute area="settings" />}><Route path="settings" element={<SettingsPage />} /></Route>
    </Route></Route>
    <Route path="*" element={<div className="full-page"><div className="message-panel"><h1>Page not found</h1><p>This page does not exist.</p><a className="btn btn-primary" href="/">Go to dashboard</a></div></div>} />
  </Routes></AuthProvider>
}

function PreviewRoutes() {
  return <Routes><Route path="/preview" element={<AppLayout preview />}>
    <Route index element={<DashboardPage mode="preview" />} />
    <Route path="pos" element={<PosPage mode="preview" />} />
    <Route path="print-jobs" element={<PrintJobsPage mode="preview" />} />
    <Route path="inventory" element={<InventoryPage mode="preview" />} />
    {allNav.filter(item => !['/', '/pos', '/print-jobs', '/inventory', '/settings', '/staff'].includes(item.path)).map(item => <Route key={item.path} path={item.path.slice(1)} element={<ModulePage />} />)}
    <Route path="staff" element={<PreviewStaffPage />} />
    <Route path="settings" element={<SettingsPage />} />
  </Route></Routes>
}

function AppRoutes() {
  const { pathname } = useLocation()
  return /^\/preview(?:\/|$)/.test(pathname) ? <PreviewRoutes /> : <AuthenticatedRoutes />
}

export default function App() {
  return <ThemeProvider><BrowserRouter><AppRoutes /></BrowserRouter></ThemeProvider>
}
