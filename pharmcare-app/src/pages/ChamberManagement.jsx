import { useCallback, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '../context/RoleContext'

const ALL_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export default function ChamberManagement() {
  const { userData } = useRole()
  const navigate = useNavigate()
  const [doctors, setDoctors] = useState([])
  const [loading, setLoading] = useState(true)
  const [entitlementError, setEntitlementError] = useState(null)
  const [showModal, setShowModal] = useState(false)
  const [form, setForm] = useState({
    _id: null,
    name: '',
    email: '',
    specialty: '',
    qualifications: '',
    registrationNumber: '',
    chamberLocation: '',
    visitingDays: ['Saturday', 'Monday', 'Wednesday'],
    visitingHours: { start: '17:00', end: '21:00' },
    slotDurationMinutes: 15,
    consultationFee: 500,
    phone: '',
    bio: ''
  })

  const token = userData?.token || localStorage.getItem('token')

  const fetchDoctors = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/doctors?includeUnverified=true', {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (res.ok) setDoctors(await res.json())
    } catch (err) {
      console.error('Fetch chamber doctors error:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (token) fetchDoctors()
  }, [fetchDoctors, token])

  const handleToggleDay = (day) => {
    setForm(prev => ({
      ...prev,
      visitingDays: prev.visitingDays.includes(day)
        ? prev.visitingDays.filter(d => d !== day)
        : [...prev.visitingDays, day]
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setEntitlementError(null)
    const isEdit = !!form._id
    const url = isEdit ? `/api/doctors/${form._id}` : '/api/doctors'
    const method = isEdit ? 'PATCH' : 'POST'
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(form)
    })
    const data = await res.json()
    if (res.status === 403 && data.code) {
      setShowModal(false)
      setEntitlementError(data)
      return
    }
    if (res.ok) {
      setShowModal(false)
      fetchDoctors()
    } else {
      alert(data.message || 'Could not save doctor profile')
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Remove this doctor from your chamber?')) return
    const res = await fetch(`/api/doctors/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    })
    if (res.ok) fetchDoctors()
  }

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">Pharmacy Chamber Doctor Management</h1>
          <p className="page-subtitle">List and manage doctors practicing at your branch chamber (registration verified by Super Admin)</p>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => {
          setForm({
            _id: null, name: '', email: '', specialty: '', qualifications: '', registrationNumber: '',
            chamberLocation: '', visitingDays: ['Saturday', 'Monday', 'Wednesday'],
            visitingHours: { start: '17:00', end: '21:00' }, slotDurationMinutes: 15, consultationFee: 500, phone: '', bio: ''
          })
          setShowModal(true)
        }}>
          <span className="material-icons" style={{ fontSize: 16 }}>person_add</span> Add Chamber Doctor
        </button>
      </div>

      {entitlementError && (
        <div className="card" style={{ marginBottom: 20, background: 'var(--error-container)', borderLeft: '4px solid var(--error)' }}>
          <div style={{ fontWeight: 700, color: 'var(--error)' }}>{entitlementError.message}</div>
          <button className="btn btn-primary btn-sm" style={{ marginTop: 10 }} onClick={() => navigate('/pharmacy-subscription')}>
            Upgrade Subscription
          </button>
        </div>
      )}

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Doctor</th><th>Specialty & Reg #</th><th>Chamber Schedule</th><th>Fee</th><th>Verification</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: 30 }}>Loading chamber doctors...</td></tr>
              ) : doctors.length === 0 ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: 40 }}>No doctors added to your branch chamber yet.</td></tr>
              ) : doctors.map(d => (
                <tr key={d._id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{d.name}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>{d.qualifications}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{d.specialty}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>Reg: {d.registrationNumber}</div>
                  </td>
                  <td style={{ fontSize: '0.8rem' }}>
                    <div>{d.visitingDays?.join(', ')}</div>
                    <div style={{ color: 'var(--on-surface-variant)' }}>{d.visitingHours?.start}–{d.visitingHours?.end} ({d.slotDurationMinutes}m slots)</div>
                  </td>
                  <td style={{ fontWeight: 700 }}>৳{d.consultationFee}</td>
                  <td>
                    <span className={`badge ${d.verificationStatus === 'Verified' ? 'badge-success' : d.verificationStatus === 'Pending' ? 'badge-warning' : 'badge-error'}`}>
                      {d.verificationStatus}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => { setForm({ ...d, email: d.user?.email || '' }); setShowModal(true) }}>Edit</button>
                      <button className="btn btn-ghost btn-sm" style={{ color: 'var(--error)' }} onClick={() => handleDelete(d._id)}>Remove</button>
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
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 560, maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="section-header">
              <h2 className="section-title">{form._id ? 'Edit Chamber Doctor' : 'Add Chamber Doctor'}</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowModal(false)}><span className="material-icons">close</span></button>
            </div>
            <form onSubmit={handleSubmit} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="grid-2">
                <div className="input-group">
                  <label className="input-label">Doctor Full Name</label>
                  <input className="input" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Dr. Farhana Yasmin" />
                </div>
                {!form._id && (
                  <div className="input-group">
                    <label className="input-label">Doctor Login Email (optional, creates Doctor login)</label>
                    <input className="input" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="doctor@spmis.com" />
                    <label>Initial password for a new doctor account<input className="input" type="password" minLength={8} autoComplete="new-password" value={form.password || ''} onChange={e => setForm({ ...form, password: e.target.value })} /></label>
                  </div>
                )}
              </div>
              <div className="grid-2">
                <div className="input-group">
                  <label className="input-label">Specialty</label>
                  <input className="input" required value={form.specialty} onChange={e => setForm({ ...form, specialty: e.target.value })} placeholder="Medicine / Cardiology" />
                </div>
                <div className="input-group">
                  <label className="input-label">Registration Number (BMDC)</label>
                  <input className="input" required value={form.registrationNumber} onChange={e => setForm({ ...form, registrationNumber: e.target.value })} placeholder="A-45892" />
                </div>
              </div>
              <div className="grid-2">
                <div className="input-group">
                  <label className="input-label">Qualifications</label>
                  <input className="input" required value={form.qualifications} onChange={e => setForm({ ...form, qualifications: e.target.value })} placeholder="MBBS, FCPS (Medicine)" />
                </div>
                <div className="input-group">
                  <label className="input-label">Consultation Fee (৳)</label>
                  <input className="input" type="number" min="0" required value={form.consultationFee} onChange={e => setForm({ ...form, consultationFee: Number(e.target.value) })} />
                </div>
              </div>
              <div className="grid-3">
                <div className="input-group">
                  <label className="input-label">Start Hour</label>
                  <input className="input" type="time" value={form.visitingHours?.start || '17:00'} onChange={e => setForm({ ...form, visitingHours: { ...form.visitingHours, start: e.target.value } })} />
                </div>
                <div className="input-group">
                  <label className="input-label">End Hour</label>
                  <input className="input" type="time" value={form.visitingHours?.end || '21:00'} onChange={e => setForm({ ...form, visitingHours: { ...form.visitingHours, end: e.target.value } })} />
                </div>
                <div className="input-group">
                  <label className="input-label">Slot (min)</label>
                  <input className="input" type="number" min="5" max="60" value={form.slotDurationMinutes} onChange={e => setForm({ ...form, slotDurationMinutes: Number(e.target.value) })} />
                </div>
              </div>
              <div>
                <label className="input-label">Visiting Days</label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  {ALL_DAYS.map(day => (
                    <button key={day} type="button"
                      className={`badge ${form.visitingDays?.includes(day) ? 'badge-info' : 'badge-neutral'}`}
                      style={{ cursor: 'pointer', padding: '5px 10px' }}
                      onClick={() => handleToggleDay(day)}
                    >
                      {day.slice(0, 3)}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Doctor</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
