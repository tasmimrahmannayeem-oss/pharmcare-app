import SubscriptionPlanEditor from '../components/SubscriptionPlanEditor'
import { useCallback, useState, useEffect } from 'react'
import { useRole } from '../context/RoleContext'

export default function SuperAdminSubscriptions() {
  const { userData } = useRole()
  const [subscriptions, setSubscriptions] = useState([])
  const [billingRecords, setBillingRecords] = useState([])
  const [plans, setPlans] = useState([])
  const [loading, setLoading] = useState(true)
  const [assignModal, setAssignModal] = useState(null)
  const [assignForm, setAssignForm] = useState({ tier: 'Standard', billingCycle: 'Monthly', status: 'Active', notes: '' })

  const token = userData?.token || localStorage.getItem('token')

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true)
      const headers = { 'Authorization': `Bearer ${token}` }
      const [allRes, plansRes] = await Promise.all([
        fetch('/api/subscriptions/pharmacy/all', { headers }),
        fetch('/api/subscriptions/plans', { headers })
      ])
      if (allRes.ok) {
        const d = await allRes.json()
        setSubscriptions(d.subscriptions || [])
        setBillingRecords(d.billingRecords || [])
      }
      if (plansRes.ok) setPlans(await plansRes.json())
    } catch (err) {
      console.error('Admin subscriptions load error:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (token) fetchAll()
  }, [fetchAll, token])

  const settleInvoice = async invoice => {
    const reference = window.prompt('Enter the receipt or bank reference for payment received against invoice ' + invoice.invoiceNumber)
    if (!reference?.trim()) return
    try {
      const response = await fetch('/api/subscriptions/billing/' + invoice._id + '/settle', {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference })
      })
      if (!response.ok) throw new Error((await response.json()).message)
      await fetchAll()
    } catch (error) { alert(error.message || 'Unable to record payment.') }
  }

  const handleAssignSubmit = async (e) => {
    e.preventDefault()
    if (!assignModal) return
    const res = await fetch('/api/subscriptions/pharmacy/assign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({
        pharmacyId: assignModal.pharmacy._id,
        ...assignForm
      })
    })
    if (res.ok) {
      setAssignModal(null)
      fetchAll()
      alert('Pharmacy subscription updated and billing recorded!')
    } else {
      const err = await res.json()
      alert(err.message || 'Failed to update subscription')
    }
  }

  return (
    <div className="fade-up">
      <div className="page-header">
        <h1 className="page-title">Subscriptions & Billing Administration</h1>
        <p className="page-subtitle">Configure plans, assign pharmacy tiers (Basic / Standard / Premium), manage renewals & track billing</p>
      </div>

      {/* Plan Definitions */}
      <div className="grid-3" style={{ marginBottom: 24 }}>
        {plans.map(p => (
          <div key={p._id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="title-md">{p.name}</h3>
              <span className="badge badge-info">{p.tier}</span>
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--primary-container)', margin: '8px 0' }}>
              ৳{p.monthlyPrice.toLocaleString()}/mo · ৳{p.yearlyPrice.toLocaleString()}/yr
            </div>
            <SubscriptionPlanEditor plan={p} onSave={fetchAll} />
          </div>
        ))}
      </div>

      {/* Pharmacy Subscriptions Table */}
      <div className="card" style={{ padding: 0, marginBottom: 24 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)' }}>
          <h3 className="title-md">Pharmacy Network Subscriptions</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Pharmacy</th><th>Owner</th><th>Tier</th><th>Status</th><th>Expiry</th><th>Ad Credits</th><th>Action</th></tr></thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', padding: 30 }}>Loading subscriptions...</td></tr>
              ) : subscriptions.map(item => (
                <tr key={item.pharmacy._id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{item.pharmacy.name}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>{item.pharmacy.location}</div>
                  </td>
                  <td>{item.pharmacy.owner?.name || '—'}</td>
                  <td><span className="badge badge-info">{item.tier}</span></td>
                  <td><span className={`badge ${item.status === 'Active' ? 'badge-success' : 'badge-error'}`}>{item.status}</span></td>
                  <td>{item.subscription?.expiryDate ? new Date(item.subscription.expiryDate).toLocaleDateString() : '—'}</td>
                  <td>৳{item.subscription?.adCreditsRemaining ?? 0}</td>
                  <td>
                    <button className="btn btn-primary btn-sm" onClick={() => {
                      setAssignModal(item)
                      setAssignForm({
                        tier: item.tier === 'Expired' ? 'Standard' : item.tier,
                        billingCycle: item.subscription?.billingCycle || 'Monthly',
                        status: 'Active',
                        notes: ''
                      })
                    }}>
                      Manage / Renew
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Billing Ledger */}
      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)' }}>
          <h3 className="title-md">Recent Subscription Invoices</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Invoice</th><th>Account</th><th>Plan</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              {billingRecords.length === 0 ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: 30 }}>No billing records yet.</td></tr>
              ) : billingRecords.map(b => (
                <tr key={b._id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{b.invoiceNumber}</td>
                  <td>{b.pharmacy?.name || b.customer?.name || b.entityType}</td>
                  <td>{b.planName} ({b.billingCycle})</td>
                  <td style={{ fontWeight: 700 }}>৳{b.amount.toLocaleString()}</td>
                  <td>{b.status} {b.status === 'Pending' && <button className="btn btn-ghost btn-sm" onClick={() => settleInvoice(b)}>Record payment</button>}</td>
                  <td>{new Date(b.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {assignModal && (
        <div className="modal-overlay" onClick={() => setAssignModal(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="section-header">
              <h2 className="section-title">Assign / Renew: {assignModal.pharmacy.name}</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setAssignModal(null)}><span className="material-icons">close</span></button>
            </div>
            <form onSubmit={handleAssignSubmit} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="input-group">
                <label className="input-label">Plan Tier</label>
                <select className="input" value={assignForm.tier} onChange={e => setAssignForm({ ...assignForm, tier: e.target.value })}>
                  <option value="Basic">Basic</option>
                  <option value="Standard">Standard</option>
                  <option value="Premium">Premium</option>
                </select>
              </div>
              <div className="grid-2">
                <div className="input-group">
                  <label className="input-label">Billing Cycle</label>
                  <select className="input" value={assignForm.billingCycle} onChange={e => setAssignForm({ ...assignForm, billingCycle: e.target.value })}>
                    <option value="Monthly">Monthly</option>
                    <option value="Yearly">Yearly</option>
                  </select>
                </div>
                <div className="input-group">
                  <label className="input-label">Status</label>
                  <select className="input" value={assignForm.status} onChange={e => setAssignForm({ ...assignForm, status: e.target.value })}>
                    <option value="Active">Active</option>
                    <option value="Suspended">Suspended</option>
                    <option value="Expired">Expired</option>
                  </select>
                </div>
              </div>
              <div className="input-group">
                <label className="input-label">Billing Note</label>
                <input className="input" value={assignForm.notes} onChange={e => setAssignForm({ ...assignForm, notes: e.target.value })} placeholder="e.g. Manual invoice settled" />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setAssignModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save & Record Billing</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
