import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

// Light / dark theme. The choice is kept in localStorage; with no choice the system setting is used.
// index.html sets data-theme before React starts, so the page never flashes the wrong colours.
const KEY = 'rc.theme'

function startTheme() {
  const set = document.documentElement.dataset.theme
  if (set === 'dark' || set === 'light') return set
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const ThemeContext = createContext({ theme: 'light', toggle: () => {} })

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(startTheme)
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  const toggle = useCallback(() => setTheme((t) => {
    const next = t === 'dark' ? 'light' : 'dark'
    try { localStorage.setItem(KEY, next) } catch { /* private mode: still switches */ }
    return next
  }), [])
  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)

// Chart series colours: the dark set uses the ember (orange) accent and brighter tones for the black cards.
const CHART = {
  light: { primary: '#4f46e5', soft: '#c7d2fe', green: '#16a34a', blue: '#2563eb', amber: '#d97706', red: '#dc2626', violet: '#7c3aed', gray: '#64748b' },
  dark: { primary: '#f97316', soft: '#a8552c', green: '#4ade80', blue: '#60a5fa', amber: '#fbbf24', red: '#ef4444', violet: '#a78bfa', gray: '#a1a1aa' },
}
export const useChartColors = () => CHART[useTheme().theme]

export function ThemeToggle({ className = 'btn btn-ghost', iconOnly = false }) {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  const text = dark ? 'Light mode' : 'Dark mode'
  return (
    <button type="button" className={className} onClick={toggle} title={text} aria-label={text}>
      {dark ? <Sun size={16} /> : <Moon size={16} />}
      {!iconOnly && <span>{text}</span>}
    </button>
  )
}
