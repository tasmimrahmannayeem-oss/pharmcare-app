import { useCallback, useState, useEffect } from 'react'
import { useRole } from '../context/RoleContext'

export default function CustomerSubscription() {
  const { userData } = useRole()
  const [plans, setPlans] = useState([])
  const [subInfo, setSubInfo] = useState(null)
  const [billingCycle, setBillingCycle] = useState('Monthly')
  const [loading, setLoading] = useState(true)
  const [processing, setProcessing] = useState(false)

  const token = userData?.token || localStorage.getItem('token')

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true)
      const headers = { 'Authorization': `Bearer ${token}` }
      const [pRes, sRes] = await Promise.all([
        fetch('/api/subscriptions/plans?targetType=Customer', { headers }),
        fetch('/api/subscriptions/customer/me', { headers })
      ])
      if (pRes.ok) setPlans(await pRes.json())
      if (sRes.ok) setSubInfo(await sRes.json())
    } catch (err) {
      console.error('Subscription fetch error:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (token) fetchAll()
  }, [fetchAll, token])

  const handleChangePlan = async (targetTier) => {
    if (targetTier === 'Free' && subInfo?.tier === 'Free') return
    if (!window.confirm(`Confirm Customer ${targetTier} (${targetTier === 'Free' ? 'Free' : billingCycle})?`)) return
    try {
      setProcessing(true)
      const res = await fetch('/api/subscriptions/customer/change', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ targetTier, billingCycle })
      })
      const data = await res.json()
      if (res.ok) {
        alert(`Subscription updated to ${targetTier}!`)
        fetchAll()
      } else {
        alert(data.message || 'Failed to update plan')
      }
    } catch {
      alert('Connection error')
    } finally {
      setProcessing(false)
    }
  }

  if (loading) return <div style={{ padding: 40, textAlign: 'center' }}>Loading subscription plans...</div>

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">Customer Subscription Plans</h1>
          <p className="page-subtitle">Manage your Free or Premium membership, delivery benefits, family health profiles & priority preorders</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {['Monthly', 'Yearly'].map(c => (
            <button key={c} className={`btn btn-sm ${billingCycle === c ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setBillingCycle(c)}>
              {c} Billing
            </button>
          ))}
        </div>
      </div>

      {/* Active Subscription Banner */}
      {subInfo && (
        <div className="card" style={{ marginBottom: 24, borderLeft: `4px solid ${subInfo.isPremium ? '#f59e0b' : 'var(--primary)'}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontWeight: 800, fontSize: '1.125rem' }}>Current Plan: {subInfo.tier}</span>
                <span className={`badge ${subInfo.isPremium ? 'badge-warning' : 'badge-info'}`}>{subInfo.status}</span>
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--on-surface-variant)', marginTop: 4 }}>
                {subInfo.subscription?.expiryDate
                  ? `Valid until ${new Date(subInfo.subscription.expiryDate).toLocaleDateString()} (${subInfo.subscription.billingCycle})`
                  : 'No expiration (Free tier)'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-neutral">Family Profiles: {subInfo.benefits?.maxFamilyProfiles}</span>
              <span className="badge badge-neutral">Refill Reminders: {subInfo.benefits?.maxRefillReminders}</span>
              <span className="badge badge-neutral">Delivery Discount: {subInfo.benefits?.deliveryDiscountPct}%</span>
              <span className={`badge ${subInfo.benefits?.priorityPreorder ? 'badge-success' : 'badge-neutral'}`}>
                Priority Preorder: {subInfo.benefits?.priorityPreorder ? 'Enabled' : 'Standard'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Plan Comparison Cards */}
      <div className="grid-2" style={{ marginBottom: 28 }}>
        {plans.map(plan => {
          const isCurrent = subInfo?.tier === plan.tier
          const price = billingCycle === 'Yearly' ? plan.yearlyPrice : plan.monthlyPrice
          const b = plan.customerBenefits || {}
          return (
            <div key={plan._id} className="card" style={{ border: isCurrent ? '2px solid var(--primary)' : '1px solid var(--outline-variant)', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>{plan.name}</h2>
                {isCurrent && <span className="badge badge-success">Active Plan</span>}
              </div>
              <div style={{ fontFamily: 'var(--font-headline)', fontSize: '2rem', fontWeight: 800, color: 'var(--primary-container)' }}>
                {price === 0 ? '৳0' : `৳${price.toLocaleString()}`}
                <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--on-surface-variant)' }}>
                  {price === 0 ? ' / forever' : ` / ${billingCycle.toLowerCase()}`}
                </span>
              </div>
              <p style={{ fontSize: '0.875rem', color: 'var(--on-surface-variant)' }}>{plan.description}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.85rem' }}>
                <div>{b.priorityPreorder ? '✓ Priority preorder stock allocation' : '• Standard FIFO preorder queue'}</div>
                <div>{b.deliveryDiscountPct >= 100 ? '✓ Free standard delivery on online orders' : b.deliveryDiscountPct > 0 ? `✓ ${b.deliveryDiscountPct}% delivery discount` : '• Standard delivery fee (৳60)'}</div>
                <div>✓ Up to {b.maxFamilyProfiles} family health profile(s)</div>
                <div>✓ Up to {b.maxRefillReminders} active refill reminders</div>
                <div>✓ {b.extendedHistoryMonths} months prescription & purchase history</div>
              </div>
              <button
                className={`btn ${isCurrent ? 'btn-ghost' : 'btn-primary'} w-full`}
                style={{ marginTop: 'auto', justifyContent: 'center' }}
                disabled={(isCurrent && plan.tier === 'Free') || processing}
                onClick={() => handleChangePlan(plan.tier)}
              >
                {isCurrent ? (plan.tier === 'Premium' ? 'Renew Premium' : 'Current Plan') : plan.tier === 'Premium' ? 'Upgrade to Premium (Recorded Billing)' : 'Downgrade to Free'}
              </button>
            </div>
          )
        })}
      </div>

      {/* Billing History */}
      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)', display: 'flex', justifyContent: 'space-between' }}>
          <h3 className="title-md">Subscription Billing Records</h3>
          <span style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>Subscription invoices are recorded for manual settlement.</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Invoice</th><th>Plan</th><th>Cycle</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              {(subInfo?.billingHistory || []).length === 0 ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: 30 }}>No subscription invoices yet.</td></tr>
              ) : subInfo.billingHistory.map(b => (
                <tr key={b._id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{b.invoiceNumber}</td>
                  <td>{b.planName}</td>
                  <td>{b.billingCycle}</td>
                  <td style={{ fontWeight: 700 }}>৳{b.amount}</td>
                  <td><span className="badge badge-success">{b.status}</span></td>
                  <td>{new Date(b.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
