import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '../context/RoleContext'

const DAYS = ['All', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export default function DoctorDirectory() {
  const { userData } = useRole()
  const navigate = useNavigate()
  const [doctors, setDoctors] = useState([])
  const [pharmacies, setPharmacies] = useState([])
  const [search, setSearch] = useState('')
  const [specialty, setSpecialty] = useState('All')
  const [pharmacyFilter, setPharmacyFilter] = useState('All')
  const [dayFilter, setDayFilter] = useState('All')
  const [loading, setLoading] = useState(true)
  const [selectedDoctor, setSelectedDoctor] = useState(null)

  const token = userData?.token || localStorage.getItem('token')

  useEffect(() => {
    const fetchMeta = async () => {
      if (!token) return
      const res = await fetch('/api/pharmacies', { headers: { 'Authorization': `Bearer ${token}` } })
      if (res.ok) setPharmacies(await res.json())
    }
    fetchMeta()
  }, [token])

  useEffect(() => {
    const fetchDoctors = async () => {
      if (!token) return
      try {
        setLoading(true)
        const params = new URLSearchParams()
        if (search.trim()) params.set('search', search.trim())
        if (specialty !== 'All') params.set('specialty', specialty)
        if (pharmacyFilter !== 'All') params.set('pharmacy', pharmacyFilter)
        if (dayFilter !== 'All') params.set('day', dayFilter)
        const res = await fetch(`/api/doctors?${params.toString()}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
        if (res.ok) setDoctors(await res.json())
      } catch (err) {
        console.error('Doctors fetch error:', err)
      } finally {
        setLoading(false)
      }
    }
    fetchDoctors()
  }, [search, specialty, pharmacyFilter, dayFilter, token])

  const specialties = ['All', ...Array.from(new Set(doctors.map(d => d.specialty).filter(Boolean))).sort()]

  return (
    <div className="fade-up">
      <div className="page-header">
        <h1 className="page-title">Pharmacy Chamber Doctor Directory</h1>
        <p className="page-subtitle">Browse verified doctors practicing at SPMIS pharmacy chambers, filter by specialty, branch, or visiting day</p>
      </div>

      <div className="card" style={{ marginBottom: 24, display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 12 }}>
        <div className="input-icon-wrap">
          <span className="material-icons icon">search</span>
          <input className="input" placeholder="Search doctor name, specialty, qualifications…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="input" value={specialty} onChange={e => setSpecialty(e.target.value)}>
          {specialties.map(s => <option key={s} value={s}>{s === 'All' ? 'All Specialties' : s}</option>)}
        </select>
        <select className="input" value={pharmacyFilter} onChange={e => setPharmacyFilter(e.target.value)}>
          <option value="All">All Pharmacies</option>
          {pharmacies.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
        </select>
        <select className="input" value={dayFilter} onChange={e => setDayFilter(e.target.value)}>
          {DAYS.map(d => <option key={d} value={d}>{d === 'All' ? 'Any Visiting Day' : d}</option>)}
        </select>
      </div>

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center' }}>Loading verified chamber doctors...</div>
      ) : doctors.length === 0 ? (
        <div className="card text-center" style={{ padding: 48 }}>
          <span className="material-icons" style={{ fontSize: 48, color: 'var(--outline)' }}>medical_services</span>
          <p style={{ marginTop: 12 }}>No verified doctors match your current filters.</p>
        </div>
      ) : (
        <div className="grid-3">
          {doctors.map(doc => (
            <div key={doc._id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--primary-fixed)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <span className="material-icons" style={{ color: 'var(--primary-container)', fontSize: 26 }}>medical_information</span>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 800, fontSize: '1rem' }}>{doc.name}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--primary-container)', fontWeight: 600 }}>{doc.specialty}</div>
                </div>
                <span className="badge badge-success">Verified</span>
              </div>

              <div style={{ fontSize: '0.8rem', color: 'var(--on-surface-variant)' }}>
                <div><strong>Qualifications:</strong> {doc.qualifications}</div>
                <div><strong>Reg #:</strong> {doc.registrationNumber}</div>
                <div><strong>Chamber:</strong> {doc.pharmacy?.name || doc.chamberLocation}</div>
                <div><strong>Schedule:</strong> {doc.visitingDays?.join(', ')} ({doc.visitingHours?.start}–{doc.visitingHours?.end})</div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 8, borderTop: '1px solid var(--surface-high)' }}>
                <div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--on-surface-variant)' }}>Consultation Fee</div>
                  <div style={{ fontWeight: 800, fontSize: '1.1rem', color: 'var(--primary-container)' }}>৳{doc.consultationFee}</div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => setSelectedDoctor(doc)}>Profile</button>
                  <button className="btn btn-primary btn-sm" disabled={!doc.isAvailable} onClick={() => navigate(`/appointments?doctorId=${doc._id}`)}>
                    {doc.isAvailable ? 'Book Slot' : 'Unavailable'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedDoctor && (
        <div className="modal-overlay" onClick={() => setSelectedDoctor(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="section-header">
              <h2 className="section-title">{selectedDoctor.name}</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setSelectedDoctor(null)}><span className="material-icons">close</span></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12, fontSize: '0.875rem' }}>
              <div><strong>Specialty:</strong> {selectedDoctor.specialty}</div>
              <div><strong>Qualifications:</strong> {selectedDoctor.qualifications}</div>
              <div><strong>BMDC Registration #:</strong> {selectedDoctor.registrationNumber} (Verified)</div>
              <div><strong>Pharmacy Chamber:</strong> {selectedDoctor.pharmacy?.name} — {selectedDoctor.pharmacy?.address || selectedDoctor.chamberLocation}</div>
              <div><strong>Visiting Days:</strong> {selectedDoctor.visitingDays?.join(', ')}</div>
              <div><strong>Visiting Hours:</strong> {selectedDoctor.visitingHours?.start} to {selectedDoctor.visitingHours?.end} ({selectedDoctor.slotDurationMinutes} min/slot)</div>
              <div><strong>Consultation Fee:</strong> ৳{selectedDoctor.consultationFee}</div>
              {selectedDoctor.bio && <p style={{ color: 'var(--on-surface-variant)' }}>{selectedDoctor.bio}</p>}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button className="btn btn-ghost" onClick={() => setSelectedDoctor(null)}>Close</button>
              <button className="btn btn-primary" onClick={() => navigate(`/appointments?doctorId=${selectedDoctor._id}`)}>Book Appointment</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
