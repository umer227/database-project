import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'
import { date, dayOnly, money } from '../lib/format'
import { Confirm, ErrorBox, FormModal, Loading, PageHeader, Table, useToast } from '../components/ui'

const branchFields = [
  { name: 'branch_code', label: 'Code', required: true, maxLength: 10, placeholder: 'MUL' },
  { name: 'name', label: 'Name', required: true, maxLength: 100 },
  { name: 'city', label: 'City', required: true, maxLength: 60 },
  { name: 'phone', label: 'Phone', required: true },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'opened_on', label: 'Opened on', type: 'date' },
  { name: 'address', label: 'Address', required: true, full: true, maxLength: 200 },
]
const categoryFields = [
  { name: 'name', label: 'Name', required: true, maxLength: 50 },
  { name: 'seats', label: 'Seats', type: 'number', required: true, min: 2, max: 20 },
  { name: 'daily_rate', label: 'Daily rate (Rs)', type: 'number', required: true, min: 1 },
  { name: 'late_fee_per_day', label: 'Late fee per day (Rs)', type: 'number', required: true, min: 0 },
  { name: 'deposit_amount', label: 'Deposit (Rs)', type: 'number', required: true, min: 0 },
  { name: 'description', label: 'Description', full: true, maxLength: 300 },
]

export default function Branches() {
  const toast = useToast()
  const branches = useApi('/api/branches')
  const categories = useApi('/api/categories')
  const [editBranch, setEditBranch] = useState(null)
  const [editCat, setEditCat] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const saveBranch = async (v) => {
    if (editBranch.branch_id) await api(`/api/branches/${editBranch.branch_id}`, { method: 'PUT', body: v })
    else await api('/api/branches', { method: 'POST', body: v })
    toast('Branch saved'); branches.reload()
  }
  const saveCat = async (v) => {
    if (editCat.category_id) await api(`/api/categories/${editCat.category_id}`, { method: 'PUT', body: v })
    else await api('/api/categories', { method: 'POST', body: v })
    toast('Category saved'); categories.reload()
  }

  return (
    <>
      <PageHeader title="Branches & fleet categories">
        <button className="btn" onClick={() => setEditCat({ seats: 5 })}><Plus size={16} /> Category</button>
        <button className="btn btn-primary" onClick={() => setEditBranch({})}><Plus size={16} /> Branch</button>
      </PageHeader>
      <ErrorBox error={branches.error || categories.error} />
      <section className="card">
        <h3>Branches</h3>
        {branches.loading && !branches.data ? <Loading /> : <Table rowKey="branch_id" rows={branches.data} columns={[
          { key: 'branch_code', label: 'Code', render: (b) => <strong>{b.branch_code}</strong> },
          { key: 'name', label: 'Name', render: (b) => <>{b.name}<div className="muted small">{b.address}</div></> },
          { key: 'city', label: 'City' }, { key: 'phone', label: 'Phone' },
          { key: 'opened_on', label: 'Opened', render: (b) => date(b.opened_on) },
          { key: 'total_cars', label: 'Cars', align: 'right' }, { key: 'available_cars', label: 'Available', align: 'right' },
          { key: 'employees', label: 'Staff', align: 'right' }, { key: 'total_rentals', label: 'Rentals', align: 'right' },
          { key: 'a', label: '', align: 'right', render: (b) => (
            <div className="row-actions">
              <button className="icon-btn" title="Edit" onClick={() => setEditBranch({ ...b, opened_on: dayOnly(b.opened_on) })}><Pencil size={16} /></button>
              <button className="icon-btn danger" title="Delete" onClick={() => setDeleting({ kind: 'branch', row: b })}><Trash2 size={16} /></button>
            </div>) },
        ]} />}
      </section>
      <section className="card">
        <h3>Car categories & pricing</h3>
        {categories.loading && !categories.data ? <Loading /> : <Table rowKey="category_id" rows={categories.data} columns={[
          { key: 'name', label: 'Category', render: (c) => <><strong>{c.name}</strong><div className="muted small">{c.description}</div></> },
          { key: 'seats', label: 'Seats', align: 'right' },
          { key: 'daily_rate', label: 'Daily rate', align: 'right', render: (c) => money(c.daily_rate) },
          { key: 'late_fee_per_day', label: 'Late fee / day', align: 'right', render: (c) => money(c.late_fee_per_day) },
          { key: 'deposit_amount', label: 'Deposit', align: 'right', render: (c) => money(c.deposit_amount) },
          { key: 'car_count', label: 'Cars', align: 'right' },
          { key: 'a', label: '', align: 'right', render: (c) => (
            <div className="row-actions">
              <button className="icon-btn" title="Edit" onClick={() => setEditCat(c)}><Pencil size={16} /></button>
              <button className="icon-btn danger" title="Delete" onClick={() => setDeleting({ kind: 'category', row: c })}><Trash2 size={16} /></button>
            </div>) },
        ]} />}
      </section>
      {editBranch && <FormModal wide title={editBranch.branch_id ? `Edit ${editBranch.name}` : 'New branch'} fields={branchFields}
                                initial={editBranch} onSubmit={saveBranch} onClose={() => setEditBranch(null)} />}
      {editCat && <FormModal wide title={editCat.category_id ? `Edit ${editCat.name}` : 'New category'} fields={categoryFields}
                             initial={editCat} onSubmit={saveCat} onClose={() => setEditCat(null)} />}
      {deleting && <Confirm title={`Delete ${deleting.kind}`} message={`Delete ${deleting.row.name}? This fails if it is still referenced (cars, staff, rentals).`}
        onConfirm={async () => {
          const path = deleting.kind === 'branch' ? `/api/branches/${deleting.row.branch_id}` : `/api/categories/${deleting.row.category_id}`
          await api(path, { method: 'DELETE' })
          toast(`${deleting.row.name} deleted`)
          deleting.kind === 'branch' ? branches.reload() : categories.reload()
        }} onClose={() => setDeleting(null)} />}
    </>
  )
}
