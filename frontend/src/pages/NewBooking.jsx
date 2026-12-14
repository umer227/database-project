import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarCheck, CarFront, CheckCircle2, CreditCard, KeyRound, Search, UserPlus } from 'lucide-react'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'
import { date, isoToday, money, num } from '../lib/format'
import { ErrorBox, FormModal, Loading, PageHeader, useToast } from '../components/ui'
import { PaymentModal } from '../components/RentalModals'
import { customerFields } from './Customers'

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
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [addingCustomer, setAddingCustomer] = useState(false)
  const [paying, setPaying] = useState(false)
  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setCars(null); setSelected(null) }

  const filteredCustomers = useMemo(() => {
    const q = custQuery.trim().toLowerCase()
    const all = customers.data || []
    return q ? all.filter((c) => `${c.full_name} ${c.phone} ${c.cnic} ${c.email}`.toLowerCase().includes(q)) : all
  }, [customers.data, custQuery])
  const customer = (customers.data || []).find((c) => String(c.customer_id) === String(customerId))

  const search = async (e) => {
    e?.preventDefault()
    setError(null); setSearching(true); setSelected(null)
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
      const res = await api('/api/rentals', { method: 'POST', body: {
        customer_id: Number(customerId), car_id: selected.car_id, start_date: form.start_date,
        due_date: form.due_date, discount_pct: Number(form.discount_pct) || 0, notes: form.notes || null } })
      setResult(res)
      toast(`Booking ${res.booking_ref} created`)
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  const pickupNow = async () => {
    try {
      const r = await api(`/api/rentals/${result.rental_id}/pickup`, { method: 'POST' })
      setResult({ ...result, rental: r })
      toast('Car handed over to the customer')
    } catch (e) { toast(e.message, 'error') }
  }

  if (result) {
    const r = result.rental
    return (
      <>
        <PageHeader title="Booking confirmed" />
        <section className="card success-card">
          <CheckCircle2 size={40} />
          <h2>{result.booking_ref}</h2>
          <p>{r.customer_name} - {r.car_name} ({r.plate_no})</p>
          <p>{date(r.start_date)} to {date(r.due_date)} - {r.planned_days} day(s) - <strong>{money(r.total_amount)}</strong></p>
          <p>Status: <strong>{r.status}</strong> - paid {money(r.amount_paid)}, balance {money(r.balance_due)}</p>
          <div className="btn-row">
            {r.status === 'BOOKED' && r.start_date <= isoToday() && <button className="btn btn-primary" onClick={pickupNow}><KeyRound size={16} /> Hand over car now</button>}
            {Number(r.balance_due) > 0 && <button className="btn" onClick={() => setPaying(true)}><CreditCard size={16} /> Take payment</button>}
            <Link className="btn" to="/bookings">All bookings</Link>
            <button className="btn btn-ghost" onClick={() => { setResult(null); setCars(null); setSelected(null) }}>New booking</button>
          </div>
        </section>
        {paying && <PaymentModal rental={r} onClose={() => setPaying(false)} onDone={async (res) => {
          toast(`Payment ${res.receipt_no} recorded`)
          setResult({ ...result, rental: await api(`/api/rentals/${result.rental_id}`) })
        }} />}
      </>
    )
  }

  return (
    <>
      <PageHeader title="New booking" subtitle="Availability, licence and age checks run inside Oracle (sp_create_booking)" />
      <div className="grid-booking">
        <section className="card">
          <h3>1. Customer</h3>
          <div className="input-icon"><Search size={16} />
            <input placeholder="Filter customers by name, phone, CNIC..." value={custQuery} onChange={(e) => setCustQuery(e.target.value)} />
          </div>
          {customers.loading ? <Loading /> : (
            <select className="customer-select" size={7} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              {filteredCustomers.map((c) => (
                <option key={c.customer_id} value={c.customer_id}>{c.full_name} - {c.phone} - {c.city}</option>
              ))}
            </select>
          )}
          <button className="btn btn-ghost btn-sm" onClick={() => setAddingCustomer(true)}><UserPlus size={14} /> New customer</button>
          {customer && (
            <div className="info-box">
              <strong>{customer.full_name}</strong> - licence {customer.license_no}, expires {date(customer.license_expiry)}
              {customer.license_expiring === 'Y' && <div className="text-red">Licence expires within 30 days</div>}
              {customer.outstanding_balance > 0 && <div className="text-red">Outstanding balance {money(customer.outstanding_balance)}</div>}
            </div>
          )}

          <h3 className="mt">2. Dates & preferences</h3>
          <form className="form-grid" onSubmit={search}>
            <label className="field"><span>Pickup date</span>
              <input type="date" min={isoToday()} value={form.start_date} onChange={(e) => set('start_date', e.target.value)} required /></label>
            <label className="field"><span>Return date</span>
              <input type="date" min={form.start_date} value={form.due_date} onChange={(e) => set('due_date', e.target.value)} required /></label>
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
            <label className="field"><span>Notes</span>
              <input maxLength={500} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></label>
            <div className="full"><button className="btn btn-primary" disabled={searching}><Search size={16} /> {searching ? 'Checking...' : 'Find available cars'}</button></div>
          </form>
        </section>

        <section className="card">
          <h3>3. Choose a car</h3>
          <ErrorBox error={error} />
          {!cars && !searching && <p className="muted">Pick dates and press "Find available cars". Only cars free for the whole period (no overlapping booking, rental or maintenance) are listed, using the PL/SQL function fn_is_car_available.</p>}
          {searching && <Loading text="Checking availability in Oracle..." />}
          {cars && cars.length === 0 && <p className="muted">No car is free for these dates. Try other dates or another branch.</p>}
          {cars && cars.length > 0 && (
            <div className="car-grid">
              {cars.map((c) => (
                <button key={c.car_id} type="button" className={`car-tile ${selected?.car_id === c.car_id ? 'selected' : ''}`} onClick={() => setSelected(c)}>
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
          {selected && (
            <div className="confirm-bar">
              <div>
                <strong>{selected.make} {selected.model}</strong> for {customer ? customer.full_name : <span className="text-red">select a customer</span>}
                <div className="muted small">{date(form.start_date)} - {date(form.due_date)} - estimated {money(selected.estimated_total)} - deposit {money(selected.deposit_amount)}</div>
              </div>
              <button className="btn btn-primary" disabled={!customer || busy} onClick={book}>
                <CalendarCheck size={16} /> {busy ? 'Booking...' : 'Confirm booking'}
              </button>
            </div>
          )}
        </section>
      </div>
      {addingCustomer && <FormModal wide title="Add customer" fields={customerFields} onClose={() => setAddingCustomer(false)}
        onSubmit={async (v) => {
          const c = await api('/api/customers', { method: 'POST', body: v })
          await customers.reload()
          setCustomerId(String(c.customer_id))
          toast('Customer added')
        }} />}
    </>
  )
}
