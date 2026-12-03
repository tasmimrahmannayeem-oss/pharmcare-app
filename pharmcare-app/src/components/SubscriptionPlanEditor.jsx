import { useState } from 'react'
import { api } from '../utils/api'

const labels = {
  priorityPreorder: 'Preorder priority', deliveryDiscountPct: 'Delivery discount (%)',
  freeDeliveryThreshold: 'Free delivery threshold (BDT)', maxFamilyProfiles: 'Health profiles',
  maxRefillReminders: 'Refill reminders', extendedHistoryMonths: 'History (months)',
  maxBranches: 'Branches', advancedForecasting: 'Advanced forecasting', advancedAnalytics: 'Advanced analytics',
  supplierPortal: 'Supplier portal', doctorChambers: 'Doctor chambers', advertisingEnabled: 'Advertising',
  monthlyAdCredits: 'Advertising credits per month'
}

export default function SubscriptionPlanEditor({ plan, onSave }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const group = plan.targetType === 'Customer' ? 'customerBenefits' : 'pharmacyEntitlements'
  const fields = Object.entries(plan[group] || {}).filter(([key]) => labels[key])
  async function save(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const rules = Object.fromEntries(fields.map(([key, value]) =>
      [key, typeof value === 'boolean' ? data.has(key) : Number(data.get(key))]))
    setSaving(true)
    setError('')
    try {
      await api('/subscriptions/plans', { method: 'POST', body: JSON.stringify({
        _id: plan._id, monthlyPrice: Number(data.get('monthlyPrice')), yearlyPrice: Number(data.get('yearlyPrice')), [group]: rules
      }) })
      await onSave()
    } catch (err) { setError(err.message) } finally { setSaving(false) }
  }
  return <details>
    <summary>Edit plan terms</summary>
    <form className="input-group" onSubmit={save}>
      {['monthlyPrice', 'yearlyPrice'].map((key, i) => <label key={key}>{i ? 'Annual' : 'Monthly'} price (BDT)
        <input className="input" name={key} type="number" min="0" step="0.01" defaultValue={plan[key]} required />
      </label>)}
      {fields.map(([key, value]) => <label key={key}>{labels[key]} {typeof value === 'boolean'
        ? <input type="checkbox" name={key} defaultChecked={value} />
        : <input className="input" type="number" min="0" max={key === 'deliveryDiscountPct' ? 100 : undefined}
            name={key} defaultValue={value} required />}</label>)}
      {error && <p role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={saving}>Save terms</button>
    </form>
  </details>
}
