import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Ban, CreditCard, Eye, FileText, KeyRound, Plus, RotateCcw, Search } from 'lucide-react'
import { api } from '../lib/api'
import { useApi, useDebounced } from '../lib/hooks'
import { date, isoToday, money } from '../lib/format'
import { Badge, ErrorBox, FormModal, Loading, PageHeader, Table, Tabs, useToast } from '../components/ui'
import { InvoiceLink, PaymentModal, RentalDetailModal } from '../components/RentalModals'

const TABS = [
  { value: '', label: 'All' }, { value: 'BOOKED', label: 'Booked' }, { value: 'ACTIVE', label: 'Active' },
  { value: 'OVERDUE', label: 'Overdue' }, { value: 'RETURNED', label: 'Returned' }, { value: 'CANCELLED', label: 'Cancelled' },
]

export default function Bookings() {
  const toast = useToast()
  const navigate = useNavigate()
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const list = useApi('/api/rentals', { status, q: dq, limit: 300 }, [status, dq])
  const [paying, setPaying] = useState(null)
  const [cancelling, setCancelling] = useState(null)
  const [viewing, setViewing] = useState(null)
  const today = isoToday()

  const pickup = async (r) => {
    try {
      await api(`/api/rentals/${r.rental_id}/pickup`, { method: 'POST' })
      toast(`${r.booking_ref}: car handed over - ${r.plate_no} is now RENTED`)
      list.reload()
    } catch (e) { toast(e.message, 'error') }
  }
  const view = async (r) => {
    try { setViewing(await api(`/api/rentals/${r.rental_id}`)) } catch (e) { toast(e.message, 'error') }
  }

  return (
    <>
      <PageHeader title="Bookings & rentals" subtitle="Bookings are created by the PL/SQL procedure sp_create_booking">
        <Link className="btn btn-primary" to="/bookings/new"><Plus size={16} /> New booking</Link>
      </PageHeader>
      <Tabs tabs={TABS} value={status} onChange={setStatus} />
      <div className="filters card">
        <div className="input-icon grow"><Search size={16} />
          <input placeholder="Search booking ref, customer, plate, car..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <ErrorBox error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Loading /> : (
        <section className="card">
          <Table rowKey="rental_id" rows={list.data} columns={[
            { key: 'booking_ref', label: 'Ref', render: (r) => <strong>{r.booking_ref}</strong> },
            { key: 'customer_name', label: 'Customer' },
            { key: 'car_name', label: 'Car', render: (r) => <>{r.car_name}<div className="muted small">{r.plate_no} - {r.pickup_branch}</div></> },
            { key: 'start_date', label: 'Period', render: (r) => <>{date(r.start_date)}<div className="muted small">to {date(r.actual_return_date || r.due_date)}</div></> },
            { key: 'status', label: 'Status', render: (r) => <Badge value={r.days_overdue > 0 ? 'OVERDUE' : r.status} /> },
            { key: 'total_amount', label: 'Total', align: 'right', render: (r) => money(r.total_amount) },
            { key: 'balance_due', label: 'Balance', align: 'right', render: (r) => (
              <span className={r.balance_due > 0 && r.status === 'RETURNED' ? 'text-red' : ''}>{money(r.balance_due)}</span>) },
            { key: 'a', label: '', align: 'right', render: (r) => (
              <div className="row-actions">
                <button className="icon-btn" title="Details" onClick={() => view(r)}><Eye size={16} /></button>
                {r.status !== 'CANCELLED' && (
                  <InvoiceLink rentalId={r.rental_id} className="icon-btn" title="Invoice"><FileText size={16} /></InvoiceLink>)}
                {r.status === 'BOOKED' && r.start_date <= today && (
                  <button className="btn btn-sm btn-primary" onClick={() => pickup(r)}><KeyRound size={14} /> Pick up</button>)}
                {r.status === 'ACTIVE' && (
                  <button className="btn btn-sm btn-primary" onClick={() => navigate(`/return?rental=${r.rental_id}`)}><RotateCcw size={14} /> Return</button>)}
                {r.status !== 'CANCELLED' && Number(r.balance_due) !== 0 && (
                  <button className="icon-btn" title="Record payment" onClick={() => setPaying(r)}><CreditCard size={16} /></button>)}
                {r.status === 'CANCELLED' && Number(r.balance_due) < 0 && (
                  <button className="icon-btn" title="Refund" onClick={() => setPaying(r)}><CreditCard size={16} /></button>)}
                {r.status === 'BOOKED' && (
                  <button className="icon-btn danger" title="Cancel booking" onClick={() => setCancelling(r)}><Ban size={16} /></button>)}
              </div>) },
          ]} />
        </section>
      )}
      {paying && <PaymentModal rental={paying} onClose={() => setPaying(null)}
                               onDone={(res) => {
                                 toast(`Payment ${res.receipt_no} recorded. Balance now ${money(res.balance_due)}`)
                                 navigate(`/invoice/${res.rental_id}?payment=${res.payment_id}`) // invoice right after the payment
                               }} />}
      {cancelling && (
        <FormModal title={`Cancel ${cancelling.booking_ref}`} submitText="Cancel booking"
                   fields={[{ name: 'reason', label: 'Reason', full: true, maxLength: 200, placeholder: 'Customer changed plans' }]}
                   onSubmit={async (v) => {
                     await api(`/api/rentals/${cancelling.rental_id}/cancel`, { method: 'POST', body: v })
                     toast(`${cancelling.booking_ref} cancelled${cancelling.amount_paid > 0 ? ' - a refund of the deposit can now be recorded' : ''}`)
                     list.reload()
                   }}
                   onClose={() => setCancelling(null)} />
      )}
      {viewing && <RentalDetailModal rental={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}
