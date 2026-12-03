import { useCallback, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '../context/RoleContext'

export default function RefillReminders() {
  const { userData } = useRole()
  const navigate = useNavigate()
  const [reminders, setReminders] = useState([])
  const [eligible, setEligible] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [historyItem, setHistoryItem] = useState(null)
  const [form, setForm] = useState({
    medicineId: '',
    medicineName: '',
    genericName: '',
    pharmacyId: '',
    sourceOrderId: '',
    intervalDays: '',
    dosageInstructions: '',
    consentGiven: false
  })

  const token = userData?.token || localStorage.getItem('token')

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true)
      const headers = { 'Authorization': `Bearer ${token}` }
      const [rRes, eRes] = await Promise.all([
        fetch('/api/refills', { headers }),
        fetch('/api/refills/eligible-purchases', { headers })
      ])
      if (rRes.ok) setReminders(await rRes.json())
      if (eRes.ok) setEligible(await eRes.json())
    } catch (err) {
      console.error('Refill load error:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (token) fetchAll()
  }, [fetchAll, token])

  const handleSelectEligible = (item) => {
    setForm({
      medicineId: item.medicineId,
      medicineName: item.medicineName,
      genericName: item.genericName || '',
      pharmacyId: item.pharmacyId || '',
      sourceOrderId: item.orderId || '',
      intervalDays: '',
      dosageInstructions: '',
      consentGiven: false
    })
    setShowModal(true)
  }

  const handleCreate = async (e) => {
    e.preventDefault()
    if (!form.consentGiven) return alert('Consent is required to schedule reminders.')
    try {
      const res = await fetch('/api/refills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(form)
      })
      const data = await res.json()
      if (res.ok) {
        setShowModal(false)
        fetchAll()
      } else {
        alert(data.message || 'Could not create refill reminder')
      }
    } catch {
      alert('Network error')
    }
  }

  const handleUpdate = async (id, payload) => {
    const res = await fetch(`/api/refills/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(payload)
    })
    if (res.ok) fetchAll()
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this refill reminder?')) return
    const res = await fetch(`/api/refills/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    })
    if (res.ok) fetchAll()
  }

  const handleProcessDue = async () => {
    const res = await fetch('/api/refills/process-due', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` }
    })
    const data = await res.json()
    alert(`Checked due reminders: ${data.processedCount || 0} notification(s) dispatched.`)
    fetchAll()
  }

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">Customer Refill Reminders</h1>
          <p className="page-subtitle">Configure personalized refill timing for regular medications with full privacy & consent controls</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-ghost btn-sm" onClick={handleProcessDue}>
            <span className="material-icons" style={{ fontSize: 16 }}>notifications_active</span> Check Due Now
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => {
            setForm({ medicineId: '', medicineName: '', genericName: '', pharmacyId: '', sourceOrderId: '', intervalDays: '', dosageInstructions: '', consentGiven: false })
            setShowModal(true)
          }}>
            <span className="material-icons" style={{ fontSize: 16 }}>add_alarm</span> New Reminder
          </button>
        </div>
      </div>

      {/* Eligible Previous Purchases */}
      {eligible.length > 0 && (
        <div className="card" style={{ marginBottom: 24 }}>
          <div className="section-header">
            <h3 className="title-md">Eligible Medicines from Your Past Purchases</h3>
            <span className="badge badge-info">{eligible.length} Purchased Item(s)</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
            {eligible.map(item => (
              <div key={item.medicineId} style={{ padding: 12, borderRadius: 10, background: 'var(--surface-low)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem' }}>{item.medicineName}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>
                    Last bought: {new Date(item.lastPurchasedAt).toLocaleDateString()} · {item.pharmacyName}
                  </div>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => handleSelectEligible(item)}>Schedule</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active & Past Reminders */}
      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)', display: 'flex', justifyContent: 'space-between' }}>
          <h3 className="title-md">My Scheduled Refill Reminders</h3>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/subscription')}>Extended Reminders (Premium) →</button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Medicine</th><th>Schedule / Dosage</th><th>Next Reminder</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="5" style={{ textAlign: 'center', padding: 40 }}>Loading reminders...</td></tr>
              ) : reminders.length === 0 ? (
                <tr><td colSpan="5" style={{ textAlign: 'center', padding: 40 }}>No refill reminders configured yet.</td></tr>
              ) : reminders.map(r => (
                <tr key={r._id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{r.medicineName}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>
                      {r.genericName || '—'} {r.validatedBy ? '· Pharmacist Validated' : ''}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>Every {r.intervalDays} day(s)</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>{r.dosageInstructions || 'Customer-configured interval'}</div>
                  </td>
                  <td style={{ fontWeight: 600 }}>{new Date(r.nextReminderDate).toLocaleDateString()}</td>
                  <td>
                    <span className={`badge ${r.status === 'Active' ? 'badge-success' : r.status === 'Paused' ? 'badge-warning' : 'badge-neutral'}`}>
                      {r.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => handleUpdate(r._id, { status: r.status === 'Active' ? 'Paused' : 'Active' })}>
                        {r.status === 'Active' ? 'Pause' : 'Resume'}
                      </button>
                      <form onSubmit={event => {
                        event.preventDefault()
                        handleUpdate(r._id, { intervalDays: Number(new FormData(event.currentTarget).get('interval')) })
                      }}>
                        <label>Days <input name="interval" type="number" min="1" max="365" defaultValue={r.intervalDays} required style={{ width: 56 }} /></label>
                        <button className="btn btn-ghost btn-sm">Update interval</button>
                      </form>
                      <button className="btn btn-ghost btn-sm" onClick={() => handleUpdate(r._id, { snoozeDays: 3 })}>+3d</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => setHistoryItem(r)}>History</button>
                      <button className="btn btn-ghost btn-sm" style={{ color: 'var(--error)' }} onClick={() => handleDelete(r._id)}>Delete</button>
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
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="section-header">
              <h2 className="section-title">Schedule Refill Reminder</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowModal(false)}><span className="material-icons">close</span></button>
            </div>
            <form onSubmit={handleCreate} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="input-group">
                <label className="input-label">Medicine Name</label>
                <select className="input" required value={form.medicineId} onChange={e => handleSelectEligible(eligible.find(item => item.medicineId === e.target.value))}>
                  <option value="" disabled>Choose a completed purchase</option>
                  {eligible.map(item => <option key={item.medicineId} value={item.medicineId}>{item.medicineName} ? {item.pharmacyName}</option>)}
                </select>
              </div>
              <div className="input-group">
                <label className="input-label">Refill Interval (Days — configurable by you or pharmacist)</label>
                <input className="input" type="number" min="1" max="365" required value={form.intervalDays} onChange={e => setForm({ ...form, intervalDays: Number(e.target.value) })} />
              </div>
              <div className="input-group">
                <label className="input-label">Dosage / Regimen Note</label>
                <input className="input" value={form.dosageInstructions} onChange={e => setForm({ ...form, dosageInstructions: e.target.value })} placeholder="e.g. 1 tablet twice daily after meal (30-day supply)" />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={form.consentGiven} onChange={e => setForm({ ...form, consentGiven: e.target.checked })} />
                <span>I consent to receiving refill notifications based on this schedule.</span>
              </label>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Reminder</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyItem && (
        <div className="modal-overlay" onClick={() => setHistoryItem(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="section-header">
              <h2 className="section-title">Reminder History: {historyItem.medicineName}</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setHistoryItem(null)}><span className="material-icons">close</span></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
              {(historyItem.history || []).map((h, i) => (
                <div key={i} style={{ padding: 10, background: 'var(--surface-low)', borderRadius: 8, fontSize: '0.82rem' }}>
                  <div style={{ fontWeight: 700 }}>{h.status} · {new Date(h.triggeredAt).toLocaleString()}</div>
                  <div style={{ color: 'var(--on-surface-variant)' }}>{h.note}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
