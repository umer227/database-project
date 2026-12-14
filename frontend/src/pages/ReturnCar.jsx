import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, CreditCard, RotateCcw } from 'lucide-react'
import { api } from '../lib/api'
import { useApi, useDebounced } from '../lib/hooks'
import { date, isoToday, money, num } from '../lib/format'
import { Badge, Detail, ErrorBox, Loading, PageHeader, useToast } from '../components/ui'
import { PaymentModal } from '../components/RentalModals'

export default function ReturnCar() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const active = useApi('/api/rentals', { status: 'ACTIVE', limit: 500 })
  const branches = useApi('/api/branches')
  const rentalId = params.get('rental') || ''
  const rental = (active.data || []).find((r) => String(r.rental_id) === rentalId)
  const [form, setForm] = useState({ return_date: isoToday(), end_mileage: '', return_branch_id: '', damage_fee: 0, notes: '' })
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [paying, setPaying] = useState(false)
  const dForm = useDebounced(form, 250)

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
            <button className="btn" onClick={() => { setResult(null); setParams({}) }}>Return another car</button>
          </div>
        </section>
        {paying && <PaymentModal rental={r} onClose={() => setPaying(false)} onDone={async (res) => {
          toast(`Payment ${res.receipt_no} recorded. Balance ${money(res.balance_due)}`)
          setResult({ ...result, balance_due: res.balance_due, rental: await api(`/api/rentals/${r.rental_id}`) })
        }} />}
      </>
    )
  }

  return (
    <>
      <PageHeader title="Return a car" subtitle="Final bill incl. late fees is calculated by the PL/SQL procedure sp_return_car" />
      <div className="grid-booking">
        <section className="card">
          <h3>Active rentals</h3>
          {active.loading && !active.data ? <Loading /> : (
            <div className="pick-list">
              {(active.data || []).length === 0 && <p className="muted">No active rentals.</p>}
              {(active.data || []).map((r) => (
                <button key={r.rental_id} className={`pick-item ${String(r.rental_id) === rentalId ? 'selected' : ''}`}
                        onClick={() => setParams({ rental: r.rental_id })}>
                  <div><strong>{r.booking_ref}</strong> {r.days_overdue > 0 && <Badge value="OVERDUE" text={`${r.days_overdue} day(s) late`} />}</div>
                  <div className="small">{r.customer_name} - {r.car_name} ({r.plate_no})</div>
                  <div className="muted small">{date(r.start_date)} to {date(r.due_date)} - {r.pickup_branch}</div>
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          {!rental ? <p className="muted">Select an active rental on the left.</p> : (
            <>
              <h3>{rental.booking_ref} - {rental.car_name}</h3>
              <Detail items={[
                ['Customer', `${rental.customer_name} (${rental.customer_phone})`], ['Plate', rental.plate_no],
                ['Start', date(rental.start_date)], ['Due', date(rental.due_date)],
                ['Start mileage', `${num(rental.start_mileage)} km`], ['Daily rate', money(rental.daily_rate)],
                ['Paid so far', money(rental.amount_paid)],
              ]} />
              <form className="form-grid mt" onSubmit={submit}>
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
                {quote && (
                  <div className="full quote">
                    <div><span>Base ({money(quote.daily_rate)}/day{quote.discount_pct ? `, -${quote.discount_pct}%` : ''})</span><strong>{money(quote.base_amount)}</strong></div>
                    <div className={quote.late_days > 0 ? 'text-red' : ''}><span>Late fee ({quote.late_days} day(s))</span><strong>{money(quote.late_fee)}</strong></div>
                    <div><span>Damage</span><strong>{money(quote.damage_fee)}</strong></div>
                    <div className="total"><span>Total</span><strong>{money(quote.total_amount)}</strong></div>
                    <div><span>Paid</span><strong>-{money(quote.amount_paid)}</strong></div>
                    <div className="total"><span>Balance due</span><strong>{money(quote.balance_due)}</strong></div>
                  </div>
                )}
                {error && <div className="full"><ErrorBox error={error} /></div>}
                <div className="full"><button className="btn btn-primary" disabled={busy}><RotateCcw size={16} /> {busy ? 'Processing...' : 'Confirm return'}</button></div>
              </form>
            </>
          )}
        </section>
      </div>
    </>
  )
}
