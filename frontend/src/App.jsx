import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Layout from './components/Layout'
import { session } from './lib/api'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Cars from './pages/Cars'
import Customers from './pages/Customers'
import Bookings from './pages/Bookings'
import NewBooking from './pages/NewBooking'
import ReturnCar from './pages/ReturnCar'
import Payments from './pages/Payments'
import Maintenance from './pages/Maintenance'
import Reports from './pages/Reports'
import Branches from './pages/Branches'
import Employees from './pages/Employees'
import Invoice from './pages/Invoice'
import RatePrediction from './pages/RatePrediction'

function RequireAuth({ children }) {
  const location = useLocation()
  if (!session.token) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/invoice/:rentalId" element={<RequireAuth><Invoice /></RequireAuth>} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Dashboard />} />
        <Route path="cars" element={<Cars />} />
        <Route path="customers" element={<Customers />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="bookings/new" element={<NewBooking />} />
        <Route path="return" element={<ReturnCar />} />
        <Route path="payments" element={<Payments />} />
        <Route path="maintenance" element={<Maintenance />} />
        <Route path="reports" element={<Reports />} />
        <Route path="rate-prediction" element={<RatePrediction />} />
        <Route path="branches" element={<Branches />} />
        <Route path="employees" element={<Employees />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
