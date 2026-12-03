import { useCallback, useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useRole } from '../context/RoleContext'

export default function DoctorAppointments() {
  const { userData } = useRole()
  const [searchParams] = useSearchParams()
  const initialDoctorId = searchParams.get('doctorId') || ''

  const [doctors, setDoctors] = useState([])
  const [appointments, setAppointments] = useState([])
  const [selectedDoctorId, setSelectedDoctorId] = useState(initialDoctorId)
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0])
  const [slotsData, setSlotsData] = useState(null)
  const [selectedSlot, setSelectedSlot] = useState('')
  const [reason, setReason] = useState('')
  const [rescheduleTarget, setRescheduleTarget] = useState(null)
  const [loading, setLoading] = useState(true)

  const token = userData?.token || localStorage.getItem('token')

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true)
      const headers = { 'Authorization': `Bearer ${token}` }
      const [dRes, aRes] = await Promise.all([
        fetch('/api/doctors', { headers }),
        fetch('/api/appointments', { headers })
      ])
      if (dRes.ok) {
        const docs = await dRes.json()
        setDoctors(docs)
        if (docs.length > 0) setSelectedDoctorId(current => current || docs[0]._id)
      }
      if (aRes.ok) setAppointments(await aRes.json())
    } catch (err) {
      console.error('Appointments fetch error:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (token) fetchAll()
  }, [fetchAll, token])

  useEffect(() => {
    if (!token || !selectedDoctorId || !selectedDate) return
    setSelectedSlot('')
    fetch(`/api/appointments/slots?doctorId=${selectedDoctorId}&date=${selectedDate}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(r => r.ok ? r.json() : null)
      .then(d => setSlotsData(d))
      .catch(() => setSlotsData(null))
  }, [selectedDoctorId, selectedDate, token])

  const handleBook = async (e) => {
    e.preventDefault()
    if (!selectedSlot) return alert('Please select an available slot')
    if (rescheduleTarget) {
      const res = await fetch(`/api/appointments/${rescheduleTarget._id}/reschedule`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ appointmentDate: selectedDate, slotTime: selectedSlot })
      })
      const data = await res.json()
      if (res.ok) {
        alert('Appointment rescheduled!')
        setRescheduleTarget(null)
        fetchAll()
      } else {
        alert(data.message || 'Reschedule failed')
      }
      return
    }

    const res = await fetch('/api/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({
        doctorId: selectedDoctorId,
        appointmentDate: selectedDate,
        slotTime: selectedSlot,
        reason
      })
    })
    const data = await res.json()
    if (res.ok) {
      alert(`Appointment confirmed! Queue #${data.queueNumber} at ${data.slotTime}.`)
      setReason('')
      setSelectedSlot('')
      fetchAll()
      // Refresh slots
      const slotRes = await fetch(`/api/appointments/slots?doctorId=${selectedDoctorId}&date=${selectedDate}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (slotRes.ok) setSlotsData(await slotRes.json())
    } else {
      alert(data.message || 'Booking failed')
    }
  }

  const handleCancel = async (id) => {
    if (!window.confirm('Cancel this appointment?')) return
    const res = await fetch(`/api/appointments/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ status: 'Cancelled' })
    })
    if (res.ok) fetchAll()
  }

  return (
    <div className="fade-up">
      <div className="page-header">
        <h1 className="page-title">Doctor Appointment Booking</h1>
        <p className="page-subtitle">Real-time chamber slot availability with duplicate-booking protection, rescheduling & queue tracking</p>
      </div>

      <div className="grid-2" style={{ gap: 24, marginBottom: 24, alignItems: 'start' }}>
        {/* Booking / Reschedule Form */}
        <div className="card">
          <div className="section-header">
            <h3 className="title-md">{rescheduleTarget ? `Reschedule Queue #${rescheduleTarget.queueNumber}` : 'Book a Chamber Slot'}</h3>
            {rescheduleTarget && (
              <button className="btn btn-ghost btn-sm" onClick={() => setRescheduleTarget(null)}>Cancel Reschedule</button>
            )}
          </div>
          <form onSubmit={handleBook} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="input-group">
              <label className="input-label">Select Verified Doctor</label>
              <select className="input" value={selectedDoctorId} disabled={!!rescheduleTarget} onChange={e => setSelectedDoctorId(e.target.value)}>
                <option value="">Choose doctor...</option>
                {doctors.map(d => (
                  <option key={d._id} value={d._id}>{d.name} — {d.specialty} ({d.pharmacy?.name}) · ৳{d.consultationFee}</option>
                ))}
              </select>
            </div>
            <div className="input-group">
              <label className="input-label">Appointment Date</label>
              <input className="input" type="date" min={new Date().toISOString().split('T')[0]} value={selectedDate} onChange={e => setSelectedDate(e.target.value)} />
            </div>

            <div>
              <label className="input-label">Available Time Slots ({slotsData?.dayName || ''})</label>
              {!slotsData ? (
                <div style={{ padding: 12, fontSize: '0.82rem', color: 'var(--on-surface-variant)' }}>Select a doctor and date to load slots.</div>
              ) : !slotsData.isAvailable ? (
                <div style={{ padding: 12, background: 'var(--tertiary-fixed)', borderRadius: 8, fontSize: '0.82rem', color: 'var(--tertiary-container)' }}>
                  {slotsData.reason}
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                  {slotsData.slots.map(s => (
                    <button
                      key={s.time}
                      type="button"
                      disabled={!s.available}
                      onClick={() => setSelectedSlot(s.time)}
                      className={`btn btn-sm ${selectedSlot === s.time ? 'btn-primary' : 'btn-ghost'}`}
                      style={{
                        border: selectedSlot === s.time ? 'none' : '1px solid var(--outline-variant)',
                        opacity: s.available ? 1 : 0.4,
                        textDecoration: s.available ? 'none' : 'line-through'
                      }}
                    >
                      {s.time}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!rescheduleTarget && (
              <div className="input-group">
                <label className="input-label">Visit Reason / Symptoms (optional)</label>
                <input className="input" placeholder="e.g. Follow-up blood pressure check" value={reason} onChange={e => setReason(e.target.value)} />
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={!selectedSlot}>
              {rescheduleTarget ? 'Confirm Reschedule' : 'Confirm Appointment Slot'}
            </button>
          </form>
        </div>

        {/* My Appointments */}
        <div className="card" style={{ padding: 0 }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)' }}>
            <h3 className="title-md">My Appointments ({appointments.length})</h3>
          </div>
          {loading ? (
            <div style={{ padding: 30, textAlign: 'center' }}>Loading appointments...</div>
          ) : appointments.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--on-surface-variant)' }}>No appointments booked yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {appointments.map(a => (
                <div key={a._id} style={{ padding: '14px 20px', borderBottom: '1px solid rgba(196,197,213,0.3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontWeight: 700 }}>{a.doctor?.name || 'Doctor'}</span>
                      <span className="badge badge-info">Queue #{a.queueNumber}</span>
                      <span className={`badge ${a.status === 'Confirmed' ? 'badge-success' : a.status === 'Cancelled' ? 'badge-error' : 'badge-warning'}`}>{a.status}</span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--on-surface-variant)', marginTop: 4 }}>
                      {a.appointmentDate} at {a.slotTime} · {a.pharmacy?.name || 'Chamber'}
                    </div>
                  </div>
                  {a.prescription?.issuedAt && <details><summary>View prescription</summary><p style={{ whiteSpace: 'pre-wrap' }}>{a.prescription.text}</p></details>}
                  {['Pending', 'Confirmed'].includes(a.status) && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => {
                        setRescheduleTarget(a)
                        setSelectedDoctorId(a.doctor?._id || a.doctor)
                        setSelectedDate(a.appointmentDate)
                      }}>Reschedule</button>
                      <button className="btn btn-ghost btn-sm" style={{ color: 'var(--error)' }} onClick={() => handleCancel(a._id)}>Cancel</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
