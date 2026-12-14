import { useState } from 'react'
import { Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { useApi, useDebounced } from '../lib/hooks'
import { date, money, num } from '../lib/format'
import {
  Badge, Confirm, Detail, ErrorBox, FormModal, Loading, Modal, PageHeader, Table, useToast,
} from '../components/ui'

const opts = (arr) => arr.map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase() }))

export default function Cars() {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [branch, setBranch] = useState('')
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState('make')
  const dq = useDebounced(q)
  const cars = useApi('/api/cars', { q: dq, status, branch_id: branch, category_id: category, sort }, [dq, status, branch, category, sort])
  const branches = useApi('/api/branches')
  const categories = useApi('/api/categories')
  const [editing, setEditing] = useState(null) // {} for new, car for edit
  const [deleting, setDeleting] = useState(null)
  const [viewing, setViewing] = useState(null)

  const fields = [
    { name: 'plate_no', label: 'Plate number', required: true, maxLength: 15, placeholder: 'LEA-1234' },
    { name: 'vin', label: 'VIN / chassis no.', required: true, minLength: 17, maxLength: 17, help: '17 characters' },
    { name: 'make', label: 'Make', required: true, placeholder: 'Toyota' },
    { name: 'model', label: 'Model', required: true, placeholder: 'Corolla Altis' },
    { name: 'model_year', label: 'Model year', type: 'number', required: true, min: 1990, max: 2100 },
    { name: 'color', label: 'Color', required: true },
    { name: 'category_id', label: 'Category', type: 'select', numeric: true, required: true,
      options: (categories.data || []).map((c) => ({ value: c.category_id, label: `${c.name} (${money(c.daily_rate)}/day)` })) },
    { name: 'branch_id', label: 'Branch', type: 'select', numeric: true, required: true,
      options: (branches.data || []).map((b) => ({ value: b.branch_id, label: b.name })) },
    { name: 'fuel_type', label: 'Fuel', type: 'select', required: true, options: opts(['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC']) },
    { name: 'transmission', label: 'Transmission', type: 'select', required: true, options: opts(['MANUAL', 'AUTOMATIC']) },
    { name: 'mileage', label: 'Mileage (km)', type: 'number', min: 0, required: true },
    { name: 'daily_rate', label: 'Daily rate override (Rs)', type: 'number', min: 1, help: 'Leave empty to use the category rate' },
    { name: 'status', label: 'Status', type: 'select', required: true, options: opts(['AVAILABLE', 'RETIRED']),
      help: 'Rented / maintenance status is set automatically by database triggers' },
  ]

  const save = async (values) => {
    if (editing.car_id) {
      await api(`/api/cars/${editing.car_id}`, { method: 'PUT', body: values })
      toast('Car updated')
    } else {
      await api('/api/cars', { method: 'POST', body: values })
      toast('Car added')
    }
    cars.reload()
  }

  const openView = async (car) => {
    try {
      setViewing(await api(`/api/cars/${car.car_id}`))
    } catch (e) { toast(e.message, 'error') }
  }

  return (
    <>
      <PageHeader title="Cars" subtitle={cars.data ? `${cars.data.length} cars` : ''}>
        <button className="btn btn-primary" onClick={() => setEditing({ fuel_type: 'PETROL', transmission: 'AUTOMATIC', status: 'AVAILABLE', mileage: 0, model_year: new Date().getFullYear() })}>
          <Plus size={16} /> Add car
        </button>
      </PageHeader>

      <div className="filters card">
        <div className="input-icon grow"><Search size={16} />
          <input placeholder="Search plate, make, model, color..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {['AVAILABLE', 'RENTED', 'MAINTENANCE', 'RETIRED'].map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}
        </select>
        <select value={branch} onChange={(e) => setBranch(e.target.value)}>
          <option value="">All branches</option>
          {(branches.data || []).map((b) => <option key={b.branch_id} value={b.branch_id}>{b.name}</option>)}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {(categories.data || []).map((c) => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
          <option value="make">Sort: make</option>
          <option value="plate">Sort: plate</option>
          <option value="year">Sort: newest</option>
          <option value="rate">Sort: price</option>
          <option value="mileage">Sort: mileage</option>
          <option value="status">Sort: status</option>
        </select>
      </div>

      <ErrorBox error={cars.error} onRetry={cars.reload} />
      {cars.loading && !cars.data ? <Loading /> : (
        <section className="card">
          <Table rowKey="car_id" rows={cars.data} columns={[
            { key: 'plate_no', label: 'Plate', render: (r) => <strong>{r.plate_no}</strong> },
            { key: 'make', label: 'Car', render: (r) => <>{r.make} {r.model}<div className="muted small">{r.model_year} - {r.color}</div></> },
            { key: 'category_name', label: 'Category' },
            { key: 'branch_name', label: 'Branch' },
            { key: 'daily_rate', label: 'Rate / day', align: 'right', render: (r) => money(r.daily_rate) },
            { key: 'mileage', label: 'Mileage', align: 'right', render: (r) => `${num(r.mileage)} km` },
            { key: 'fuel_type', label: 'Fuel / gear', render: (r) => <span className="small">{r.fuel_type.toLowerCase()} / {r.transmission.toLowerCase()}</span> },
            { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
            { key: 'actions', label: '', align: 'right', render: (r) => (
              <div className="row-actions">
                <button className="icon-btn" title="Details" onClick={() => openView(r)}><Eye size={16} /></button>
                <button className="icon-btn" title="Edit" onClick={() => setEditing({ ...r, daily_rate: r.rate_override })}><Pencil size={16} /></button>
                <button className="icon-btn danger" title="Delete" onClick={() => setDeleting(r)}><Trash2 size={16} /></button>
              </div>
            ) },
          ]} />
        </section>
      )}

      {editing && (
        <FormModal wide title={editing.car_id ? `Edit ${editing.plate_no}` : 'Add a car'} fields={fields}
                   initial={editing} onSubmit={save} onClose={() => setEditing(null)} />
      )}
      {deleting && (
        <Confirm title="Delete car" message={`Delete ${deleting.plate_no} (${deleting.make} ${deleting.model})? Cars with rental or maintenance history cannot be deleted - retire them instead.`}
                 onConfirm={async () => { await api(`/api/cars/${deleting.car_id}`, { method: 'DELETE' }); toast('Car deleted'); cars.reload() }}
                 onClose={() => setDeleting(null)} />
      )}
      {viewing && (
        <Modal wide title={`${viewing.make} ${viewing.model} - ${viewing.plate_no}`} onClose={() => setViewing(null)}>
          <Detail items={[
            ['Status', <Badge value={viewing.status} />], ['Category', viewing.category_name], ['Branch', viewing.branch_name],
            ['Daily rate', money(viewing.daily_rate)], ['Mileage', `${num(viewing.mileage)} km`], ['VIN', viewing.vin],
            ['Rentals', viewing.stats?.rental_count], ['Days rented', viewing.stats?.days_rented],
            ['Revenue', money(viewing.stats?.revenue)], ['Maintenance cost', money(viewing.stats?.maintenance_cost)],
          ]} />
          <h3 className="mt">Recent rentals</h3>
          <Table rowKey="rental_id" rows={viewing.rentals} columns={[
            { key: 'booking_ref', label: 'Ref' }, { key: 'customer_name', label: 'Customer' },
            { key: 'start_date', label: 'From', render: (r) => date(r.start_date) },
            { key: 'due_date', label: 'Due', render: (r) => date(r.due_date) },
            { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
            { key: 'total_amount', label: 'Total', align: 'right', render: (r) => money(r.total_amount) },
          ]} />
          <h3 className="mt">Maintenance</h3>
          <Table rowKey="maintenance_id" rows={viewing.maintenance} columns={[
            { key: 'maint_type', label: 'Type', render: (r) => <Badge value={r.status} text={r.maint_type.toLowerCase()} /> },
            { key: 'description', label: 'Description' },
            { key: 'start_date', label: 'Start', render: (r) => date(r.start_date) },
            { key: 'cost', label: 'Cost', align: 'right', render: (r) => money(r.cost) },
          ]} />
        </Modal>
      )}
    </>
  )
}
