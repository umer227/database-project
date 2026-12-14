import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'
import { date, dayOnly, money } from '../lib/format'
import { Badge, Confirm, ErrorBox, FormModal, Loading, PageHeader, Table, useToast } from '../components/ui'

export default function Employees() {
  const toast = useToast()
  const list = useApi('/api/employees')
  const branches = useApi('/api/branches')
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const fields = [
    { name: 'first_name', label: 'First name', required: true },
    { name: 'last_name', label: 'Last name', required: true },
    { name: 'email', label: 'Email', type: 'email', required: true },
    { name: 'phone', label: 'Phone', required: true },
    { name: 'branch_id', label: 'Branch', type: 'select', numeric: true, required: true,
      options: (branches.data || []).map((b) => ({ value: b.branch_id, label: b.name })) },
    { name: 'job_role', label: 'Role', type: 'select', required: true,
      options: ['ADMIN', 'MANAGER', 'AGENT', 'MECHANIC'].map((r) => ({ value: r, label: r.toLowerCase() })) },
    { name: 'hire_date', label: 'Hire date', type: 'date' },
    { name: 'salary', label: 'Monthly salary (Rs)', type: 'number', required: true, min: 1 },
    { name: 'username', label: 'Login username', help: 'Optional - only staff who use this app' },
    { name: 'password', label: editing?.employee_id ? 'New password' : 'Password', type: 'password', minLength: 8,
      help: editing?.employee_id ? 'Leave empty to keep the current password' : 'Min. 8 characters, stored as a PBKDF2 hash' },
    { name: 'is_active', label: 'Active', type: 'select', required: true, options: [{ value: 'Y', label: 'yes' }, { value: 'N', label: 'no' }] },
  ]

  const save = async (v) => {
    if (editing.employee_id) await api(`/api/employees/${editing.employee_id}`, { method: 'PUT', body: v })
    else await api('/api/employees', { method: 'POST', body: v })
    toast('Employee saved'); list.reload()
  }

  return (
    <>
      <PageHeader title="Employees" subtitle="Managing staff needs the ADMIN or MANAGER role">
        <button className="btn btn-primary" onClick={() => setEditing({ is_active: 'Y', job_role: 'AGENT' })}><Plus size={16} /> Add employee</button>
      </PageHeader>
      <ErrorBox error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Loading /> : (
        <section className="card">
          <Table rowKey="employee_id" rows={list.data} columns={[
            { key: 'full_name', label: 'Name', render: (e) => <><strong>{e.full_name}</strong><div className="muted small">{e.email}</div></> },
            { key: 'branch_name', label: 'Branch' },
            { key: 'job_role', label: 'Role', render: (e) => <Badge value={e.job_role} /> },
            { key: 'phone', label: 'Phone' },
            { key: 'hire_date', label: 'Hired', render: (e) => date(e.hire_date) },
            { key: 'salary', label: 'Salary', align: 'right', render: (e) => money(e.salary) },
            { key: 'username', label: 'Login', render: (e) => e.username ? <code>{e.username}</code> : <span className="muted">-</span> },
            { key: 'bookings_taken', label: 'Bookings', align: 'right' },
            { key: 'is_active', label: 'Active', render: (e) => <Badge value={e.is_active} text={e.is_active === 'Y' ? 'active' : 'inactive'} /> },
            { key: 'a', label: '', align: 'right', render: (e) => (
              <div className="row-actions">
                <button className="icon-btn" title="Edit" onClick={() => setEditing({ ...e, hire_date: dayOnly(e.hire_date) })}><Pencil size={16} /></button>
                <button className="icon-btn danger" title="Delete" onClick={() => setDeleting(e)}><Trash2 size={16} /></button>
              </div>) },
          ]} />
        </section>
      )}
      {editing && <FormModal wide title={editing.employee_id ? `Edit ${editing.full_name}` : 'Add employee'} fields={fields}
                             initial={editing} onSubmit={save} onClose={() => setEditing(null)} />}
      {deleting && <Confirm title="Delete employee" message={`Delete ${deleting.full_name}? Staff who took bookings or payments cannot be deleted - set them inactive instead.`}
        onConfirm={async () => { await api(`/api/employees/${deleting.employee_id}`, { method: 'DELETE' }); toast('Employee deleted'); list.reload() }}
        onClose={() => setDeleting(null)} />}
    </>
  )
}
