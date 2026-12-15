import { Link } from 'react-router-dom'
import { FileText } from 'lucide-react'
import { api } from '../lib/api'
import { date, dateTime, label, money } from '../lib/format'
import { Badge, Detail, FormModal, Modal, Table } from './ui'

// must match CK_PAYMENT_METHOD / CK_PAYMENT_TYPE in db/02_tables.sql
export const METHODS = ['CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'BANK_TRANSFER', 'ONLINE']
export const TYPES = ['DEPOSIT', 'RENTAL', 'LATE_FEE', 'DAMAGE', 'REFUND']
export const methodLabel = (m) => label(m)
const opt = (v) => ({ value: v, label: label(v) })

/** Opens the printable invoice of a rental (optionally highlighting one payment) in a new tab. */
export function InvoiceLink({ rentalId, paymentId, children, className = 'btn', title = 'Invoice' }) {
  const to = `/invoice/${rentalId}${paymentId ? `?payment=${paymentId}` : ''}`
  return (
    <Link className={className} to={to} target="_blank" rel="noopener" title={title}>
      {children || <><FileText size={16} /> Invoice</>}
    </Link>
  )
}

/** Record a payment for one rental (calls sp_record_payment through the API). */
export function PaymentModal({ rental, rentals, onDone, onClose }) {
  const balance = rental ? Number(rental.balance_due) : 0
  const fields = [
    rental
      ? null
      : { name: 'rental_id', label: 'Rental', type: 'select', numeric: true, required: true, full: true,
          options: (rentals || []).map((r) => ({
            value: r.rental_id,
            label: `${r.booking_ref} - ${r.customer_name} - ${r.car_name} - balance ${money(r.balance_due)}`,
          })) },
    { name: 'amount', label: 'Amount (Rs)', type: 'number', required: true, min: 1, step: '0.01',
      help: rental ? (balance >= 0 ? `Outstanding balance: ${money(balance)}` : `Overpaid by ${money(-balance)} (refund possible)`) : null },
    { name: 'method', label: 'Method', type: 'select', required: true, options: METHODS.map(opt) },
    { name: 'payment_type', label: 'Type', type: 'select', required: true, options: TYPES.map(opt) },
    { name: 'notes', label: 'Notes', maxLength: 300, full: true },
  ].filter(Boolean)

  const defaultType = rental
    ? balance < 0 ? 'REFUND' : rental.status === 'BOOKED' ? 'DEPOSIT' : Number(rental.late_fee) > 0 && balance <= Number(rental.late_fee) ? 'LATE_FEE' : 'RENTAL'
    : 'RENTAL'
  return (
    <FormModal
      title={rental ? `Payment for ${rental.booking_ref}` : 'Record payment'}
      fields={fields}
      initial={{ amount: rental ? Math.abs(balance) || '' : '', method: 'CASH', payment_type: defaultType }}
      submitText="Record payment"
      onSubmit={async (v) => {
        const res = await api('/api/payments', { method: 'POST', body: { ...v, rental_id: rental ? rental.rental_id : v.rental_id } })
        onDone?.(res)
      }}
      onClose={onClose}
    />
  )
}

/** Full rental details incl. payments. */
export function RentalDetailModal({ rental, onClose }) {
  const r = rental
  return (
    <Modal wide title={`Booking ${r.booking_ref}`} onClose={onClose}
           footer={r.status !== 'CANCELLED' && <InvoiceLink rentalId={r.rental_id} className="btn btn-primary" />}>
      <Detail items={[
        ['Status', <Badge value={r.days_overdue > 0 ? 'OVERDUE' : r.status} />],
        ['Customer', `${r.customer_name} (${r.customer_phone})`],
        ['Car', `${r.car_name} - ${r.plate_no} (${r.category_name})`],
        ['Pickup branch', r.pickup_branch], ['Return branch', r.return_branch],
        ['Start', date(r.start_date)], ['Due', date(r.due_date)], ['Returned', date(r.actual_return_date)],
        ['Mileage', r.start_mileage ? `${r.start_mileage} -> ${r.end_mileage ?? '...'} km` : '-'],
        ['Daily rate', money(r.daily_rate)], ['Discount', `${r.discount_pct}%`],
        ['Base amount', money(r.base_amount)], ['Late fee', money(r.late_fee)], ['Damage fee', money(r.damage_fee)],
        ['Total', <strong>{money(r.total_amount)}</strong>], ['Paid', money(r.amount_paid)],
        ['Balance', <strong className={r.balance_due > 0 ? 'text-red' : ''}>{money(r.balance_due)}</strong>],
        ['Booked by', r.booked_by_name], ['Created', dateTime(r.created_at)], ['Notes', r.notes],
      ]} />
      <h3 className="mt">Payments</h3>
      <Table rowKey="payment_id" rows={r.payments || []} empty="No payments yet." columns={[
        { key: 'receipt_no', label: 'Receipt' },
        { key: 'payment_date', label: 'Date', render: (p) => dateTime(p.payment_date) },
        { key: 'payment_type', label: 'Type', render: (p) => <Badge value={p.payment_type} /> },
        { key: 'method', label: 'Method', render: (p) => methodLabel(p.method) },
        { key: 'received_by_name', label: 'Received by' },
        { key: 'amount', label: 'Amount', align: 'right', render: (p) => (p.payment_type === 'REFUND' ? '-' : '') + money(p.amount) },
      ]} />
    </Modal>
  )
}
