import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarCheck, CarFront, CheckCircle2, CircleCheck, CreditCard, KeyRound, Search, UserPlus, X } from 'lucide-react'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'
import { date, isoToday, money, num } from '../lib/format'
import { Badge, ErrorBox, FormModal, Loading, PageHeader, useToast } from '../components/ui'
import { InvoiceLink, PaymentModal } from '../components/RentalModals'
import { customerFields } from './Customers'

const MAX_CARS = 5 // same limit as the API (MultiBookingIn.car_ids)

// "Add customer" on this page also asks how many cars the new customer needs at the same time.
// cars_needed is only used by this page; it is removed before the customer is saved.
const bookingCustomerFields = [
  ...customerFields,
  { name: 'cars_needed', label: 'Cars needed at the same time', type: 'number', min: 1, max: MAX_CARS, step: 1, default: 1,
    required: true, help: `1-${MAX_CARS} cars for the same dates - you pick them in step 3` },
]

export default function NewBooking() {
  const toast = useToast()
  const customers = useApi('/api/customers')
  const branches = useApi('/api/branches')
  const categories = useApi('/api/categories')
  const [custQuery, setCustQuery] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [form, setForm] = useState({ start_date: isoToday(), due_date: isoToday(3), branch_id: '', category_id: '', discount_pct: 0, notes: '' })
  const [cars, setCars] = useState(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState([]) // several cars for the same customer and dates
  const [carsNeeded, setCarsNeeded] = useState(1)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null) // { rentals: [...], grand_total }
  const [addingCustomer, setAddingCustomer] = useState(false)
  const [paying, setPaying] = useState(null)
  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setCars(null); setSelected([]) }

  const filteredCustomers = useMemo(() => {
    const q = custQuery.trim().toLowerCase()
    const all = customers.data || []
    return q ? all.filter((c) => `${c.full_name} ${c.phone} ${c.cnic} ${c.email}`.toLowerCase().includes(q)) : all
  }, [customers.data, custQuery])
  const customer = (customers.data || []).find((c) => String(c.customer_id) === String(customerId))

  const isSelected = (c) => selected.some((s) => s.car_id === c.car_id)
  const toggle = (c) => {
    setError(null)
    if (isSelected(c)) setSelected(selected.filter((s) => s.car_id !== c.car_id))
    else if (carsNeeded === 1) setSelected([c]) // one car: clicking another car swaps it
    else if (selected.length >= carsNeeded) setError(`${carsNeeded} cars are needed and ${carsNeeded} are already selected. Remove one first, or increase "Cars needed".`)
    else setSelected([...selected, c])
  }
  const changeCarsNeeded = (v) => {
    const n = Math.min(MAX_CARS, Math.max(1, Number(v) || 1))
    setCarsNeeded(n)
    setSelected((sel) => sel.slice(0, n))
    setError(null)
  }
  const missing = carsNeeded - selected.length
  const estTotal = selected.reduce((s, c) => s + Number(c.estimated_total), 0)
  const estDeposit = selected.reduce((s, c) => s + Number(c.deposit_amount), 0)

  const search = async (e) => {
    e?.preventDefault?.()
    setError(null); setSearching(true); setSelected([])
    try {
      setCars(await api('/api/cars/available', { params: {
        start_date: form.start_date, end_date: form.due_date, branch_id: form.branch_id,
        category_id: form.category_id, discount_pct: form.discount_pct || 0 } }))
    } catch (err) { setError(err.message); setCars(null) }
    setSearching(false)
  }

  const book = async () => {
    setBusy(true); setError(null)
    try {
      // one transaction in Oracle: either every selected car is booked, or none
      const res = await api('/api/rentals/multi', { method: 'POST', body: {
        customer_id: Number(customerId), car_ids: selected.map((c) => c.car_id), start_date: form.start_date,
        due_date: form.due_date, discount_pct: Number(form.discount_pct) || 0, notes: form.notes || null } })
      setResult(res)
      toast(res.bookings.length > 1
        ? `${res.bookings.length} bookings created: ${res.bookings.map((b) => b.booking_ref).join(', ')}`
        : `Booking ${res.bookings[0].booking_ref} created`)
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  const refresh = async (rentalId) => {
    const fresh = await api(`/api/rentals/${rentalId}`)
    setResult((r) => ({ ...r, rentals: r.rentals.map((x) => (x.rental_id === rentalId ? fresh : x)) }))
  }
  const pickupNow = async (r) => {
    try {
      await api(`/api/rentals/${r.rental_id}/pickup`, { method: 'POST' })
      await refresh(r.rental_id)
      toast(`${r.booking_ref}: car handed over to the customer`)
    } catch (e) { toast(e.message, 'error') }
  }
  const reset = () => { setResult(null); setCars(null); setSelected([]); setCarsNeeded(1) }

  if (result) {
    const list = result.rentals
    const total = list.reduce((s, r) => s + Number(r.total_amount), 0)
    const balance = list.reduce((s, r) => s + Number(r.balance_due), 0)
    return (
      <>
        <PageHeader title={list.length > 1 ? `${list.length} bookings confirmed` : 'Booking confirmed'}
                    subtitle={`${list[0].customer_name} - ${date(list[0].start_date)} to ${date(list[0].due_date)} - ${list[0].planned_days} day(s)`}>
          <Link className="btn" to="/bookings">All bookings</Link>
          <button className="btn btn-primary" onClick={reset}>New booking</button>
        </PageHeader>
        <section className="card success-banner">
          <CheckCircle2 size={28} />
          <div>
            <strong>{list.map((r) => r.booking_ref).join(', ')}</strong>
            <div className="muted">Total {money(total)} - balance {money(balance)}. Each car has its own booking, invoice and payments.</div>
          </div>
        </section>
        <div className="result-grid">
          {list.map((r) => (
            <section key={r.rental_id} className="card result-card">
              <div className="card-head"><h3>{r.booking_ref}</h3><Badge value={r.status} /></div>
              <div><strong>{r.car_name}</strong> <span className="muted">({r.plate_no})</span></div>
              <div className="muted small">{r.category_name} - pickup at {r.pickup_branch}</div>
              <div className="quote mt">
                <div><span>Total</span><strong>{money(r.total_amount)}</strong></div>
                <div><span>Paid</span><strong>{money(r.amount_paid)}</strong></div>
                <div className="total"><span>Balance</span><strong>{money(r.balance_due)}</strong></div>
              </div>
              <div className="btn-row left">
                {r.status === 'BOOKED' && r.start_date <= isoToday() && <button className="btn btn-primary btn-sm" onClick={() => pickupNow(r)}><KeyRound size={14} /> Hand over</button>}
                {Number(r.balance_due) > 0 && <button className="btn btn-sm" onClick={() => setPaying(r)}><CreditCard size={14} /> Take payment</button>}
                <InvoiceLink rentalId={r.rental_id} className="btn btn-sm" />
              </div>
            </section>
          ))}
        </div>
        {paying && <PaymentModal rental={paying} onClose={() => setPaying(null)} onDone={async (res) => {
          toast(`Payment ${res.receipt_no} recorded - open "Invoice" to print it`)
          await refresh(paying.rental_id)
        }} />}
      </>
    )
  }

  return (
    <>
      <PageHeader title="New booking" subtitle="One customer can rent one or more cars for the same dates. Availability, licence and age checks run inside Oracle (sp_create_booking)." />
      <section className="card">
        <div className="booking-top">
          <div>
            <h3>1. Customer</h3>
            <div className="input-icon"><Search size={16} />
              <input placeholder="Filter customers by name, phone, CNIC..." value={custQuery} onChange={(e) => setCustQuery(e.target.value)} />
            </div>
            {customers.loading ? <Loading /> : (
              <select className="customer-select" size={8} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                {filteredCustomers.map((c) => (
                  <option key={c.customer_id} value={c.customer_id}>{c.full_name} - {c.phone} - {c.city}</option>
                ))}
              </select>
            )}
            <div className="customer-foot">
              <button className="btn btn-ghost btn-sm" onClick={() => setAddingCustomer(true)}><UserPlus size={14} /> New customer</button>
              {customer && (
                <span className="small">
                  <strong>{customer.full_name}</strong> - licence {customer.license_no}, expires {date(customer.license_expiry)}
                  {customer.license_expiring === 'Y' && <span className="text-red"> (expires within 30 days)</span>}
                  {customer.outstanding_balance > 0 && <span className="text-red"> - outstanding {money(customer.outstanding_balance)}</span>}
                </span>
              )}
            </div>
          </div>

          <div>
            <h3>2. Dates & preferences</h3>
            <form className="form-grid three" onSubmit={search}>
              <label className="field"><span>Pickup date</span>
                <input type="date" min={isoToday()} value={form.start_date} onChange={(e) => set('start_date', e.target.value)} required /></label>
              <label className="field"><span>Return date</span>
                <input type="date" min={form.start_date} value={form.due_date} onChange={(e) => set('due_date', e.target.value)} required /></label>
              <label className="field"><span>Cars needed</span>
                <input type="number" min={1} max={MAX_CARS} value={carsNeeded} onChange={(e) => changeCarsNeeded(e.target.value)} /></label>
              <label className="field"><span>Branch</span>
                <select value={form.branch_id} onChange={(e) => set('branch_id', e.target.value)}>
                  <option value="">Any branch</option>
                  {(branches.data || []).map((b) => <option key={b.branch_id} value={b.branch_id}>{b.name}</option>)}
                </select></label>
              <label className="field"><span>Category</span>
                <select value={form.category_id} onChange={(e) => set('category_id', e.target.value)}>
                  <option value="">Any category</option>
                  {(categories.data || []).map((c) => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
                </select></label>
              <label className="field"><span>Discount %</span>
                <input type="number" min={0} max={50} value={form.discount_pct} onChange={(e) => set('discount_pct', e.target.value)} /></label>
              <label className="field full"><span>Notes</span>
                <input maxLength={500} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></label>
              <div className="full"><button className="btn btn-primary" disabled={searching}><Search size={16} /> {searching ? 'Checking...' : 'Find available cars'}</button></div>
            </form>
          </div>
        </div>
      </section>

      {!cars && !searching && <ErrorBox error={error} />}
      {(cars || searching) && (
        <section className="card">
          <div className="card-head">
            <h3>3. Choose {carsNeeded === 1 ? 'a car' : `${carsNeeded} cars`}</h3>
            {cars && <span className="muted small">{cars.length} car(s) free from {date(form.start_date)} to {date(form.due_date)} - click a car to select it</span>}
          </div>
          <ErrorBox error={error} />
          {searching && <Loading text="Checking availability in Oracle (fn_is_car_available)..." />}
          {cars && cars.length === 0 && <p className="muted">No car is free for these dates. Try other dates or another branch.</p>}
          {cars && cars.length > 0 && cars.length < carsNeeded && (
            <p className="text-red small">Only {cars.length} car(s) are free for these dates but {carsNeeded} are needed. Try other dates or "Any branch".</p>)}
          {cars && cars.length > 0 && (
            <div className="car-grid">
              {cars.map((c) => (
                <button key={c.car_id} type="button" className={`car-tile ${isSelected(c) ? 'selected' : ''}`} onClick={() => toggle(c)}>
                  {isSelected(c) && <CircleCheck className="tile-check" size={20} />}
                  <CarFront size={22} />
                  <strong>{c.make} {c.model}</strong>
                  <span className="muted small">{c.plate_no} - {c.model_year} - {c.color}</span>
                  <span className="small">{c.category_name} - {c.branch_name}</span>
                  <span className="small">{c.transmission.toLowerCase()} - {c.fuel_type.toLowerCase()} - {num(c.mileage)} km</span>
                  <span className="price">{money(c.daily_rate)}<small>/day</small></span>
                  <span className="small">{c.days} day(s): <strong>{money(c.estimated_total)}</strong></span>
                </button>
              ))}
            </div>
          )}
          {selected.length > 0 && (
            <div className="confirm-bar">
              <div className="confirm-info">
                <div><strong>{selected.length} of {carsNeeded} car(s) selected</strong> for {customer ? <strong>{customer.full_name}</strong> : <span className="text-red">select a customer above</span>}
                  {' '}- {date(form.start_date)} to {date(form.due_date)}</div>
                <div className="chips">
                  {selected.map((c) => (
                    <span key={c.car_id} className="chip">{c.make} {c.model} ({c.plate_no}) - {money(c.estimated_total)}
                      <button type="button" aria-label="Remove" onClick={() => toggle(c)}><X size={12} /></button></span>
                  ))}
                </div>
                <div className="muted small">Estimated total {money(estTotal)} - deposits {money(estDeposit)}</div>
              </div>
              <button className="btn btn-primary" disabled={!customer || busy || missing > 0} onClick={book}
                      title={missing > 0 ? `Select ${missing} more car(s)` : undefined}>
                <CalendarCheck size={16} /> {busy ? 'Booking...' : missing > 0 ? `Select ${missing} more car(s)`
                  : selected.length > 1 ? `Confirm ${selected.length} bookings` : 'Confirm booking'}
              </button>
            </div>
          )}
        </section>
      )}
      {addingCustomer && <FormModal wide title="Add customer" fields={bookingCustomerFields} onClose={() => setAddingCustomer(false)}
        onSubmit={async ({ cars_needed, ...v }) => {
          const c = await api('/api/customers', { method: 'POST', body: v })
          await customers.reload()
          setCustomerId(String(c.customer_id))
          setCustQuery('')
          changeCarsNeeded(cars_needed)
          toast(`Customer ${c.full_name || v.first_name} added - choose ${cars_needed || 1} car(s) below`)
          search() // show the free cars for the chosen dates right away
        }} />}
    </>
  )
}
