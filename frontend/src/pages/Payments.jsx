import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Plus, Search } from 'lucide-react'
import { useApi, useDebounced } from '../lib/hooks'
import { dateTime, money } from '../lib/format'
import { Badge, ErrorBox, Loading, PageHeader, StatCard, Table, useToast } from '../components/ui'
import { InvoiceLink, METHODS, PaymentModal, methodLabel } from '../components/RentalModals'
import { Wallet } from 'lucide-react'

export default function Payments() {
  const toast = useToast()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [method, setMethod] = useState('')
  const [type, setType] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const dq = useDebounced(q)
  const list = useApi('/api/payments', { q: dq, method, payment_type: type, date_from: from, date_to: to }, [dq, method, type, from, to])
  const open = useApi('/api/rentals', { limit: 1000 })
  const [adding, setAdding] = useState(false)
  const payable = (open.data || []).filter((r) => r.status !== 'CANCELLED' ? Number(r.balance_due) !== 0 : Number(r.balance_due) < 0)
  const totals = useMemo(() => {
    const rows = list.data || []
    const inflow = rows.filter((p) => p.payment_type !== 'REFUND').reduce((s, p) => s + Number(p.amount), 0)
    const refunds = rows.filter((p) => p.payment_type === 'REFUND').reduce((s, p) => s + Number(p.amount), 0)
    return { inflow, refunds, count: rows.length }
  }, [list.data])

  return (
    <>
      <PageHeader title="Payments" subtitle="Payments are recorded through the PL/SQL procedure sp_record_payment">
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> Record payment</button>
      </PageHeader>
      <div className="stats-grid three">
        <StatCard icon={Wallet} tone="green" label="Received (filtered)" value={money(totals.inflow)} hint={`${totals.count} transactions`} />
        <StatCard icon={Wallet} tone="red" label="Refunded (filtered)" value={money(totals.refunds)} />
        <StatCard icon={Wallet} tone="indigo" label="Net" value={money(totals.inflow - totals.refunds)} />
      </div>
      <div className="filters card">
        <div className="input-icon grow"><Search size={16} />
          <input placeholder="Receipt, booking ref, customer..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">All methods</option>
          {METHODS.map((m) => <option key={m} value={m}>{methodLabel(m)}</option>)}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {['DEPOSIT', 'RENTAL', 'LATE_FEE', 'DAMAGE', 'REFUND'].map((m) => <option key={m} value={m}>{m.replace('_', ' ').toLowerCase()}</option>)}
        </select>
        <label className="inline-field">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="inline-field">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <ErrorBox error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Loading /> : (
        <section className="card">
          <Table rowKey="payment_id" rows={list.data} columns={[
            { key: 'receipt_no', label: 'Receipt', render: (p) => <strong>{p.receipt_no}</strong> },
            { key: 'payment_date', label: 'Date', render: (p) => dateTime(p.payment_date) },
            { key: 'booking_ref', label: 'Booking' },
            { key: 'customer_name', label: 'Customer' },
            { key: 'branch_name', label: 'Branch' },
            { key: 'payment_type', label: 'Type', render: (p) => <Badge value={p.payment_type} /> },
            { key: 'method', label: 'Method', render: (p) => methodLabel(p.method) },
            { key: 'received_by_name', label: 'Received by' },
            { key: 'amount', label: 'Amount', align: 'right', render: (p) => <span className={p.payment_type === 'REFUND' ? 'text-red' : ''}>{p.payment_type === 'REFUND' ? '-' : ''}{money(p.amount)}</span> },
            { key: 'inv', label: '', align: 'right', render: (p) => (
              <InvoiceLink rentalId={p.rental_id} paymentId={p.payment_id} className="icon-btn" title={`Invoice for ${p.receipt_no}`}><FileText size={16} /></InvoiceLink>) },
          ]} />
        </section>
      )}
      {adding && <PaymentModal rentals={payable} onClose={() => setAdding(false)}
                               onDone={(res) => {
                                 toast(`Payment ${res.receipt_no} recorded. Balance ${money(res.balance_due)}`)
                                 navigate(`/invoice/${res.rental_id}?payment=${res.payment_id}`) // invoice right after the payment
                               }} />}
    </>
  )
}
