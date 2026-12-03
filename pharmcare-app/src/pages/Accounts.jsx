import { useEffect, useState } from 'react'
import { useRole } from '../context/RoleContext'
import { api } from '../utils/api'

const money = value => new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT' }).format(value)

export default function Accounts() {
  const { role } = useRole()
  const [data, setData] = useState(null)
  const [branches, setBranches] = useState([])
  const [branch, setBranch] = useState('')
  const [error, setError] = useState('')
  const query = branch ? '?pharmacy=' + branch : ''
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    api('/accounts' + query)
      .then(result => { if (active) setData(result) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [query, revision])
  useEffect(() => {
    if (role === 'superadmin') api('/pharmacies').then(setBranches).catch(err => setError(err.message))
  }, [role])
  async function record(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    try {
      await api('/accounts/expenses' + query, { method: 'POST', body: JSON.stringify({ ...values, amount: Number(values.amount) }) })
      setError('')
      form.reset()
      setRevision(value => value + 1)
    } catch (err) { setError(err.message) }
  }
  return <main><h1 className="page-title">Branch accounts</h1>
    {error && <p role="alert">{error}</p>}
    {role === 'superadmin' && <label>Branch <select className="input" value={branch} onChange={e => setBranch(e.target.value)}>
      <option value="">All branches</option>{branches.map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
    </select></label>}
    {data && <>
      <div className="grid-4">{[['Receipts', data.receipts], ['Customer dues', data.dues], ['Refunds due', data.refunds], ['Operating expenses', data.operatingExpenses]].map(([label, value]) =>
        <section className="stat-card" key={label}><h2 className="stat-label">{label}</h2><p className="stat-value">{money(value)}</p></section>)}</div>
      <p>{data.profit == null ? 'Profit unavailable because historical sales lack purchase-cost records.' : 'Operating profit excluding tax and delivery fees: ' + money(data.profit)}</p>
      <section className="card"><h2 className="section-title">Record an expense</h2>
        <form onSubmit={record}><label>Description <input className="input" name="description" required maxLength={240} /></label>
          <label>Amount in BDT <input className="input" name="amount" type="number" min="0.01" step="0.01" required /></label>
          <button className="btn btn-primary" disabled={role === 'superadmin' && !branch}>Record expense</button></form>
      </section>
      <section className="card"><h2 className="section-title">Ledger</h2><table className="data-table"><thead><tr><th>Date</th><th>Entry</th><th>Amount</th></tr></thead>
        <tbody>{data.entries.map(e => <tr key={e.id}><td>{new Date(e.date).toLocaleDateString()}</td><td>{e.label}</td><td>{money(e.amount)}</td></tr>)}</tbody></table>
        {!data.entries.length && <p>No entries yet.</p>}</section>
    </>}</main>
}
