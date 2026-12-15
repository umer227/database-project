import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, CreditCard, RotateCcw, Search } from 'lucide-react'
import { api } from '../lib/api'
import { useApi, useDebounced } from '../lib/hooks'
import { date, isoToday, money, num } from '../lib/format'
import { Badge, Detail, ErrorBox, Loading, PageHeader, useToast } from '../components/ui'
import { InvoiceLink, PaymentModal } from '../components/RentalModals'

export default function ReturnCar() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const active = useApi('/api/rentals', { status: 'ACTIVE', limit: 500 })
  const branches = useApi('/api/branches')
  const rentalId = params.get('rental') || ''
  const rental = (active.data || []).find((r) => String(r.rental_id) === rentalId)
  const [filter, setFilter] = useState('')
  const [form, setForm] = useState({ return_date: isoToday(), end_mileage: '', return_branch_id: '', damage_fee: 0, notes: '' })
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [paying, setPaying] = useState(false)
  const dForm = useDebounced(form, 250)

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const all = [...(active.data || [])].sort((a, b) => (b.days_overdue || 0) - (a.days_overdue || 0))
    return q ? all.filter((r) => `${r.booking_ref} ${r.customer_name} ${r.car_name} ${r.plate_no}`.toLowerCase().includes(q)) : all
  }, [active.data, filter])
  const overdue = (active.data || []).filter((r) => r.days_overdue > 0).length

  useEffect(() => {
    // (after a return the rental leaves the ACTIVE list; keep showing the result then)
    if (rental) {
      setForm((f) => ({ ...f, end_mileage: rental.start_mileage ?? 0, return_branch_id: rental.pickup_branch_id }))
      setResult(null)
      setError(null)
    }
  }, [rental?.rental_id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rental) { setQuote(null); return }
    api(`/api/rentals/${rental.rental_id}/return-quote`, { params: { return_date: dForm.return_date, damage_fee: dForm.damage_fee || 0 } })
      .then(setQuote).catch((e) => setError(e.message))
  }, [rental?.rental_id, dForm.return_date, dForm.damage_fee]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const res = await api(`/api/rentals/${rental.rental_id}/return`, { method: 'POST', body: {
        return_date: form.return_date, end_mileage: Number(form.end_mileage),
        return_branch_id: form.return_branch_id ? Number(form.return_branch_id) : null,
        damage_fee: Number(form.damage_fee) || 0, notes: form.notes || null } })
      setResult(res)
      toast(`${rental.booking_ref} returned - ${rental.plate_no} is AVAILABLE again`)
      active.reload()
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  if (result) {
    const r = result.rental
    return (
      <>
        <PageHeader title="Car returned" />
        <section className="card success-card">
          <CheckCircle2 size={40} />
          <h2>{r.booking_ref} - {r.car_name} ({r.plate_no})</h2>
          <Detail items={[
            ['Customer', r.customer_name], ['Returned on', date(r.actual_return_date)],
            ['Base amount', money(result.base_amount)], ['Late fee', money(result.late_fee)],
            ['Damage fee', money(r.damage_fee)], ['Final total', <strong>{money(result.total_amount)}</strong>],
            ['Already paid', money(r.amount_paid)], ['Balance due', <strong className={result.balance_due > 0 ? 'text-red' : ''}>{money(result.balance_due)}</strong>],
          ]} />
          <div className="btn-row">
            {Number(result.balance_due) !== 0 && <button className="btn btn-primary" onClick={() => setPaying(true)}><CreditCard size={16} /> {result.balance_due > 0 ? 'Collect balance' : 'Refund overpayment'}</button>}
            <InvoiceLink rentalId={r.rental_id} />
            <button className="btn" onClick={() => { setResult(null); setParams({}) }}>Return another car</button>
          </div>
        </section>
        {paying && <PaymentModal rental={r} onClose={() => setPaying(false)} onDone={async (res) => {
          toast(`Payment ${res.receipt_no} recorded. Balance ${money(res.balance_due)} - open "Invoice" to print it`)
          setResult({ ...result, balance_due: res.balance_due, rental: await api(`/api/rentals/${r.rental_id}`) })
        }} />}
      </>
    )
  }

  if (!rental) {
    return (
      <>
        <PageHeader title="Return a car" subtitle="Pick the rental that is coming back. The final bill incl. late fees is calculated by the PL/SQL procedure sp_return_car." />
        <div className="filters card">
          <div className="input-icon grow"><Search size={16} />
            <input placeholder="Search booking ref, customer, car, plate..." value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
          <span className="muted small">{(active.data || []).length} active rental(s){overdue ? `, ${overdue} overdue` : ''}</span>
        </div>
        <ErrorBox error={active.error} onRetry={active.reload} />
        {active.loading && !active.data ? <Loading /> : (
          <div className="pick-grid">
            {shown.length === 0 && <p className="muted">No active rentals{filter ? ' match the search' : ''}.</p>}
            {shown.map((r) => (
              <button key={r.rental_id} className={`pick-item ${r.days_overdue > 0 ? 'late' : ''}`} onClick={() => setParams({ rental: r.rental_id })}>
                <div className="pick-head"><strong>{r.booking_ref}</strong> {r.days_overdue > 0 && <Badge value="OVERDUE" text={`${r.days_overdue} day(s) late`} />}</div>
                <div>{r.car_name} <span className="muted">({r.plate_no})</span></div>
                <div className="small">{r.customer_name} - {r.customer_phone}</div>
                <div className="muted small">{date(r.start_date)} to {date(r.due_date)} - {r.pickup_branch}</div>
              </button>
            ))}
          </div>
        )}
      </>
    )
  }

  return (
    <>
      <PageHeader title={`Return ${rental.booking_ref}`} subtitle={`${rental.car_name} (${rental.plate_no}) - ${rental.customer_name}`}>
        <button className="btn" onClick={() => setParams({})}><ArrowLeft size={16} /> All active rentals</button>
      </PageHeader>
      <form className="grid-return" onSubmit={submit}>
        <section className="card">
          <h3>Rental</h3>
          <Detail items={[
            ['Customer', `${rental.customer_name} (${rental.customer_phone})`], ['Car', `${rental.car_name} - ${rental.plate_no}`],
            ['Start', date(rental.start_date)], ['Due', <>{date(rental.due_date)} {rental.days_overdue > 0 && <Badge value="OVERDUE" text={`${rental.days_overdue} day(s) late`} />}</>],
            ['Start mileage', `${num(rental.start_mileage)} km`], ['Daily rate', money(rental.daily_rate)],
            ['Pickup branch', rental.pickup_branch], ['Paid so far', money(rental.amount_paid)],
          ]} />
          <h3 className="mt">Return details</h3>
          <div className="form-grid">
            <label className="field"><span>Return date</span>
              <input type="date" min={rental.start_date} max={isoToday()} value={form.return_date} onChange={(e) => set('return_date', e.target.value)} required /></label>
            <label className="field"><span>End mileage (km)</span>
              <input type="number" min={rental.start_mileage || 0} value={form.end_mileage} onChange={(e) => set('end_mileage', e.target.value)} required /></label>
            <label className="field"><span>Return branch</span>
              <select value={form.return_branch_id} onChange={(e) => set('return_branch_id', e.target.value)}>
                {(branches.data || []).map((b) => <option key={b.branch_id} value={b.branch_id}>{b.name}</option>)}
              </select></label>
            <label className="field"><span>Damage fee (Rs)</span>
              <input type="number" min={0} value={form.damage_fee} onChange={(e) => set('damage_fee', e.target.value)} /></label>
            <label className="field full"><span>Notes</span>
              <input maxLength={200} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Condition, fuel level..." /></label>
          </div>
        </section>
        <section className="card">
          <h3>Final bill (live preview from Oracle)</h3>
          {!quote ? <Loading /> : (
            <div className="quote">
              <div><span>Base ({money(quote.daily_rate)}/day{quote.discount_pct ? `, -${quote.discount_pct}%` : ''})</span><strong>{money(quote.base_amount)}</strong></div>
              <div className={quote.late_days > 0 ? 'text-red' : ''}><span>Late fee ({quote.late_days} day(s))</span><strong>{money(quote.late_fee)}</strong></div>
              <div><span>Damage</span><strong>{money(quote.damage_fee)}</strong></div>
              <div className="total"><span>Total</span><strong>{money(quote.total_amount)}</strong></div>
              <div><span>Paid</span><strong>-{money(quote.amount_paid)}</strong></div>
              <div className="total"><span>Balance due</span><strong>{money(quote.balance_due)}</strong></div>
            </div>
          )}
          <ErrorBox error={error} />
          <button className="btn btn-primary btn-block mt" disabled={busy}><RotateCcw size={16} /> {busy ? 'Processing...' : 'Confirm return'}</button>
          <p className="muted small">After the return you can collect the balance and print the invoice.</p>
        </section>
      </form>
    </>
  )
}
