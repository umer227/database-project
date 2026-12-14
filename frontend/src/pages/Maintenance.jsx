import { useState } from 'react'
import { CheckCircle2, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'
import { date, dayOnly, isoToday, money } from '../lib/format'
import { Badge, Confirm, ErrorBox, FormModal, Loading, PageHeader, Table, Tabs, useToast } from '../components/ui'

const TYPES = ['SERVICE', 'REPAIR', 'INSPECTION', 'TYRES', 'BODYWORK', 'CLEANING']

export default function Maintenance() {
  const toast = useToast()
  const [status, setStatus] = useState('')
  const list = useApi('/api/maintenance', { status }, [status])
  const cars = useApi('/api/cars')
  const mechanics = useApi('/api/employees', { role: 'MECHANIC' })
  const [editing, setEditing] = useState(null)
  const [completing, setCompleting] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const fields = (isNew) => [
    isNew
      ? { name: 'car_id', label: 'Car', type: 'select', numeric: true, required: true, full: true,
          options: (cars.data || []).filter((c) => c.status !== 'RETIRED').map((c) => ({
            value: c.car_id, label: `${c.plate_no} - ${c.make} ${c.model} (${c.status.toLowerCase()}, ${c.branch_name})` })) }
      : null,
    { name: 'maint_type', label: 'Type', type: 'select', required: true, options: TYPES.map((t) => ({ value: t, label: t.toLowerCase() })) },
    { name: 'mechanic_id', label: 'Mechanic', type: 'select', numeric: true,
      options: (mechanics.data || []).map((m) => ({ value: m.employee_id, label: `${m.full_name} (${m.branch_name})` })) },
    { name: 'description', label: 'Description', type: 'textarea', required: true, full: true, maxLength: 400 },
    { name: 'start_date', label: 'Start date', type: 'date', required: true },
    { name: 'end_date', label: 'Planned end date', type: 'date' },
    { name: 'cost', label: 'Estimated cost (Rs)', type: 'number', min: 0 },
    { name: 'status', label: 'Status', type: 'select', required: true,
      options: [{ value: 'SCHEDULED', label: 'scheduled' }, { value: 'IN_PROGRESS', label: 'in progress (car goes to workshop now)' }] },
  ].filter(Boolean)

  const save = async (v) => {
    const body = { ...v, cost: v.cost ?? 0 }
    if (editing.maintenance_id) {
      await api(`/api/maintenance/${editing.maintenance_id}`, { method: 'PUT', body: { ...body, car_id: editing.car_id } })
      toast('Maintenance job updated')
    } else {
      await api('/api/maintenance', { method: 'POST', body })
      toast(v.status === 'IN_PROGRESS' ? 'Job started - car status set to MAINTENANCE by trigger' : 'Job scheduled')
    }
    list.reload(); cars.reload()
  }

  const start = async (m) => {
    try {
      await api(`/api/maintenance/${m.maintenance_id}`, { method: 'PUT', body: {
        car_id: m.car_id, mechanic_id: m.mechanic_id, maint_type: m.maint_type, description: m.description,
        start_date: dayOnly(m.start_date) > isoToday() ? isoToday() : dayOnly(m.start_date), end_date: m.end_date ? dayOnly(m.end_date) : null,
        odometer: m.odometer, cost: m.cost, status: 'IN_PROGRESS' } })
      toast(`${m.plate_no} is now in the workshop`)
      list.reload()
    } catch (e) { toast(e.message, 'error') }
  }

  return (
    <>
      <PageHeader title="Maintenance" subtitle="Car status follows workshop jobs automatically (trigger trg_maintenance_car_status)">
        <button className="btn btn-primary" onClick={() => setEditing({ start_date: isoToday(), status: 'SCHEDULED', maint_type: 'SERVICE', cost: 0 })}>
          <Plus size={16} /> New job
        </button>
      </PageHeader>
      <Tabs value={status} onChange={setStatus} tabs={[
        { value: '', label: 'All' }, { value: 'IN_PROGRESS', label: 'In progress' },
        { value: 'SCHEDULED', label: 'Scheduled' }, { value: 'COMPLETED', label: 'Completed' }]} />
      <ErrorBox error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Loading /> : (
        <section className="card">
          <Table rowKey="maintenance_id" rows={list.data} columns={[
            { key: 'plate_no', label: 'Car', render: (m) => <><strong>{m.plate_no}</strong><div className="muted small">{m.car_name} - {m.branch_name}</div></> },
            { key: 'maint_type', label: 'Type', render: (m) => m.maint_type.toLowerCase() },
            { key: 'description', label: 'Description' },
            { key: 'mechanic_name', label: 'Mechanic' },
            { key: 'start_date', label: 'Dates', render: (m) => <>{date(m.start_date)}<div className="muted small">{m.end_date ? `to ${date(m.end_date)}` : 'open'}</div></> },
            { key: 'cost', label: 'Cost', align: 'right', render: (m) => money(m.cost) },
            { key: 'status', label: 'Status', render: (m) => <Badge value={m.status} /> },
            { key: 'a', label: '', align: 'right', render: (m) => (
              <div className="row-actions">
                {m.status === 'SCHEDULED' && <button className="btn btn-sm" title="Start job" onClick={() => start(m)}><Play size={14} /> Start</button>}
                {m.status !== 'COMPLETED' && <button className="btn btn-sm btn-primary" onClick={() => setCompleting(m)}><CheckCircle2 size={14} /> Complete</button>}
                {m.status !== 'COMPLETED' && <button className="icon-btn" title="Edit" onClick={() => setEditing({ ...m, start_date: dayOnly(m.start_date), end_date: dayOnly(m.end_date) })}><Pencil size={16} /></button>}
                {m.status === 'SCHEDULED' && <button className="icon-btn danger" title="Delete" onClick={() => setDeleting(m)}><Trash2 size={16} /></button>}
              </div>) },
          ]} />
        </section>
      )}
      {editing && <FormModal wide title={editing.maintenance_id ? `Edit job #${editing.maintenance_id}` : 'New maintenance job'}
                             fields={fields(!editing.maintenance_id)} initial={editing} onSubmit={save} onClose={() => setEditing(null)} />}
      {completing && <FormModal title={`Complete job - ${completing.plate_no}`} submitText="Mark completed"
        fields={[
          { name: 'end_date', label: 'Finished on', type: 'date', required: true },
          { name: 'cost', label: 'Final cost (Rs)', type: 'number', min: 0, required: true },
        ]}
        initial={{ end_date: isoToday(), cost: completing.cost }}
        onSubmit={async (v) => {
          await api(`/api/maintenance/${completing.maintenance_id}/complete`, { method: 'POST', body: v })
          toast(`Job completed - ${completing.plate_no} is available again`)
          list.reload()
        }}
        onClose={() => setCompleting(null)} />}
      {deleting && <Confirm title="Delete job" message={`Delete the scheduled ${deleting.maint_type.toLowerCase()} for ${deleting.plate_no}?`}
        onConfirm={async () => { await api(`/api/maintenance/${deleting.maintenance_id}`, { method: 'DELETE' }); toast('Job deleted'); list.reload() }}
        onClose={() => setDeleting(null)} />}
    </>
  )
}
