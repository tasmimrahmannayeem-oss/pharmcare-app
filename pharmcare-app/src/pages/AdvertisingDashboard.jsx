import { useCallback, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '../context/RoleContext'

export default function AdvertisingDashboard() {
  const { userData } = useRole()
  const navigate = useNavigate()
  const [campaigns, setCampaigns] = useState([])
  const [otcMedicines, setOtcMedicines] = useState([])
  const [loading, setLoading] = useState(true)
  const [entitlementError, setEntitlementError] = useState(null)
  const [showModal, setShowModal] = useState(false)
  const [form, setForm] = useState({
    _id: null,
    title: '',
    type: 'sponsored_listing',
    medicine: '',
    bannerHeadline: '',
    bannerDescription: '',
    budget: 500,
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0]
  })

  const token = userData?.token || localStorage.getItem('token')

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true)
      const headers = { 'Authorization': `Bearer ${token}` }
      const [cRes, mRes] = await Promise.all([
        fetch('/api/ads', { headers }),
        fetch('/api/medicines', { headers })
      ])
      if (cRes.ok) setCampaigns(await cRes.json())
      if (mRes.ok) {
        const meds = await mRes.json()
        // Regulatory safeguard: only OTC (non-Rx) medicines eligible for promotion
        setOtcMedicines(Array.isArray(meds) ? meds.filter(m => !m.requiresPrescription) : [])
      }
    } catch (err) {
      console.error('Ads load error:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (token) fetchAll()
  }, [fetchAll, token])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setEntitlementError(null)
    const isEdit = !!form._id
    const url = isEdit ? `/api/ads/${form._id}` : '/api/ads'
    const method = isEdit ? 'PATCH' : 'POST'
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({
        ...form,
        medicine: form.medicine || undefined
      })
    })
    const data = await res.json()
    if (res.status === 403 && data.code) {
      setShowModal(false)
      setEntitlementError(data)
      return
    }
    if (res.ok) {
      setShowModal(false)
      fetchAll()
    } else {
      alert(data.message || 'Could not save campaign')
    }
  }

  const handlePause = async (c) => {
    const res = await fetch(`/api/ads/${c._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ status: c.status === 'Approved' ? 'Paused' : 'Pending Approval' })
    })
    if (res.ok) fetchAll()
  }

  const totals = campaigns.reduce((acc, c) => ({
    impressions: acc.impressions + (c.metrics?.impressions || 0),
    clicks: acc.clicks + (c.metrics?.clicks || 0),
    orders: acc.orders + (c.metrics?.attributedOrders || 0),
    spent: acc.spent + (c.spent || 0)
  }), { impressions: 0, clicks: 0, orders: 0, spent: 0 })

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">Pharmacy Advertising & Sponsored Listings</h1>
          <p className="page-subtitle">Promote OTC products & store banners · All campaigns require Super Admin approval</p>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => {
          setForm({
            _id: null, title: '', type: 'sponsored_listing', medicine: otcMedicines[0]?._id || '',
            bannerHeadline: '', bannerDescription: '', budget: 500,
            startDate: new Date().toISOString().split('T')[0],
            endDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0]
          })
          setShowModal(true)
        }}>
          <span className="material-icons" style={{ fontSize: 16 }}>campaign</span> Create Campaign
        </button>
      </div>

      {entitlementError && (
        <div className="card" style={{ marginBottom: 20, borderLeft: '4px solid var(--error)', background: 'var(--error-container)' }}>
          <div style={{ fontWeight: 700, color: 'var(--error)' }}>{entitlementError.message}</div>
          <button className="btn btn-primary btn-sm" style={{ marginTop: 10 }} onClick={() => navigate('/pharmacy-subscription')}>
            View Subscription Tier
          </button>
        </div>
      )}

      {/* Safeguard Disclosure */}
      <div className="card" style={{ marginBottom: 20, padding: '12px 16px', background: 'var(--surface-low)' }}>
        <div style={{ fontSize: '0.82rem', color: 'var(--on-surface-variant)' }}>
          <strong>Clinical & Ethical Safeguards:</strong> Prescription-only (Rx) medicines are automatically excluded. Sponsored ads never alter drug interaction/allergy warnings or clinical recommendations and are always labeled <strong>Sponsored</strong>.
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 24 }}>
        {[
          { label: 'Total Impressions', val: totals.impressions.toLocaleString(), icon: 'visibility', bg: 'var(--primary-fixed)', ic: 'var(--primary-container)' },
          { label: 'Total Clicks', val: totals.clicks.toLocaleString(), icon: 'ads_click', bg: 'var(--secondary-fixed)', ic: 'var(--secondary)' },
          { label: 'Attributed Orders', val: totals.orders, icon: 'shopping_bag', bg: 'var(--tertiary-fixed)', ic: 'var(--tertiary-container)' },
          { label: 'Total Ad Spend', val: `৳${totals.spent.toFixed(2)}`, icon: 'payments', bg: 'var(--surface-high)', ic: 'var(--on-surface-variant)' },
        ].map(s => (
          <div className="stat-card" key={s.label}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: s.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="material-icons" style={{ color: s.ic, fontSize: 22 }}>{s.icon}</span>
            </div>
            <div className="stat-value" style={{ fontSize: '1.75rem' }}>{s.val}</div>
            <div className="stat-label">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Campaign</th><th>Type / Product</th><th>Budget / Spend</th><th>Duration</th><th>Performance</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', padding: 30 }}>Loading campaigns...</td></tr>
              ) : campaigns.length === 0 ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', padding: 40 }}>No advertising campaigns yet.</td></tr>
              ) : campaigns.map(c => (
                <tr key={c._id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{c.title}</div>
                    {c.reviewNote && <div style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>Note: {c.reviewNote}</div>}
                  </td>
                  <td>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>{c.type === 'banner' ? 'Banner Promotion' : 'Sponsored Listing'}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--on-surface-variant)' }}>{c.medicine?.name || c.bannerHeadline || 'Storewide'}</div>
                  </td>
                  <td>৳{c.spent.toFixed(2)} / ৳{c.budget}</td>
                  <td style={{ fontSize: '0.78rem' }}>
                    {new Date(c.startDate).toLocaleDateString()} – {new Date(c.endDate).toLocaleDateString()}
                  </td>
                  <td style={{ fontSize: '0.78rem' }}>
                    {c.metrics?.impressions || 0} impr · {c.metrics?.clicks || 0} clicks · {c.metrics?.attributedOrders || 0} orders
                  </td>
                  <td>
                    <span className={`badge ${c.status === 'Approved' ? 'badge-success' : c.status === 'Pending Approval' ? 'badge-warning' : 'badge-error'}`}>
                      {c.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => {
                        setForm({
                          _id: c._id,
                          title: c.title,
                          type: c.type,
                          medicine: c.medicine?._id || '',
                          bannerHeadline: c.bannerHeadline || '',
                          bannerDescription: c.bannerDescription || '',
                          budget: c.budget,
                          startDate: new Date(c.startDate).toISOString().split('T')[0],
                          endDate: new Date(c.endDate).toISOString().split('T')[0]
                        })
                        setShowModal(true)
                      }}>Edit</button>
                      {['Approved', 'Paused'].includes(c.status) && (
                        <button className="btn btn-ghost btn-sm" onClick={() => handlePause(c)}>
                          {c.status === 'Approved' ? 'Pause' : 'Resubmit'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="section-header">
              <h2 className="section-title">{form._id ? 'Edit Ad Campaign' : 'Create Sponsored Campaign'}</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowModal(false)}><span className="material-icons">close</span></button>
            </div>
            <form onSubmit={handleSubmit} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="input-group">
                <label className="input-label">Campaign Title</label>
                <input className="input" required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Seasonal Vitamin Boost" />
              </div>
              <div className="grid-2">
                <div className="input-group">
                  <label className="input-label">Placement Type</label>
                  <select className="input" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
                    <option value="sponsored_listing">Sponsored Search Listing</option>
                    <option value="banner">Home Banner Promotion</option>
                  </select>
                </div>
                <div className="input-group">
                  <label className="input-label">Total Budget (৳)</label>
                  <input className="input" type="number" min="50" required value={form.budget} onChange={e => setForm({ ...form, budget: Number(e.target.value) })} />
                </div>
              </div>
              <div className="input-group">
                <label className="input-label">Target OTC Medicine (Rx-only items excluded)</label>
                <select className="input" value={form.medicine} onChange={e => setForm({ ...form, medicine: e.target.value })}>
                  <option value="">None / General Pharmacy Banner</option>
                  {otcMedicines.map(m => <option key={m._id} value={m._id}>{m.name} (৳{m.sellPrice})</option>)}
                </select>
              </div>
              {form.type === 'banner' && (
                <>
                  <div className="input-group">
                    <label className="input-label">Banner Headline</label>
                    <input className="input" value={form.bannerHeadline} onChange={e => setForm({ ...form, bannerHeadline: e.target.value })} placeholder="e.g. Immunity & Daily Wellness Essentials" />
                  </div>
                  <div className="input-group">
                    <label className="input-label">Banner Description</label>
                    <input className="input" value={form.bannerDescription} onChange={e => setForm({ ...form, bannerDescription: e.target.value })} placeholder="Short promotional copy" />
                  </div>
                </>
              )}
              <div className="grid-2">
                <div className="input-group">
                  <label className="input-label">Start Date</label>
                  <input className="input" type="date" required value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
                </div>
                <div className="input-group">
                  <label className="input-label">End Date</label>
                  <input className="input" type="date" required value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Submit for Approval</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
