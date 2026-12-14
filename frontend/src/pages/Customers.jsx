import { useState } from 'react'
import { Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { useApi, useDebounced } from '../lib/hooks'
import { date, dayOnly, money } from '../lib/format'
import { Badge, Confirm, Detail, ErrorBox, FormModal, Loading, Modal, PageHeader, Table, useToast } from '../components/ui'

const CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta']

export const customerFields = [
  { name: 'first_name', label: 'First name', required: true, maxLength: 50 },
  { name: 'last_name', label: 'Last name', required: true, maxLength: 50 },
  { name: 'email', label: 'Email', type: 'email', required: true, maxLength: 120 },
  { name: 'phone', label: 'Phone', required: true, placeholder: '0300-1234567' },
  { name: 'cnic', label: 'CNIC', required: true, placeholder: '35202-1234567-1', pattern: '[0-9]{5}-[0-9]{7}-[0-9]', help: 'Format 12345-1234567-1' },
  { name: 'license_no', label: 'Driving licence no.', required: true, maxLength: 20 },
  { name: 'license_expiry', label: 'Licence expiry', type: 'date', required: true },
  { name: 'date_of_birth', label: 'Date of birth', type: 'date', required: true, help: 'Must be 18 or older' },
  { name: 'city', label: 'City', type: 'select', required: true, options: CITIES.map((c) => ({ value: c, label: c })) },
  { name: 'address', label: 'Address', maxLength: 200 },
]

export default function Customers() {
  const toast = useToast()
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const list = useApi('/api/customers', { q: dq }, [dq])
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [viewing, setViewing] = useState(null)

  const save = async (values) => {
    if (editing.customer_id) {
      await api(`/api/customers/${editing.customer_id}`, { method: 'PUT', body: values })
      toast('Customer updated')
    } else {
      await api('/api/customers', { method: 'POST', body: values })
      toast('Customer added')
    }
    list.reload()
  }

  const open = async (c) => {
    try { setViewing(await api(`/api/customers/${c.customer_id}`)) } catch (e) { toast(e.message, 'error') }
  }

  return (
    <>
      <PageHeader title="Customers" subtitle={list.data ? `${list.data.length} customers` : ''}>
        <button className="btn btn-primary" onClick={() => setEditing({})}><Plus size={16} /> Add customer</button>
      </PageHeader>
      <div className="filters card">
        <div className="input-icon grow"><Search size={16} />
          <input placeholder="Search name, email, phone, CNIC, licence..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <ErrorBox error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Loading /> : (
        <section className="card">
          <Table rowKey="customer_id" rows={list.data} columns={[
            { key: 'full_name', label: 'Name', render: (r) => <><strong>{r.full_name}</strong><div className="muted small">{r.email}</div></> },
            { key: 'phone', label: 'Phone' },
            { key: 'cnic', label: 'CNIC' },
            { key: 'city', label: 'City' },
            { key: 'license_expiry', label: 'Licence expiry', render: (r) => (
              <span className={r.license_expiring === 'Y' ? 'text-red' : ''}>{date(r.license_expiry)}</span>) },
            { key: 'rental_count', label: 'Rentals', align: 'right' },
            { key: 'total_spent', label: 'Spent', align: 'right', render: (r) => money(r.total_spent) },
            { key: 'outstanding_balance', label: 'Balance', align: 'right', render: (r) => (
              <span className={r.outstanding_balance > 0 ? 'text-red' : ''}>{money(r.outstanding_balance)}</span>) },
            { key: 'a', label: '', align: 'right', render: (r) => (
              <div className="row-actions">
                <button className="icon-btn" title="History" onClick={() => open(r)}><Eye size={16} /></button>
                <button className="icon-btn" title="Edit" onClick={() => setEditing({ ...r, license_expiry: dayOnly(r.license_expiry), date_of_birth: dayOnly(r.date_of_birth) })}><Pencil size={16} /></button>
                <button className="icon-btn danger" title="Delete" onClick={() => setDeleting(r)}><Trash2 size={16} /></button>
              </div>) },
          ]} />
        </section>
      )}
      {editing && <FormModal wide title={editing.customer_id ? `Edit ${editing.full_name}` : 'Add customer'}
                             fields={customerFields} initial={editing} onSubmit={save} onClose={() => setEditing(null)} />}
      {deleting && <Confirm title="Delete customer" message={`Delete ${deleting.full_name}? Customers with rental history cannot be deleted.`}
                            onConfirm={async () => { await api(`/api/customers/${deleting.customer_id}`, { method: 'DELETE' }); toast('Customer deleted'); list.reload() }}
                            onClose={() => setDeleting(null)} />}
      {viewing && (
        <Modal wide title={viewing.full_name} onClose={() => setViewing(null)}>
          <Detail items={[
            ['Email', viewing.email], ['Phone', viewing.phone], ['CNIC', viewing.cnic], ['City', viewing.city],
            ['Licence', viewing.license_no], ['Licence expiry', date(viewing.license_expiry)],
            ['Date of birth', date(viewing.date_of_birth)], ['Address', viewing.address],
            ['Total spent', money(viewing.total_spent)], ['Outstanding', money(viewing.outstanding_balance)],
          ]} />
          <h3 className="mt">Rental history</h3>
          <Table rowKey="rental_id" rows={viewing.rentals} empty="No rentals yet." columns={[
            { key: 'booking_ref', label: 'Ref' },
            { key: 'car_name', label: 'Car', render: (r) => <>{r.car_name} <span className="muted small">{r.plate_no}</span></> },
            { key: 'start_date', label: 'From', render: (r) => date(r.start_date) },
            { key: 'due_date', label: 'Due', render: (r) => date(r.due_date) },
            { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
            { key: 'total_amount', label: 'Total', align: 'right', render: (r) => money(r.total_amount) },
            { key: 'balance_due', label: 'Balance', align: 'right', render: (r) => money(r.balance_due) },
          ]} />
        </Modal>
      )}
    </>
  )
}
