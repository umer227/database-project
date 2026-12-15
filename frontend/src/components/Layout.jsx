import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  BarChart3, Building2, Car, CarFront, CalendarPlus, ClipboardList, CreditCard, LayoutDashboard,
  LogOut, Menu, RotateCcw, Sparkles, Users, UserCog, Wrench,
} from 'lucide-react'
import { session } from '../lib/api'
import { ThemeToggle } from '../lib/theme'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/cars', label: 'Cars', icon: Car },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/bookings/new', label: 'New booking', icon: CalendarPlus },
  { to: '/bookings', label: 'Bookings', icon: ClipboardList, end: true },
  { to: '/return', label: 'Return car', icon: RotateCcw },
  { to: '/payments', label: 'Payments', icon: CreditCard },
  { to: '/maintenance', label: 'Maintenance', icon: Wrench },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/rate-prediction', label: 'AI rate prediction', icon: Sparkles },
  { to: '/branches', label: 'Branches & fleet', icon: Building2 },
  { to: '/employees', label: 'Employees', icon: UserCog },
]

export default function Layout() {
  const user = session.user
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const logout = () => {
    session.clear()
    navigate('/login')
  }
  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <CarFront size={26} />
          <div className="brand-text">
            <strong>RentalCar</strong>
            <small>Oracle 19c edition</small>
          </div>
          <ThemeToggle className="theme-pill" />
        </div>
        <nav onClick={() => setOpen(false)}>
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon size={18} /> <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="user-chip">
            <div className="avatar">CR</div>
            <div>
              <div className="user-name">Chaudhry&apos;s Rental Car</div>
              <div className="user-role">{user?.job_role || user?.role} - {user?.branch_name}</div>
            </div>
          </div>
          <div className="sidebar-actions">
            <ThemeToggle className="btn btn-ghost side-btn" />
            <button className="btn btn-ghost side-btn" onClick={logout}><LogOut size={16} /> Log out</button>
          </div>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <span className="topbar-title">Car Rental Management</span>
          <ThemeToggle className="icon-btn topbar-theme" iconOnly />
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
