import { useCallback, useState, useEffect } from 'react'
import { useRole } from '../context/RoleContext'

export default function SuperAdminAdvertising() {
  const { userData } = useRole()
  const [campaigns, setCampaigns] = useState([])
  const [filter, setFilter] = useState('All')
  const [loading, setLoading] = useState(true)

  const token = userData?.token || localStorage.getItem('token')

  const fetchCampaigns = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/ads', { headers: { 'Authorization': `Bearer ${token}` } })
      if (res.ok) setCampaigns(await res.json())
    } catch (err) {
      console.error('Admin ads load error:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (token) fetchCampaigns()
  }, [fetchCampaigns, token])

  const handleReview = async (id, action) => {
    const reviewNote = prompt(`Optional note for ${action}:`) || ''
    const res = await fetch(`/api/ads/${id}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ action, reviewNote })
    })
    const data = await res.json()
    if (res.ok) fetchCampaigns()
    else alert(data.message || 'Review failed')
  }

  const filtered = campaigns.filter(c => filter === 'All' || c.status === filter)

  return (
    <div className="fade-up">
      <div className="page-header">
        <h1 className="page-title">Advertising Governance & Approvals</h1>
        <p className="page-subtitle">Review pharmacy sponsored campaigns for compliance before publication</p>
      </div>

      <div className="filter-row">
        {['All', 'Pending Approval', 'Approved', 'Rejected', 'Paused'].map(f => (
          <button key={f} className={`badge ${filter === f ? 'badge-info' : 'badge-neutral'}`} style={{ cursor: 'pointer', padding: '7px 14px' }} onClick={() => setFilter(f)}>
            {f}
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Campaign</th><th>Pharmacy</th><th>Product / Copy</th><th>Budget</th><th>Metrics</th><th>Status</th><th>Decision</th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', padding: 30 }}>Loading campaigns...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', padding: 40 }}>No campaigns in this state.</td></tr>
              ) : filtered.map(c => (
                <tr key={c._id}>
                  <td style={{ fontWeight: 700 }}>{c.title}</td>
                  <td>{c.pharmacy?.name || 'Pharmacy'}</td>
                  <td>
                    <div>{c.medicine ? `${c.medicine.name} (${c.medicine.requiresPrescription ? 'RX BLOCKED' : 'OTC'})` : c.bannerHeadline}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>{c.type}</div>
                  </td>
                  <td>৳{c.budget}</td>
                  <td style={{ fontSize: '0.78rem' }}>{c.metrics?.impressions || 0} impr / {c.metrics?.clicks || 0} clicks</td>
                  <td>
                    <span className={`badge ${c.status === 'Approved' ? 'badge-success' : c.status === 'Pending Approval' ? 'badge-warning' : 'badge-error'}`}>
                      {c.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-primary btn-sm" onClick={() => handleReview(c._id, 'Approve')}>Approve</button>
                      <button className="btn btn-danger btn-sm" onClick={() => handleReview(c._id, 'Reject')}>Reject</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
