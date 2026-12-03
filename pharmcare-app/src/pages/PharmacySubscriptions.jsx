import { useState, useEffect } from 'react'
import { useRole } from '../context/RoleContext'

export default function PharmacySubscriptions() {
  const { userData } = useRole()
  const [subInfo, setSubInfo] = useState(null)
  const [plans, setPlans] = useState([])
  const [loading, setLoading] = useState(true)

  const token = userData?.token || localStorage.getItem('token')

  useEffect(() => {
    const load = async () => {
      if (!token) return
      setLoading(true)
      try {
        const headers = { 'Authorization': `Bearer ${token}` }
        const [sRes, pRes] = await Promise.all([
          fetch('/api/subscriptions/pharmacy/me', { headers }),
          fetch('/api/subscriptions/plans?targetType=Pharmacy', { headers })
        ])
        if (sRes.ok) setSubInfo(await sRes.json())
        if (pRes.ok) setPlans(await pRes.json())
      } catch (err) {
        console.error('Pharmacy subscription load error:', err)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [token])

  if (loading) return <div style={{ padding: 40, textAlign: 'center' }}>Loading pharmacy subscription...</div>

  const ent = subInfo?.entitlements || {}

  return (
    <div className="fade-up">
      <div className="page-header">
        <h1 className="page-title">Pharmacy Business Subscription</h1>
        <p className="page-subtitle">View your branch tier, unlocked platform modules, ad credits, and billing history</p>
      </div>

      {subInfo && (
        <div className="card" style={{ marginBottom: 24, borderLeft: '4px solid var(--primary)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h2 style={{ margin: 0 }}>{subInfo.tier} Tier</h2>
                <span className={`badge ${subInfo.status === 'Active' ? 'badge-success' : 'badge-error'}`}>{subInfo.status}</span>
              </div>
              <p style={{ fontSize: '0.85rem', color: 'var(--on-surface-variant)', marginTop: 4 }}>
                Expires: {subInfo.subscription?.expiryDate ? new Date(subInfo.subscription.expiryDate).toLocaleDateString() : '—'} · Ad Credits Remaining: ৳{subInfo.subscription?.adCreditsRemaining ?? 0}
              </p>
            </div>
            <div style={{ fontSize: '0.8125rem', color: 'var(--on-surface-variant)' }}>
              Contact Super Admin to upgrade, renew, or modify branch limits.
            </div>
          </div>

          <div className="grid-3" style={{ marginTop: 18 }}>
            {[
              ['Max Branches', ent.maxBranches || 1],
              ['Advanced Demand Forecasting', ent.advancedForecasting ? 'Unlocked' : 'Locked'],
              ['Advanced Analytics', ent.advancedAnalytics ? 'Unlocked' : 'Locked'],
              ['Supplier Portal Coordination', ent.supplierPortal ? 'Unlocked' : 'Locked'],
              ['Doctor Chamber Listings', ent.doctorChambers ? 'Unlocked' : 'Locked'],
              ['Advertising & Sponsored Ads', ent.advertisingEnabled ? `Unlocked (৳${ent.monthlyAdCredits}/mo credits)` : 'Locked'],
            ].map(([label, val]) => (
              <div key={label} style={{ padding: 12, background: 'var(--surface-low)', borderRadius: 10 }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>{label}</div>
                <div style={{ fontWeight: 700, marginTop: 4, color: String(val).startsWith('Locked') ? 'var(--error)' : 'var(--secondary)' }}>{val}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Available Tiers Reference */}
      <div className="grid-3" style={{ marginBottom: 24 }}>
        {plans.map(p => (
          <div key={p._id} className="card" style={{ border: subInfo?.tier === p.tier ? '2px solid var(--primary)' : '1px solid var(--outline-variant)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="title-md">{p.name}</h3>
              {subInfo?.tier === p.tier && <span className="badge badge-success">Current</span>}
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--primary-container)', margin: '8px 0' }}>
              ৳{p.monthlyPrice.toLocaleString()}/mo
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--on-surface-variant)' }}>{p.description}</p>
          </div>
        ))}
      </div>

      {/* Billing Records */}
      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)' }}>
          <h3 className="title-md">Branch Billing Records</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Invoice</th><th>Plan</th><th>Cycle</th><th>Amount</th><th>Status</th><th>Period End</th></tr></thead>
            <tbody>
              {(subInfo?.billingRecords || []).length === 0 ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: 30 }}>No billing records yet.</td></tr>
              ) : subInfo.billingRecords.map(b => (
                <tr key={b._id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{b.invoiceNumber}</td>
                  <td>{b.planName}</td>
                  <td>{b.billingCycle}</td>
                  <td style={{ fontWeight: 700 }}>৳{b.amount.toLocaleString()}</td>
                  <td><span className="badge badge-success">{b.status}</span></td>
                  <td>{b.periodEnd ? new Date(b.periodEnd).toLocaleDateString() : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
