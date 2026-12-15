import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CarFront, Lock, User } from 'lucide-react'
import { api, session } from '../lib/api'
import { ErrorBox } from '../components/ui'
import { ThemeToggle } from '../lib/theme'

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await api('/api/auth/login', { method: 'POST', body: { username, password } })
      session.save(res.access_token, res.user)
      navigate(location.state?.from || '/', { replace: true })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <ThemeToggle className="icon-btn login-theme" iconOnly />
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand">
          <CarFront size={36} />
          <h1>RentalCar</h1>
          <p className="muted">Staff sign-in - car rental management</p>
        </div>
        <label className="field">
          <span>Username</span>
          <div className="input-icon"><User size={16} />
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus required autoComplete="username" />
          </div>
        </label>
        <label className="field">
          <span>Password</span>
          <div className="input-icon"><Lock size={16} />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          </div>
        </label>
        <ErrorBox error={error} />
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
        <p className="muted small center">Demo accounts are listed in docs/MORNING_SUMMARY.md</p>
      </form>
    </div>
  )
}
