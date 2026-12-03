import { useCallback, useState, useEffect } from 'react'
import { useRole } from '../context/RoleContext'

export default function DoctorDashboard() {
  const { role, userData } = useRole()
  const [doctorProfile, setDoctorProfile] = useState(null)
  const [doctorsList, setDoctorsList] = useState([])
  const [appointments, setAppointments] = useState([])
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0])
  const [showWalkInModal, setShowWalkInModal] = useState(false)
  const [walkInForm, setWalkInForm] = useState({ doctorId: '', patientName: '', patientPhone: '', reason: '' })
  const [loading, setLoading] = useState(true)

  const token = userData?.token || localStorage.getItem('token')

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      const headers = { 'Authorization': `Bearer ${token}` }
      if (role === 'doctor') {
        const pRes = await fetch('/api/doctors/me', { headers })
        if (pRes.ok) {
          const p = await pRes.json()
          setDoctorProfile(p)
          setWalkInForm(prev => ({ ...prev, doctorId: p._id }))
        }
      } else {
        const dRes = await fetch('/api/doctors?includeUnverified=true', { headers })
        if (dRes.ok) {
          const docs = await dRes.json()
          setDoctorsList(docs)
          if (docs.length > 0) setWalkInForm(prev => ({ ...prev, doctorId: prev.doctorId || docs[0]._id }))
        }
      }

      const aRes = await fetch(`/api/appointments?date=${selectedDate}`, { headers })
      if (aRes.ok) setAppointments(await aRes.json())
    } catch (err) {
      console.error('Doctor dashboard error:', err)
    } finally {
      setLoading(false)
    }
  }, [role, selectedDate, token])

  useEffect(() => {
    if (token) fetchData()
  }, [selectedDate, role, token, fetchData])

  const handleToggleAvailability = async () => {
    if (!doctorProfile) return
    const res = await fetch(`/api/doctors/${doctorProfile._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ isAvailable: !doctorProfile.isAvailable })
    })
    if (res.ok) setDoctorProfile(await res.json())
  }

  const issuePrescription = async id => {
    const text = window.prompt('Enter the prescription to share with the patient and chamber pharmacist.')
    if (!text?.trim()) return
    try {
      const response = await fetch('/api/appointments/' + id + '/prescription', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ text })
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message)
      setAppointments(previous => previous.map(a => a._id === id ? { ...a, prescription: result.prescription } : a))
    } catch (error) { alert(error.message) }
  }

  const handleStatusUpdate = async (id, status) => {
    const res = await fetch(`/api/appointments/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ status })
    })
    if (res.ok) fetchData()
  }

  const handleSendReminder = async (id) => {
    const res = await fetch(`/api/appointments/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ sendReminder: true })
    })
    if (res.ok) {
      alert('In-app reminder sent to patient!')
      fetchData()
    }
  }

  const handleCreateWalkIn = async (e) => {
    e.preventDefault()
    const res = await fetch('/api/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({
        ...walkInForm,
        appointmentDate: selectedDate,
        bookingType: 'Walk-in'
      })
    })
    const data = await res.json()
    if (res.ok) {
      alert(`Walk-in Queue #${data.queueNumber} issued for ${data.patientName}!`)
      setShowWalkInModal(false)
      setWalkInForm(prev => ({ ...prev, patientName: '', patientPhone: '', reason: '' }))
      fetchData()
    } else {
      alert(data.message || 'Failed to issue walk-in queue')
    }
  }

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">{role === 'doctor' ? 'Doctor Chamber Dashboard & Queue' : 'Chamber Schedule & Walk-In Queue'}</h1>
          <p className="page-subtitle">
            {doctorProfile
              ? `${doctorProfile.name} (${doctorProfile.specialty}) · ${doctorProfile.pharmacy?.name || ''} · Reg #${doctorProfile.registrationNumber}`
              : 'Manage daily appointments and walk-in patient queue'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="date" className="input" style={{ width: 'auto', padding: '7px 12px' }} value={selectedDate} onChange={e => setSelectedDate(e.target.value)} />
          {doctorProfile && (
            <button className={`btn btn-sm ${doctorProfile.isAvailable ? 'btn-secondary' : 'btn-danger'}`} onClick={handleToggleAvailability}>
              {doctorProfile.isAvailable ? 'Available (Click to Pause)' : 'Unavailable'}
            </button>
          )}
          <button className="btn btn-primary btn-sm" onClick={() => setShowWalkInModal(true)}>
            <span className="material-icons" style={{ fontSize: 16 }}>confirmation_number</span> Issue Walk-in Queue #
          </button>
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 24 }}>
        {[
          { label: 'Total Today', val: appointments.length, icon: 'event_note', bg: 'var(--primary-fixed)', ic: 'var(--primary-container)' },
          { label: 'Waiting / Confirmed', val: appointments.filter(a => ['Pending', 'Confirmed'].includes(a.status)).length, icon: 'hourglass_top', bg: 'var(--tertiary-fixed)', ic: 'var(--tertiary-container)' },
          { label: 'In Consultation', val: appointments.filter(a => a.status === 'In Consultation').length, icon: 'medical_services', bg: 'var(--primary-fixed)', ic: 'var(--primary)' },
          { label: 'Completed', val: appointments.filter(a => a.status === 'Completed').length, icon: 'check_circle', bg: 'var(--secondary-fixed)', ic: 'var(--secondary)' },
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
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)' }}>
          <h3 className="title-md">Daily Queue ({selectedDate})</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Queue #</th><th>Patient</th><th>Doctor</th><th>Slot / Type</th><th>Reason</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', padding: 30 }}>Loading queue...</td></tr>
              ) : appointments.length === 0 ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', padding: 40 }}>No appointments scheduled for {selectedDate}.</td></tr>
              ) : appointments.map(a => (
                <tr key={a._id}>
                  <td><span className="badge badge-info">#{a.queueNumber}</span></td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{a.patientName}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--on-surface-variant)' }}>{a.patientPhone || a.customer?.phone || '—'}</div>
                  </td>
                  <td>{a.doctor?.name || 'Doctor'}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{a.slotTime}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>{a.bookingType}</div>
                  </td>
                  <td style={{ fontSize: '0.8rem' }}>{a.reason || '—'}</td>
                  <td>
                    <span className={`badge ${a.status === 'Completed' ? 'badge-success' : a.status === 'Cancelled' || a.status === 'No-Show' ? 'badge-error' : 'badge-warning'}`}>
                      {a.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {a.status === 'Confirmed' && (
                        <button className="btn btn-primary btn-sm" onClick={() => handleStatusUpdate(a._id, 'In Consultation')}>Call Patient</button>
                      )}
                      {a.prescription?.issuedAt && <details><summary>Prescription</summary><p style={{ whiteSpace: 'pre-wrap' }}>{a.prescription.text}</p></details>}
                      {role === 'doctor' && ['In Consultation', 'Completed'].includes(a.status) && !a.prescription?.issuedAt &&
                        <button className="btn btn-ghost btn-sm" onClick={() => issuePrescription(a._id)}>Issue prescription</button>}
                      {a.status === 'In Consultation' && (
                        <button className="btn btn-secondary btn-sm" onClick={() => handleStatusUpdate(a._id, 'Completed')}>Complete</button>
                      )}
                      {a.customer && a.status === 'Confirmed' && (
                        <button className="btn btn-ghost btn-sm" onClick={() => handleSendReminder(a._id)}>Remind</button>
                      )}
                      {['Pending', 'Confirmed'].includes(a.status) && (
                        <button className="btn btn-ghost btn-sm" style={{ color: 'var(--error)' }} onClick={() => handleStatusUpdate(a._id, 'No-Show')}>No-Show</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showWalkInModal && (
        <div className="modal-overlay" onClick={() => setShowWalkInModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="section-header">
              <h2 className="section-title">Issue Walk-In Queue Number</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowWalkInModal(false)}><span className="material-icons">close</span></button>
            </div>
            <form onSubmit={handleCreateWalkIn} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {role !== 'doctor' && (
                <div className="input-group">
                  <label className="input-label">Chamber Doctor</label>
                  <select className="input" required value={walkInForm.doctorId} onChange={e => setWalkInForm({ ...walkInForm, doctorId: e.target.value })}>
                    <option value="">Choose doctor...</option>
                    {doctorsList.map(d => <option key={d._id} value={d._id}>{d.name} ({d.specialty})</option>)}
                  </select>
                </div>
              )}
              <div className="input-group">
                <label className="input-label">Patient Name</label>
                <input className="input" required value={walkInForm.patientName} onChange={e => setWalkInForm({ ...walkInForm, patientName: e.target.value })} />
              </div>
              <div className="input-group">
                <label className="input-label">Phone Number</label>
                <input className="input" value={walkInForm.patientPhone} onChange={e => setWalkInForm({ ...walkInForm, patientPhone: e.target.value })} />
              </div>
              <div className="input-group">
                <label className="input-label">Visit Reason</label>
                <input className="input" value={walkInForm.reason} onChange={e => setWalkInForm({ ...walkInForm, reason: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowWalkInModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Issue Queue Number</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
