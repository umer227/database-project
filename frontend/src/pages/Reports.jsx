import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useApi } from '../lib/hooks'
import { useChartColors } from '../lib/theme'
import { date, dateTime, money, num } from '../lib/format'
import { Badge, ErrorBox, Loading, PageHeader, Table, Tabs } from '../components/ui'

function Section({ title, subtitle, path, params, children }) {
  const res = useApi(path, params)
  return (
    <section className="card">
      <h3>{title}</h3>
      {subtitle && <p className="muted small">{subtitle}</p>}
      <ErrorBox error={res.error} onRetry={res.reload} />
      {res.loading && !res.data ? <Loading /> : res.data && children(res.data)}
    </section>
  )
}

export default function Reports() {
  const [tab, setTab] = useState('revenue')
  const c = useChartColors()
  return (
    <>
      <PageHeader title="Reports" subtitle="Every report is a query on an Oracle view (V_BRANCH_REVENUE, V_MONTHLY_REVENUE, V_CAR_UTILIZATION ...)" />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'revenue', label: 'Revenue' }, { value: 'fleet', label: 'Fleet utilisation' },
        { value: 'customers', label: 'Customers & balances' }, { value: 'audit', label: 'Audit log' }]} />

      {tab === 'revenue' && (
        <>
          <Section title="Monthly revenue (last 12 months)" subtitle="V_MONTHLY_REVENUE - gross payments, refunds and net" path="/api/reports/monthly-revenue" params={{ months: 12 }}>
            {(rows) => (
              <>
                <div className="chart">
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={rows}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="month_label" fontSize={12} />
                      <YAxis fontSize={12} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                      <Tooltip formatter={(v) => money(v)} />
                      <Legend />
                      <Line type="monotone" dataKey="gross_amount" name="Gross" stroke={c.primary} strokeWidth={2} />
                      <Line type="monotone" dataKey="net_amount" name="Net" stroke={c.green} strokeWidth={2} />
                      <Line type="monotone" dataKey="refunds" name="Refunds" stroke={c.red} strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <Table rows={rows} rowKey="month_label" columns={[
                  { key: 'month_label', label: 'Month' }, { key: 'payment_count', label: 'Payments', align: 'right' },
                  { key: 'gross_amount', label: 'Gross', align: 'right', render: (r) => money(r.gross_amount) },
                  { key: 'refunds', label: 'Refunds', align: 'right', render: (r) => money(r.refunds) },
                  { key: 'net_amount', label: 'Net', align: 'right', render: (r) => <strong>{money(r.net_amount)}</strong> },
                ]} />
              </>
            )}
          </Section>
          <Section title="Revenue per branch" subtitle="V_BRANCH_REVENUE - billed (completed rentals) vs collected" path="/api/reports/branch-revenue">
            {(rows) => (
              <>
                <div className="chart">
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={rows}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="branch_code" fontSize={12} />
                      <YAxis fontSize={12} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                      <Tooltip formatter={(v) => money(v)} />
                      <Legend />
                      <Bar dataKey="billed_amount" name="Billed" fill={c.primary} radius={[6, 6, 0, 0]} />
                      <Bar dataKey="collected_amount" name="Collected" fill={c.green} radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <Table rows={rows} rowKey="branch_id" columns={[
                  { key: 'branch_name', label: 'Branch' }, { key: 'city', label: 'City' },
                  { key: 'total_rentals', label: 'Rentals', align: 'right' },
                  { key: 'completed_rentals', label: 'Completed', align: 'right' },
                  { key: 'billed_amount', label: 'Billed', align: 'right', render: (r) => money(r.billed_amount) },
                  { key: 'collected_amount', label: 'Collected', align: 'right', render: (r) => money(r.collected_amount) },
                  { key: 'outstanding_amount', label: 'Outstanding', align: 'right', render: (r) => money(r.outstanding_amount) },
                ]} />
              </>
            )}
          </Section>
          <Section title="Category performance" path="/api/reports/category-performance">
            {(rows) => <Table rows={rows} rowKey="category" columns={[
              { key: 'category', label: 'Category' }, { key: 'daily_rate', label: 'Rate', align: 'right', render: (r) => money(r.daily_rate) },
              { key: 'cars', label: 'Cars', align: 'right' }, { key: 'rentals', label: 'Rentals', align: 'right' },
              { key: 'avg_days', label: 'Avg days', align: 'right' },
              { key: 'late_fees', label: 'Late fees', align: 'right', render: (r) => money(r.late_fees) },
              { key: 'revenue', label: 'Revenue', align: 'right', render: (r) => <strong>{money(r.revenue)}</strong> },
            ]} />}
          </Section>
        </>
      )}

      {tab === 'fleet' && (
        <Section title="Car utilisation & profitability" subtitle="V_CAR_UTILIZATION - revenue minus maintenance cost per car" path="/api/reports/car-utilization">
          {(rows) => <Table rows={rows} rowKey="car_id" columns={[
            { key: 'plate_no', label: 'Plate', render: (r) => <strong>{r.plate_no}</strong> },
            { key: 'car_name', label: 'Car' }, { key: 'category_name', label: 'Category' }, { key: 'branch_name', label: 'Branch' },
            { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
            { key: 'rental_count', label: 'Rentals', align: 'right' }, { key: 'days_rented', label: 'Days', align: 'right' },
            { key: 'revenue', label: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
            { key: 'maintenance_cost', label: 'Maintenance', align: 'right', render: (r) => money(r.maintenance_cost) },
            { key: 'net_contribution', label: 'Net', align: 'right', render: (r) => <strong className={r.net_contribution < 0 ? 'text-red' : ''}>{money(r.net_contribution)}</strong> },
          ]} />}
        </Section>
      )}

      {tab === 'customers' && (
        <>
          <Section title="Top customers" subtitle="V_CUSTOMER_SUMMARY" path="/api/reports/top-customers" params={{ limit: 10 }}>
            {(rows) => <Table rows={rows} rowKey="customer_id" columns={[
              { key: 'customer_name', label: 'Customer' }, { key: 'city', label: 'City' }, { key: 'phone', label: 'Phone' },
              { key: 'rental_count', label: 'Rentals', align: 'right' },
              { key: 'last_rental_date', label: 'Last rental', render: (r) => date(r.last_rental_date) },
              { key: 'total_spent', label: 'Total spent', align: 'right', render: (r) => <strong>{money(r.total_spent)}</strong> },
            ]} />}
          </Section>
          <Section title="Outstanding balances" subtitle="Returned rentals that are not fully paid" path="/api/reports/outstanding">
            {(rows) => <Table rows={rows} rowKey="rental_id" empty="Everything is paid." columns={[
              { key: 'booking_ref', label: 'Ref' }, { key: 'customer_name', label: 'Customer' }, { key: 'customer_phone', label: 'Phone' },
              { key: 'car_name', label: 'Car' }, { key: 'actual_return_date', label: 'Returned', render: (r) => date(r.actual_return_date) },
              { key: 'total_amount', label: 'Total', align: 'right', render: (r) => money(r.total_amount) },
              { key: 'amount_paid', label: 'Paid', align: 'right', render: (r) => money(r.amount_paid) },
              { key: 'balance_due', label: 'Balance', align: 'right', render: (r) => <strong className="text-red">{money(r.balance_due)}</strong> },
            ]} />}
          </Section>
          <Section title="Overdue rentals" subtitle="V_OVERDUE_RENTALS" path="/api/reports/overdue">
            {(rows) => <Table rows={rows} rowKey="rental_id" empty="No overdue rentals." columns={[
              { key: 'booking_ref', label: 'Ref' }, { key: 'customer_name', label: 'Customer' }, { key: 'customer_phone', label: 'Phone' },
              { key: 'plate_no', label: 'Plate' }, { key: 'due_date', label: 'Due', render: (r) => date(r.due_date) },
              { key: 'days_overdue', label: 'Days late', align: 'right' },
              { key: 'estimated_late_fee', label: 'Late fee so far', align: 'right', render: (r) => money(r.estimated_late_fee) },
            ]} />}
          </Section>
        </>
      )}

      {tab === 'audit' && (
        <Section title="Audit log (latest 100)" subtitle="Written by the triggers trg_rental_audit, trg_payment_audit, trg_car_audit, trg_customer_audit" path="/api/reports/audit-log" params={{ limit: 100 }}>
          {(rows) => <Table rows={rows} rowKey="audit_id" columns={[
            { key: 'audit_id', label: '#', align: 'right', render: (r) => num(r.audit_id) },
            { key: 'changed_at', label: 'When', render: (r) => dateTime(r.changed_at) },
            { key: 'table_name', label: 'Table' }, { key: 'record_id', label: 'Id', align: 'right' },
            { key: 'action', label: 'Action', render: (r) => <Badge value={r.action === 'DELETE' ? 'OVERDUE' : r.action === 'INSERT' ? 'AVAILABLE' : 'RENTED'} text={r.action.toLowerCase()} /> },
            { key: 'changed_by', label: 'By' }, { key: 'details', label: 'Details' },
          ]} />}
        </Section>
      )}
    </>
  )
}
