import { useCallback, useState, useEffect } from 'react'
import { useRole } from '../context/RoleContext'

export default function SuperAdminDoctors() {
  const { userData } = useRole()
  const [doctors, setDoctors] = useState([])
  const [loading, setLoading] = useState(true)

  const token = userData?.token || localStorage.getItem('token')

  const fetchDoctors = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/doctors?includeUnverified=true', {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (res.ok) setDoctors(await res.json())
    } catch (err) {
      console.error('Admin doctors load error:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (token) fetchDoctors()
  }, [fetchDoctors, token])

  const handleVerify = async (id, status) => {
    const verificationNote = prompt(`Verification note for marking ${status}:`) || ''
    const res = await fetch(`/api/doctors/${id}/verify`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ status, verificationNote })
    })
    if (res.ok) fetchDoctors()
  }

  return (
    <div className="fade-up">
      <div className="page-header">
        <h1 className="page-title">Doctor Registration Verification</h1>
        <p className="page-subtitle">Verify medical registration numbers before chamber doctor listings go live to customers</p>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Doctor</th><th>Pharmacy Chamber</th><th>Specialty / Qualifications</th><th>Registration #</th><th>Status</th><th>Decision</th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: 30 }}>Loading doctor profiles...</td></tr>
              ) : doctors.length === 0 ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: 40 }}>No doctor profiles submitted yet.</td></tr>
              ) : doctors.map(d => (
                <tr key={d._id}>
                  <td style={{ fontWeight: 700 }}>{d.name}</td>
                  <td>{d.pharmacy?.name || '—'}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{d.specialty}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>{d.qualifications}</div>
                  </td>
                  <td><code>{d.registrationNumber}</code></td>
                  <td>
                    <span className={`badge ${d.verificationStatus === 'Verified' ? 'badge-success' : d.verificationStatus === 'Pending' ? 'badge-warning' : 'badge-error'}`}>
                      {d.verificationStatus}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-primary btn-sm" onClick={() => handleVerify(d._id, 'Verified')}>Verify</button>
                      <button className="btn btn-danger btn-sm" onClick={() => handleVerify(d._id, 'Rejected')}>Reject</button>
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
