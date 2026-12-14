const moneyFmt = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 })

export const money = (v) => (v === null || v === undefined ? '-' : `Rs ${moneyFmt.format(Number(v))}`)
export const num = (v) => (v === null || v === undefined ? '-' : moneyFmt.format(Number(v)))

export function date(v) {
  if (!v) return '-'
  const d = new Date(String(v).length === 10 ? `${v}T00:00:00` : v)
  if (Number.isNaN(d.getTime())) return String(v)
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function dateTime(v) {
  if (!v) return '-'
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return String(v)
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function isoToday(offsetDays = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const dayOnly = (v) => (v ? String(v).slice(0, 10) : '')

export const label = (s) => (s ? String(s).replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : '')
