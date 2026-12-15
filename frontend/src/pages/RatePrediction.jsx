import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BrainCircuit, CalendarRange, Moon, RotateCcw, Sparkles, TrendingUp } from 'lucide-react'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'
import { useChartColors } from '../lib/theme'
import { date, isoToday, money } from '../lib/format'
import { ErrorBox, Loading, PageHeader, StatCard } from '../components/ui'

const EVENTS = [
  { key: 'weekday', label: 'Weekday', color: 'gray', badge: 'gray' },
  { key: 'weekend', label: 'Weekend', color: 'blue', badge: 'blue' },
  { key: 'holiday', label: 'Public holiday', color: 'amber', badge: 'amber' },
  { key: 'eid_rush', label: 'Before Eid (rush)', color: 'violet', badge: 'violet' },
  { key: 'eid', label: 'Eid', color: 'green', badge: 'green' },
]
const EV = Object.fromEntries(EVENTS.map((e) => [e.key, e]))
const ADJ_KEY = 'rc.pricing.adjustments'
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const pct = (v) => `${v > 0 ? '+' : ''}${Number(v).toFixed(1)}%`
const plusDays = (iso, n) => { // local calendar arithmetic (toISOString would shift the day in UTC+5)
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + n)
  const pad = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export default function RatePrediction() {
  const info = useApi('/api/pricing/info')
  const c = useChartColors()
  const cars = useApi('/api/cars', { sort: 'rate' })
  const [form, setForm] = useState({ car_id: '', start_date: isoToday(1), end_date: isoToday(4), customer_type: 'Personal', channel: 'Website' })
  const [adj, setAdj] = useState(() => { try { return JSON.parse(localStorage.getItem(ADJ_KEY)) } catch { return null } })
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const defaults = info.data?.default_adjustments
  const adjustments = adj || defaults || {}
  useEffect(() => { if (adj) localStorage.setItem(ADJ_KEY, JSON.stringify(adj)) }, [adj])
  const fleet = useMemo(() => (cars.data || []).filter((c) => c.status !== 'RETIRED'), [cars.data])
  useEffect(() => { if (!form.car_id && fleet.length) set('car_id', String(fleet[0].car_id)) }, [fleet]) // eslint-disable-line

  const predict = async (override) => {
    const body = { ...form, ...override }
    setBusy(true); setError(null)
    try {
      setResult(await api('/api/pricing/predict', { method: 'POST', body: {
        car_id: Number(body.car_id), start_date: body.start_date, end_date: body.end_date,
        customer_type: body.customer_type, channel: body.channel, adjustments: adjustments } }))
    } catch (e) { setError(e.message); setResult(null) }
    setBusy(false)
  }
  const pickEvent = (ev) => {
    // Eid: start 2 days before (rush) and cover the 3 Eid days; other holidays: the day before -> day after
    const isEid = ev.event === 'eid'
    const start = plusDays(ev.date, isEid ? -2 : -1)
    const end = plusDays(ev.date, isEid ? 3 : 2)
    setForm((f) => ({ ...f, start_date: start, end_date: end }))
    predict({ start_date: start, end_date: end })
  }

  const m = info.data
  return (
    <>
      <PageHeader title="AI rate prediction"
                  subtitle="Predicts the daily rate of a car for any dates: weekday, weekend, public holiday or Eid. Model trained on a public car-rental dataset from GitHub." />
      <ErrorBox error={info.error} onRetry={info.reload} />

      <div className="grid-predict">
        <section className="card">
          <h3>1. Car and dates</h3>
          <form className="form-grid" onSubmit={(e) => { e.preventDefault(); predict() }}>
            <label className="field full"><span>Car</span>
              <select value={form.car_id} onChange={(e) => set('car_id', e.target.value)} required>
                {fleet.map((c) => <option key={c.car_id} value={c.car_id}>{c.make} {c.model} ({c.plate_no}) - {c.category_name} - {money(c.daily_rate)}/day</option>)}
              </select></label>
            <label className="field"><span>Pickup date</span>
              <input type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} required /></label>
            <label className="field"><span>Return date</span>
              <input type="date" min={plusDays(form.start_date, 1)} value={form.end_date} onChange={(e) => set('end_date', e.target.value)} required /></label>
            <label className="field"><span>Customer type</span>
              <select value={form.customer_type} onChange={(e) => set('customer_type', e.target.value)}>
                <option>Personal</option><option>Business</option></select></label>
            <label className="field"><span>Booking channel</span>
              <select value={form.channel} onChange={(e) => set('channel', e.target.value)}>
                {['Website', 'Mobile App', 'Phone', 'Walk-in'].map((c) => <option key={c}>{c}</option>)}</select></label>
            <div className="full"><button className="btn btn-primary" disabled={busy || !form.car_id}><Sparkles size={16} /> {busy ? 'Predicting...' : 'Predict rate'}</button></div>
          </form>
          {m?.events?.length > 0 && (
            <>
              <h3 className="mt">Upcoming Eid & holidays (Pakistan)</h3>
              <div className="event-chips">
                {m.events.slice(0, 10).map((ev) => (
                  <button key={ev.date} type="button" className={`event-chip ${ev.event}`} onClick={() => pickEvent(ev)} disabled={!form.car_id}>
                    {ev.event === 'eid' ? <Moon size={13} /> : <CalendarRange size={13} />}
                    <span><strong>{ev.name.split(' (')[0]}</strong> {date(ev.date)}{ev.approximate ? '*' : ''}</span>
                  </button>
                ))}
              </div>
              <p className="muted small">* Islamic dates are the expected dates; they depend on moon sighting. Click an event to predict it.</p>
            </>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h3>2. Manager's % on top of the AI</h3>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => { localStorage.removeItem(ADJ_KEY); setAdj(null) }}><RotateCcw size={14} /> Defaults</button></div>
          <p className="muted small">Business rule for the Pakistani market, <strong>not learned by the model</strong> (the public data has no Eid prices). Set 0 to see the pure AI rate.</p>
          <div className="adj-grid">
            {EVENTS.map((e) => (
              <label key={e.key} className="field"><span><i className="dot" style={{ background: c[e.color] }} /> {e.label}</span>
                <div className="input-suffix">
                  <input type="number" min={-50} max={200} value={adjustments[e.key] ?? 0}
                         onChange={(ev) => setAdj({ ...adjustments, [e.key]: Number(ev.target.value) })} /><span>%</span>
                </div></label>
            ))}
          </div>
          {result && <button className="btn btn-sm mt" type="button" onClick={() => predict()} disabled={busy}>Apply to the prediction</button>}
        </section>
      </div>

      <ErrorBox error={error} />
      {busy && <Loading text="Asking the AI model..." />}
      {result && !busy && (
        <>
          <div className="stats-grid">
            <StatCard icon={TrendingUp} label="Standard price" value={money(result.totals.list)} hint={`${result.day_count} day(s) x ${money(result.list_rate)} (Oracle rate)`} tone="blue" />
            <StatCard icon={BrainCircuit} label="AI prediction" value={money(result.totals.ai)} hint={pct((result.totals.ai / result.totals.list - 1) * 100) + ' vs standard (data only)'} tone="violet" />
            <StatCard icon={Sparkles} label="Final suggested price" value={money(result.totals.final)} hint={`avg ${money(result.average_final_rate)}/day incl. manager %`} tone="green" />
            <StatCard icon={CalendarRange} label="Days" value={result.day_count}
                      hint={EVENTS.filter((e) => result.event_counts[e.key]).map((e) => `${result.event_counts[e.key]} ${e.label.toLowerCase()}`).join(', ')} tone="amber" />
          </div>
          <section className="card">
            <div className="card-head"><h3>{result.car.car_name} ({result.car.plate_no}) - {result.car.category_name}</h3>
              <span className="muted small">model class: {result.car.model_class}, {result.car.fuel_type.toLowerCase()}</span></div>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={result.days.map((d) => ({ ...d, label: `${DOW[(new Date(`${d.date}T00:00:00`).getDay() + 6) % 7]} ${d.date.slice(8)}/${d.date.slice(5, 7)}` }))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" fontSize={12} />
                <YAxis fontSize={12} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v) => money(v)} />
                <Legend />
                <Bar dataKey="ai_rate" name="AI prediction" fill={c.soft} radius={[6, 6, 0, 0]} />
                <Bar dataKey="final_rate" name="Final rate" fill={c.primary} radius={[6, 6, 0, 0]}>
                  {result.days.map((d) => <Cell key={d.date} fill={c[EV[d.event].color]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Date</th><th>Day type</th><th className="right">AI change</th><th className="right">AI rate</th><th className="right">Manager %</th><th className="right">Final rate</th></tr></thead>
                <tbody>
                  {result.days.map((d) => (
                    <tr key={d.date}>
                      <td data-label="Date">{date(d.date)}</td>
                      <td data-label="Day type"><span className={`badge badge-${EV[d.event].badge}`}>{EV[d.event].label}</span> <span className="muted small">{d.name}</span></td>
                      <td data-label="AI change" className="right">{pct(d.ai_change_pct)}</td>
                      <td data-label="AI rate" className="right">{money(d.ai_rate)}</td>
                      <td data-label="Manager %" className="right">{pct(d.adjustment_pct)}</td>
                      <td data-label="Final rate" className="right"><strong>{money(d.final_rate)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {m && (
        <section className="card">
          <h3><BrainCircuit size={16} /> What the model learned from the data</h3>
          <div className="learned">
            <div>
              <dl className="detail">
                <div><dt>Algorithm</dt><dd>{m.algorithm}</dd></div>
                <div><dt>Dataset</dt><dd>{m.dataset.rows.toLocaleString()} rentals, {m.dataset.country}, {m.dataset.period}</dd></div>
                <div><dt>Test accuracy</dt><dd>average error {m.metrics.mae_pct}% (guessing the average: {m.metrics.baseline_mae_pct}%), R² {m.metrics.r2}</dd></div>
                <div><dt>Trained</dt><dd>{date(m.trained_at)} - scikit-learn {m.versions['scikit-learn']}</dd></div>
              </dl>
              <p className="muted small">Source: <a href="https://github.com/yasintpl/car-rental-demand-forecasting" target="_blank" rel="noreferrer">github.com/yasintpl/car-rental-demand-forecasting</a>.
                In this data a weekend costs {pct(m.observed_in_data.weekend_vs_weekday_pct)} vs a weekday and a public holiday {pct(m.observed_in_data.holiday_vs_normal_pct)} -
                so the AI moves prices only a little; Eid is treated like a public holiday by the model, and the manager % adds the Pakistani Eid/weekend demand.</p>
            </div>
            <div>
              <div className="muted small">Day of week (vs average)</div>
              <div className="effect-row">{DOW.map((d, i) => <span key={d}><b>{d}</b>{pct(m.learned_effects.day_of_week_pct[i])}</span>)}</div>
              <div className="muted small mt">Most important inputs</div>
              <div className="effect-row">{m.importance.slice(0, 5).map((r) => <span key={r.feature}><b>{r.feature.replace('_', ' ')}</b>{r.importance.toFixed(3)}</span>)}</div>
            </div>
          </div>
        </section>
      )}
    </>
  )
}
