import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, CarFront, Printer } from 'lucide-react'
import { api } from '../lib/api'
import { date, dateTime, label, money, num } from '../lib/format'
import { methodLabel } from '../components/RentalModals'
import { ErrorBox, Loading } from '../components/ui'

const COMPANY = "Chaudhry's Rental Car"

/** Printable invoice of one rental. Data: Oracle view V_INVOICE + PAYMENT rows (GET /api/rentals/:id/invoice). */
export default function Invoice() {
  const { rentalId } = useParams()
  const [params] = useSearchParams()
  const highlight = params.get('payment')
  const navigate = useNavigate()
  const [inv, setInv] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    api(`/api/rentals/${rentalId}/invoice`).then(setInv).catch((e) => setError(e.message))
  }, [rentalId])

  useEffect(() => { if (inv) document.title = `${inv.invoice_no} - ${COMPANY}` }, [inv])

  const back = () => (window.history.length > 1 ? navigate(-1) : window.close())

  if (error) return <div className="invoice-page"><ErrorBox error={error} /></div>
  if (!inv) return <div className="invoice-page"><Loading /></div>

  const estimated = inv.status === 'BOOKED'
  const chargedDays = Number(inv.daily_rate) > 0
    ? Math.round(Number(inv.base_amount) / (Number(inv.daily_rate) * (1 - Number(inv.discount_pct || 0) / 100)))
    : inv.planned_days
  const balance = Number(inv.balance_due)
  const paidMsg = inv.status === 'CANCELLED'
    ? (balance < 0 ? `Refund due ${money(-balance)}` : 'Booking cancelled')
    : balance === 0 ? 'Paid in full' : balance < 0 ? `Overpaid - refund ${money(-balance)}` : `Balance due ${money(balance)}`
  const stamp = balance === 0 && inv.status !== 'CANCELLED' ? 'paid' : inv.status === 'CANCELLED' ? 'cancelled' : 'due'

  return (
    <div className="invoice-page">
      <div className="invoice-toolbar no-print">
        <button className="btn" onClick={back}><ArrowLeft size={16} /> Back</button>
        <button className="btn btn-primary" onClick={() => window.print()}><Printer size={16} /> Print / Save as PDF</button>
      </div>

      <article className="invoice">
        <header className="invoice-head">
          <div className="invoice-company">
            <div className="invoice-logo"><CarFront size={26} /></div>
            <div>
              <h1>{COMPANY}</h1>
              <div>{inv.pickup_branch}</div>
              <div className="muted">{inv.branch_address}, {inv.branch_city}</div>
              <div className="muted">{inv.branch_phone}{inv.branch_email ? ` - ${inv.branch_email}` : ''}</div>
            </div>
          </div>
          <div className="invoice-meta">
            <h2>{estimated ? 'PRO-FORMA INVOICE' : 'INVOICE'}</h2>
            <table>
              <tbody>
                <tr><th>Invoice no.</th><td>{inv.invoice_no}</td></tr>
                <tr><th>Booking ref</th><td>{inv.booking_ref}</td></tr>
                <tr><th>Booked on</th><td>{date(inv.booking_date)}</td></tr>
                <tr><th>Printed</th><td>{dateTime(new Date())}</td></tr>
                <tr><th>Status</th><td>{label(inv.status)}</td></tr>
              </tbody>
            </table>
          </div>
        </header>

        <section className="invoice-parties">
          <div>
            <h4>Bill to</h4>
            <strong>{inv.customer_name}</strong>
            <div>CNIC {inv.customer_cnic}</div>
            <div>{inv.customer_phone}</div>
            <div>{inv.customer_email}</div>
            {(inv.customer_address || inv.customer_city) && <div>{[inv.customer_address, inv.customer_city].filter(Boolean).join(', ')}</div>}
            <div className="muted">Licence {inv.license_no}</div>
          </div>
          <div>
            <h4>Vehicle & rental</h4>
            <strong>{inv.car_name} ({inv.plate_no})</strong>
            <div>{inv.category_name} - {inv.model_year} - {inv.color}</div>
            <div>Pickup: {date(inv.start_date)} at {inv.pickup_branch}</div>
            <div>Due: {date(inv.due_date)}</div>
            <div>Returned: {inv.actual_return_date ? `${date(inv.actual_return_date)}${inv.return_branch ? ` at ${inv.return_branch}` : ''}` : 'not yet'}</div>
            {inv.start_mileage != null && <div className="muted">Mileage {num(inv.start_mileage)} {'->'} {inv.end_mileage != null ? `${num(inv.end_mileage)} km` : '...'}</div>}
          </div>
        </section>

        <table className="invoice-lines">
          <thead><tr><th>Description</th><th className="right">Qty</th><th className="right">Rate</th><th className="right">Amount</th></tr></thead>
          <tbody>
            <tr>
              <td>Car rental - {inv.car_name}{Number(inv.discount_pct) > 0 ? ` (discount ${inv.discount_pct}%)` : ''}{estimated ? ' - estimated' : ''}</td>
              <td className="right">{chargedDays} day(s)</td>
              <td className="right">{money(inv.daily_rate)}</td>
              <td className="right">{money(inv.base_amount)}</td>
            </tr>
            {Number(inv.late_fee) > 0 && (
              <tr><td>Late return fee</td><td className="right">{inv.late_days} day(s)</td>
                <td className="right">{money(Number(inv.late_fee) / Math.max(1, Number(inv.late_days)))}</td>
                <td className="right">{money(inv.late_fee)}</td></tr>
            )}
            {Number(inv.damage_fee) > 0 && (
              <tr><td>Damage charges</td><td className="right">1</td><td className="right">{money(inv.damage_fee)}</td><td className="right">{money(inv.damage_fee)}</td></tr>
            )}
          </tbody>
          <tfoot>
            <tr className="grand"><td colSpan={3}>Total{estimated ? ' (estimated)' : ''}</td><td className="right">{money(inv.total_amount)}</td></tr>
          </tfoot>
        </table>

        <h4 className="invoice-sub">Payments received</h4>
        <table className="invoice-lines">
          <thead><tr><th>Receipt</th><th>Date</th><th>Type</th><th>Method</th><th>Received by</th><th className="right">Amount</th></tr></thead>
          <tbody>
            {(inv.payments || []).length === 0 && <tr><td colSpan={6} className="muted">No payments yet.</td></tr>}
            {(inv.payments || []).map((p) => (
              <tr key={p.payment_id} className={String(p.payment_id) === highlight ? 'hl' : ''}>
                <td>{p.receipt_no}</td><td>{dateTime(p.payment_date)}</td><td>{label(p.payment_type)}</td>
                <td>{methodLabel(p.method)}</td><td>{p.received_by_name || '-'}</td>
                <td className="right">{p.payment_type === 'REFUND' ? '-' : ''}{money(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <section className="invoice-summary">
          <div className={`invoice-stamp ${stamp}`}>{paidMsg}</div>
          <table>
            <tbody>
              <tr><th>Total</th><td>{money(inv.total_amount)}</td></tr>
              <tr><th>Paid (net of refunds)</th><td>{money(inv.amount_paid)}</td></tr>
              <tr className="grand"><th>Balance due</th><td>{money(Math.max(0, balance))}</td></tr>
            </tbody>
          </table>
        </section>

        <footer className="invoice-foot">
          <p>Booked by {inv.booked_by_name || '-'}. Late returns are charged per started day at the category's late fee.</p>
          <p>Thank you for choosing {COMPANY}. This invoice is generated from the Oracle database (view V_INVOICE).</p>
        </footer>
      </article>
    </div>
  )
}
