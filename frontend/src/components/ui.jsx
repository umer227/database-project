import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react'
import { label as labelize } from '../lib/format'

/* ----------------------------------------------------------------- toasts */
const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const push = useCallback((message, type = 'success') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t, { id, message, type }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 7000 : 4000)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`} role="status">
            {t.type === 'error' ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

/* ------------------------------------------------------------ basic bits */
export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      <div className="page-actions">{children}</div>
    </div>
  )
}

export function Loading({ text = 'Loading from Oracle...' }) {
  return <div className="loading"><Loader2 className="spin" size={20} /> {text}</div>
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null
  return (
    <div className="error-box">
      <AlertTriangle size={18} /> <span>{error}</span>
      {onRetry && <button className="btn btn-sm" onClick={onRetry}>Retry</button>}
    </div>
  )
}

const STATUS_CLASS = {
  AVAILABLE: 'green', RENTED: 'blue', MAINTENANCE: 'amber', RETIRED: 'gray',
  BOOKED: 'violet', ACTIVE: 'blue', RETURNED: 'green', CANCELLED: 'gray', OVERDUE: 'red',
  SCHEDULED: 'violet', IN_PROGRESS: 'amber', COMPLETED: 'green',
  DEPOSIT: 'violet', RENTAL: 'blue', LATE_FEE: 'red', DAMAGE: 'amber', REFUND: 'gray',
  ADMIN: 'red', MANAGER: 'violet', AGENT: 'blue', MECHANIC: 'amber', Y: 'green', N: 'gray',
}
export function Badge({ value, text }) {
  if (!value) return null
  return <span className={`badge badge-${STATUS_CLASS[value] || 'gray'}`}>{text || labelize(value)}</span>
}

export function StatCard({ icon: Icon, label, value, hint, tone = 'indigo' }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon tone-${tone}`}>{Icon && <Icon size={20} />}</div>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ table */
export function Table({ columns, rows, empty = 'No records found.', onRowClick, rowKey }) {
  if (!rows) return null
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>{columns.map((c) => <th key={c.key} className={c.align === 'right' ? 'right' : ''}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr><td colSpan={columns.length} className="empty">{empty}</td></tr>
          )}
          {rows.map((r, i) => (
            <tr key={rowKey ? r[rowKey] : i} onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={onRowClick ? 'clickable' : ''}>
              {columns.map((c) => (
                <td key={c.key} className={c.align === 'right' ? 'right' : ''} data-label={c.label}>
                  {c.render ? c.render(r) : r[c.key] ?? '-'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ------------------------------------------------------------------ modal */
export function Modal({ title, onClose, children, wide, footer }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Confirm({ title, message, confirmText = 'Delete', danger = true, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const go = async () => {
    setBusy(true)
    try {
      await onConfirm()
      onClose()
    } catch (e) {
      toast(e.message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal title={title} onClose={onClose} footer={
      <>
        <button className="btn" onClick={onClose}>Back</button>
        <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy} onClick={go}>
          {busy ? 'Working...' : confirmText}
        </button>
      </>
    }>
      <p>{message}</p>
    </Modal>
  )
}

/* -------------------------------------------------------------- form modal
   fields: [{ name, label, type: text|number|date|select|textarea|password|email,
              options: [{value,label}], required, min, max, step, placeholder, help, full }] */
export function FormModal({ title, fields, initial = {}, onSubmit, onClose, submitText = 'Save', wide }) {
  const [values, setValues] = useState(() => {
    const v = {}
    fields.forEach((f) => { v[f.name] = initial[f.name] ?? f.default ?? '' })
    return v
  })
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (name, value) => setValues((v) => ({ ...v, [name]: value }))

  const submit = async (e) => {
    e.preventDefault()
    setError(null)
    const payload = {}
    fields.forEach((f) => {
      let v = values[f.name]
      if (typeof v === 'string') v = v.trim()
      if (v === '') v = null
      else if (f.type === 'number' && v !== null) v = Number(v)
      else if (f.type === 'select' && f.numeric && v !== null) v = Number(v)
      if (!(f.omitEmpty && v === null)) payload[f.name] = v
    })
    setBusy(true)
    try {
      await onSubmit(payload)
      onClose()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title={title} onClose={onClose} wide={wide}>
      <form onSubmit={submit} className="form-grid">
        {fields.map((f) => (
          <label key={f.name} className={`field ${f.full ? 'full' : ''}`}>
            <span>{f.label}{f.required && <em>*</em>}</span>
            {f.type === 'select' ? (
              <select value={values[f.name] ?? ''} required={f.required} onChange={(e) => set(f.name, e.target.value)}>
                <option value="">{f.placeholder || '- select -'}</option>
                {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : f.type === 'textarea' ? (
              <textarea rows={3} value={values[f.name] ?? ''} required={f.required} maxLength={f.maxLength}
                        onChange={(e) => set(f.name, e.target.value)} placeholder={f.placeholder} />
            ) : (
              <input type={f.type || 'text'} value={values[f.name] ?? ''} required={f.required}
                     min={f.min} max={f.max} step={f.step} minLength={f.minLength} maxLength={f.maxLength}
                     pattern={f.pattern} placeholder={f.placeholder} autoComplete="off"
                     onChange={(e) => set(f.name, e.target.value)} />
            )}
            {f.help && <small className="muted">{f.help}</small>}
          </label>
        ))}
        {error && <div className="full"><ErrorBox error={error} /></div>}
        <div className="full form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : submitText}</button>
        </div>
      </form>
    </Modal>
  )
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value}
                className={`tab ${value === t.value ? 'active' : ''}`} onClick={() => onChange(t.value)}>
          {t.label}{t.count !== undefined && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Detail({ items }) {
  return (
    <dl className="detail">
      {items.map(([k, v]) => (
        <div key={k}><dt>{k}</dt><dd>{v ?? '-'}</dd></div>
      ))}
    </dl>
  )
}
