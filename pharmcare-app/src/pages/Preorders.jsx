import PrescriptionAttachment from '../components/PrescriptionAttachment'
import { useCallback, useState, useEffect } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useRole } from '../context/RoleContext'

export default function Preorders() {
  const { role, userData } = useRole()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const initialMedId = searchParams.get('medicineId') || ''

  const [preorders, setPreorders] = useState([])
  const [medicines, setMedicines] = useState([])
  const [loading, setLoading] = useState(true)
  const [showCreateModal, setShowCreateModal] = useState(Boolean(initialMedId))
  const [form, setForm] = useState({
    medicineId: initialMedId,
    quantity: 1,
    fulfillmentPreference: 'Pickup',
    deliveryAddress: '',
    notes: '',
    rxFile: null
  })

  const token = userData?.token || localStorage.getItem('token')
  const canVerify = ['pharmacist', 'owner', 'superadmin'].includes(role)

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true)
      const headers = { 'Authorization': `Bearer ${token}` }
      const [pRes, mRes] = await Promise.all([
        fetch('/api/preorders', { headers }),
        fetch('/api/medicines', { headers })
      ])
      if (pRes.ok) setPreorders(await pRes.json())
      if (mRes.ok) {
        const meds = await mRes.json()
        setMedicines(meds)
        if (Array.isArray(meds) && meds.length > 0) {
          const outOfStock = meds.find(m => m.stockQuantity === 0) || meds[0]
          setForm(prev => ({ ...prev, medicineId: prev.medicineId || outOfStock._id }))
        }
      }
    } catch (err) {
      console.error('Preorders load error:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (token) fetchAll()
  }, [fetchAll, token])

  const selectedMed = medicines.find(m => m._id === form.medicineId)

  const handleCreate = async (e) => {
    e.preventDefault()
    if (selectedMed?.requiresPrescription && !form.rxFile) {
      return alert('Please upload a prescription image for prescription-required medicines.')
    }
    try {
      const fd = new FormData()
      fd.append('medicineId', form.medicineId)
      fd.append('quantity', form.quantity)
      fd.append('fulfillmentPreference', form.fulfillmentPreference)
      fd.append('deliveryAddress', form.deliveryAddress)
      fd.append('notes', form.notes)
      if (form.rxFile) fd.append('prescriptionImage', form.rxFile)

      const res = await fetch('/api/preorders', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: fd
      })
      const data = await res.json()
      if (res.ok) {
        setShowCreateModal(false)
        setForm(prev => ({ ...prev, quantity: 1, notes: '', rxFile: null }))
        fetchAll()
        alert(`Preorder submitted (${data.priority} Queue). Linked restock request updated automatically!`)
      } else {
        alert(data.message || 'Could not create preorder')
      }
    } catch {
      alert('Connection error')
    }
  }

  const handleVerifyRx = async (id, action) => {
    const note = prompt(`Note for ${action}:`) || ''
    const res = await fetch(`/api/preorders/${id}/verify`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ action, note })
    })
    if (res.ok) fetchAll()
  }

  const handleConvert = async (id) => {
    const res = await fetch(`/api/preorders/${id}/convert`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` }
    })
    const data = await res.json()
    if (res.ok) {
      alert('Preorder confirmed and converted to an Order!')
      fetchAll()
      if (role === 'customer') navigate('/orders')
    } else {
      alert(data.message || 'Could not convert preorder')
    }
  }

  const handleCancel = async (id) => {
    if (!window.confirm('Cancel this preorder reservation?')) return
    const res = await fetch(`/api/preorders/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    })
    if (res.ok) fetchAll()
  }

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">Medicine Preorders & Reservations</h1>
          <p className="page-subtitle">Reserve out-of-stock or incoming medicines with deduplicated supplier procurement & priority allocation</p>
        </div>
        {role === 'customer' && (
          <button className="btn btn-primary btn-sm" onClick={() => setShowCreateModal(true)}>
            <span className="material-icons" style={{ fontSize: 16 }}>bookmark_add</span> New Preorder
          </button>
        )}
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Medicine</th><th>Pharmacy</th><th>Qty / Priority</th><th>Rx Status</th><th>Restock Link</th><th>Status / Expiry</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', padding: 30 }}>Loading preorders...</td></tr>
              ) : preorders.length === 0 ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', padding: 40 }}>No preorders found.</td></tr>
              ) : preorders.map(po => (
                <tr key={po._id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{po.medicineName}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--on-surface-variant)' }}>
                      {po.customer?.name ? `Customer: ${po.customer.name}` : po.genericName}
                    </div>
                  </td>
                  <td>{po.pharmacy?.name || 'Pharmacy'}</td>
                  <td>
                    <div style={{ fontWeight: 700 }}>×{po.quantity} ({po.fulfillmentPreference})</div>
                    <span className={`badge ${po.priority === 'Priority' ? 'badge-warning' : 'badge-neutral'}`}>{po.priority}</span>
                  </td>
                  <td>
                    <span className={`badge ${po.prescriptionStatus === 'Verified' || po.prescriptionStatus === 'Not Required' ? 'badge-success' : po.prescriptionStatus === 'Rejected' ? 'badge-error' : 'badge-warning'}`}>
                      {po.prescriptionStatus}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.78rem' }}>
                    {po.expectedAvailabilityDate && <div>Expected {new Date(po.expectedAvailabilityDate).toLocaleDateString()}</div>}
                    {po.linkedRestockOrder ? (
                      <span>PO {po.linkedRestockOrder.status}</span>
                    ) : 'Pending Rx / Stock'}
                  </td>
                  <td>
                    <span className={`badge ${po.status === 'Stock Arrived - Reserved' || po.status === 'Converted to Order' ? 'badge-success' : po.status === 'Expired' || po.status === 'Cancelled' ? 'badge-error' : 'badge-info'}`}>
                      {po.status}
                    </span>
                    {po.reservedUntil && po.status === 'Stock Arrived - Reserved' && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--on-surface-variant)', marginTop: 3 }}>
                        Hold until {new Date(po.reservedUntil).toLocaleString()}
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {canVerify && po.status === 'Pending Verification' && (
                        <>
                          <details><summary>View prescription</summary><PrescriptionAttachment source={po.prescriptionImage} /></details>
                          <button disabled={!po.prescriptionImage} className="btn btn-primary btn-sm" onClick={() => handleVerifyRx(po._id, 'Approve')}>Approve Rx</button>
                          <button className="btn btn-danger btn-sm" onClick={() => handleVerifyRx(po._id, 'Reject')}>Reject</button>
                        </>
                      )}
                      {po.status === 'Stock Arrived - Reserved' && (
                        <button className="btn btn-secondary btn-sm" onClick={() => handleConvert(po._id)}>Confirm Order</button>
                      )}
                      {['Pending Verification', 'Awaiting Stock', 'Stock Arrived - Reserved'].includes(po.status) && (
                        <button className="btn btn-ghost btn-sm" style={{ color: 'var(--error)' }} onClick={() => handleCancel(po._id)}>Cancel</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 500 }}>
            <div className="section-header">
              <h2 className="section-title">Preorder / Reserve Medicine</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowCreateModal(false)}><span className="material-icons">close</span></button>
            </div>
            <form onSubmit={handleCreate} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="input-group">
                <label className="input-label">Select Medicine & Pharmacy Branch</label>
                <select className="input" required value={form.medicineId} onChange={e => setForm({ ...form, medicineId: e.target.value })}>
                  <option value="">Choose medicine...</option>
                  {medicines.map(m => (
                    <option key={m._id} value={m._id}>
                      {m.name} ({m.pharmacy?.name || 'Branch'}) — Stock: {m.stockQuantity} {m.requiresPrescription ? '[Rx]' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid-2">
                <div className="input-group">
                  <label className="input-label">Quantity</label>
                  <input className="input" type="number" min="1" required value={form.quantity} onChange={e => setForm({ ...form, quantity: Number(e.target.value) })} />
                </div>
                <div className="input-group">
                  <label className="input-label">Fulfillment</label>
                  <select className="input" value={form.fulfillmentPreference} onChange={e => setForm({ ...form, fulfillmentPreference: e.target.value })}>
                    <option value="Pickup">Pharmacy Pickup</option>
                    <option value="Delivery">Home Delivery</option>
                  </select>
                </div>
              </div>
              {form.fulfillmentPreference === 'Delivery' && (
                <div className="input-group">
                  <label className="input-label">Delivery Address</label>
                  <input className="input" value={form.deliveryAddress} onChange={e => setForm({ ...form, deliveryAddress: e.target.value })} placeholder="Enter delivery address" />
                </div>
              )}
              {selectedMed?.requiresPrescription && (
                <div className="input-group">
                  <label className="input-label" style={{ color: 'var(--error)' }}>Prescription Upload Required *</label>
                  <input type="file" accept="image/*,application/pdf" required onChange={e => setForm({ ...form, rxFile: e.target.files?.[0] || null })} />
                </div>
              )}
              <div className="input-group">
                <label className="input-label">Notes</label>
                <input className="input" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Optional instructions" />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowCreateModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Submit Preorder</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
