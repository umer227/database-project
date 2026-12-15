import { Link } from 'react-router-dom'
import {
  AlertTriangle, CalendarClock, Car, CheckCircle2, KeyRound, Users, Wallet, Wrench,
} from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { useApi } from '../lib/hooks'
import { useChartColors } from '../lib/theme'
import { date, money, num } from '../lib/format'
import { Badge, ErrorBox, Loading, PageHeader, StatCard, Table } from '../components/ui'

export default function Dashboard() {
  const { data, loading, error, reload } = useApi('/api/dashboard')
  const c = useChartColors()
  const STATUS_COLORS = { Available: c.green, Rented: c.blue, Maintenance: c.amber }
  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} onRetry={reload} />
  const s = data.stats
  const fleet = [
    { name: 'Available', value: s.cars_available },
    { name: 'Rented', value: s.cars_rented },
    { name: 'Maintenance', value: s.cars_maintenance },
  ]
  const growth = s.revenue_last_month ? ((s.revenue_this_month - s.revenue_last_month) / s.revenue_last_month) * 100 : null

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Live figures straight from the Oracle RENTALCAR schema">
        <Link to="/bookings/new" className="btn btn-primary">New booking</Link>
      </PageHeader>

      <div className="stats-grid">
        <StatCard icon={Car} label="Fleet size" value={s.fleet_size} hint={`${s.utilization_pct}% currently rented`} />
        <StatCard icon={CheckCircle2} tone="green" label="Available now" value={s.cars_available} hint={`${s.cars_maintenance} in maintenance`} />
        <StatCard icon={KeyRound} tone="blue" label="Active rentals" value={s.active_rentals} hint={`${s.pickups_next_7_days} pickups in next 7 days`} />
        <StatCard icon={AlertTriangle} tone="red" label="Overdue" value={s.overdue_rentals} hint="past their due date" />
        <StatCard icon={Wallet} tone="green" label="Revenue this month" value={money(s.revenue_this_month)}
                  hint={growth === null ? 'no data last month' : `${growth >= 0 ? '+' : ''}${growth.toFixed(1)}% vs last month`} />
        <StatCard icon={Wallet} tone="indigo" label="Revenue this year" value={money(s.revenue_ytd)} />
        <StatCard icon={CalendarClock} tone="violet" label="Upcoming bookings" value={s.upcoming_bookings} />
        <StatCard icon={Users} tone="amber" label="Customers" value={s.customers} hint={`Outstanding: ${money(s.outstanding_balance)}`} />
      </div>

      <div className="grid-2">
        <section className="card">
          <h3>Revenue per month (net payments)</h3>
          <div className="chart">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data.monthly_revenue}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month_label" fontSize={12} />
                <YAxis fontSize={12} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v) => money(v)} />
                <Bar dataKey="net_amount" name="Revenue" fill={c.primary} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card">
          <h3>Fleet status</h3>
          <div className="chart">
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={fleet} dataKey="value" nameKey="name" innerRadius={60} outerRadius={95} paddingAngle={3}>
                  {fleet.map((f) => <Cell key={f.name} fill={STATUS_COLORS[f.name]} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h3>Recent bookings</h3><Link to="/bookings">View all</Link></div>
          <Table rowKey="rental_id" rows={data.recent_rentals} columns={[
            { key: 'booking_ref', label: 'Ref' },
            { key: 'customer_name', label: 'Customer' },
            { key: 'car_name', label: 'Car', render: (r) => <>{r.car_name} <span className="muted small">{r.plate_no}</span></> },
            { key: 'start_date', label: 'From', render: (r) => date(r.start_date) },
            { key: 'status', label: 'Status', render: (r) => <Badge value={r.days_overdue > 0 ? 'OVERDUE' : r.status} /> },
          ]} />
        </section>
        <section className="card">
          <div className="card-head"><h3>Overdue rentals</h3><Link to="/return">Return a car</Link></div>
          <Table rowKey="rental_id" rows={data.overdue} empty="No overdue rentals." columns={[
            { key: 'booking_ref', label: 'Ref' },
            { key: 'customer_name', label: 'Customer', render: (r) => <>{r.customer_name}<div className="muted small">{r.customer_phone}</div></> },
            { key: 'plate_no', label: 'Car', render: (r) => <>{r.car_name}<div className="muted small">{r.plate_no}</div></> },
            { key: 'days_overdue', label: 'Days late', align: 'right' },
            { key: 'estimated_late_fee', label: 'Late fee so far', align: 'right', render: (r) => money(r.estimated_late_fee) },
          ]} />
          <h3 className="mt">Upcoming pickups</h3>
          <Table rowKey="rental_id" rows={data.upcoming} empty="No upcoming bookings." columns={[
            { key: 'booking_ref', label: 'Ref' },
            { key: 'customer_name', label: 'Customer' },
            { key: 'car_name', label: 'Car' },
            { key: 'start_date', label: 'Pickup', render: (r) => date(r.start_date) },
            { key: 'pickup_branch', label: 'Branch' },
          ]} />
        </section>
      </div>

      <section className="card">
        <h3>Branches</h3>
        <Table rowKey="branch_id" rows={data.branches} columns={[
          { key: 'branch_name', label: 'Branch', render: (r) => <>{r.branch_name} <span className="muted small">{r.city}</span></> },
          { key: 'total_cars', label: 'Cars', align: 'right' },
          { key: 'available_cars', label: 'Available', align: 'right' },
          { key: 'active_rentals', label: 'Active rentals', align: 'right' },
          { key: 'completed_rentals', label: 'Completed', align: 'right', render: (r) => num(r.completed_rentals) },
          { key: 'collected_amount', label: 'Collected', align: 'right', render: (r) => money(r.collected_amount) },
          { key: 'outstanding_amount', label: 'Outstanding', align: 'right', render: (r) => money(r.outstanding_amount) },
        ]} />
      </section>

      <section className="card">
        <h3>Fleet by category</h3>
        <div className="chart">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={data.fleet_by_category}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="category" fontSize={12} />
              <YAxis allowDecimals={false} fontSize={12} />
              <Tooltip />
              <Legend />
              <Bar dataKey="available" stackId="a" name="Available" fill={c.green} />
              <Bar dataKey="rented" stackId="a" name="Rented" fill={c.blue} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="muted small"><Wrench size={12} /> Cars in maintenance are not counted as available.</p>
      </section>
    </>
  )
}
