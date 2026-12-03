import { useCallback, useState, useEffect } from 'react'
import { exportToCSV } from '../utils/csvExport'
import { useRole } from '../context/RoleContext'

export default function SupplierManagement() {
  const { userData } = useRole()
  const [suppliers, setSuppliers] = useState([])
  const [medicines, setMedicines] = useState([])
  const [restockOrders, setRestockOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [showRestockModal, setShowRestockModal] = useState(false)
  const [restockForm, setRestockForm] = useState({ supplier: '', medicine: '', quantity: 50, notes: '' })
  const [formData, setFormData] = useState({
    name: '', email: '', phone: '', role: 'Supplier', password: 'temp123'
  })

  const token = userData?.token || localStorage.getItem('token')

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true)
      const headers = { 'Authorization': `Bearer ${token}` }
      const [uRes, mRes, rRes] = await Promise.all([
        fetch('/api/users', { headers }),
        fetch('/api/medicines', { headers }),
        fetch('/api/suppliers/pharmacy-orders', { headers })
      ])
      const uData = await uRes.json()
      const suppliersOnly = Array.isArray(uData) ? uData.filter(u => u.role === 'Supplier') : []
      setSuppliers(suppliersOnly)
      if (suppliersOnly.length > 0) {
        setRestockForm(prev => ({ ...prev, supplier: prev.supplier || suppliersOnly[0]._id }))
      }
      if (mRes.ok) {
        const mData = await mRes.json()
        setMedicines(Array.isArray(mData) ? mData : [])
        if (Array.isArray(mData) && mData.length > 0) {
          setRestockForm(prev => ({ ...prev, medicine: prev.medicine || mData[0]._id }))
        }
      }
      if (rRes.ok) {
        const rData = await rRes.json()
        setRestockOrders(Array.isArray(rData) ? rData : [])
      }
    } catch (err) {
      console.error('Failed to fetch suppliers', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  const handleRequestRestock = async (e) => {
    e.preventDefault()
    try {
      const res = await fetch('/api/suppliers/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          supplier: restockForm.supplier,
          items: [{ medicine: restockForm.medicine, quantity: Number(restockForm.quantity) }],
          notes: restockForm.notes
        })
      })
      const data = await res.json()
      if (res.ok) {
        setShowRestockModal(false)
        setRestockForm(prev => ({ ...prev, quantity: 50, notes: '' }))
        fetchAll()
        alert('Restock request submitted to supplier!')
      } else {
        alert(data.message || 'Failed to send restock request')
      }
    } catch {
      alert('Connection error')
    }
  }

  const handleExport = () => {
    const headers = ['Company', 'Email', 'Phone', 'Status']
    const exportData = filtered.map(s => ({
      company: s.name,
      email: s.email,
      phone: s.phone || '',
      status: s.isApproved ? 'Verified' : 'Pending'
    }))
    exportToCSV(exportData, 'SuppliersReport', headers)
  }

  const handleAddSupplier = async (e) => {
    e.preventDefault()
    try {
      const isEdit = !!formData._id
      const url = isEdit ? `/api/users/${formData._id}` : '/api/auth/register'
      const method = isEdit ? 'PATCH' : 'POST'

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ ...formData, password: isEdit ? undefined : 'temp123', isApproved: true })
      })
      if (res.ok) {
        setShowModal(false)
        fetchAll()
        setFormData({ name: '', email: '', phone: '', role: 'Supplier', password: 'temp123' })
        alert(`Supplier ${isEdit ? 'updated' : 'registered'} successfully!`)
      } else {
        const err = await res.json()
        alert(err.message || 'Error saving supplier')
      }
    } catch {
      alert('Error connecting to server')
    }
  }

  const handleEdit = (s) => {
    setFormData({
      _id: s._id,
      name: s.name,
      email: s.email,
      phone: s.phone || '',
      role: 'Supplier'
    })
    setShowModal(true)
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Remove this supplier?')) return
    try {
      const res = await fetch(`/api/users/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (res.ok) fetchAll()
      else alert('Failed to delete supplier')
    } catch { alert('Connection error') }
  }

  const filtered = suppliers.filter(s => s.name.toLowerCase().includes(search.toLowerCase()) || s.email.toLowerCase().includes(search.toLowerCase()))

  return (
    <>
      <div className="fade-up">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 10 }}>
          <div className="page-header" style={{ marginBottom: 0 }}>
            <h1 className="page-title">Supplier & Procurement Management</h1>
            <p className="page-subtitle">{suppliers.length} registered partners · {restockOrders.length} branch restock POs</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-secondary" onClick={() => setShowRestockModal(true)}>
              <span className="material-icons" style={{ fontSize: 18 }}>add_shopping_cart</span> Request Restock
            </button>
            <button className="btn btn-ghost" onClick={handleExport}>
              <span className="material-icons" style={{ fontSize: 18 }}>download</span> Export CSV
            </button>
            <button className="btn btn-primary" onClick={() => {
              setFormData({ name: '', email: '', phone: '', role: 'Supplier', password: 'temp123' })
              setShowModal(true)
            }}>
              <span className="material-icons" style={{ fontSize: 18 }}>add_business</span> Add Supplier
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <div className="input-icon-wrap">
            <span className="material-icons icon">search</span>
            <input className="input" placeholder="Search suppliers by name or email…" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>

        <div className="card" style={{ padding: 0, marginBottom: 24 }}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Supplier</th><th>Email</th><th>Contact</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="5" style={{ textAlign: 'center', padding: 30 }}>Loading suppliers...</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan="5" style={{ textAlign: 'center', padding: 40 }}>No suppliers found.</td></tr>
                ) : filtered.map(s => (
                  <tr key={s._id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--primary-fixed)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <span className="material-icons" style={{ color: 'var(--primary-container)', fontSize: 20 }}>business</span>
                        </div>
                        <div style={{ fontWeight: 700 }}>{s.name}</div>
                      </div>
                    </td>
                    <td>{s.email}</td>
                    <td>{s.phone || '—'}</td>
                    <td><span className={`badge ${s.isApproved ? 'badge-success' : 'badge-warning'}`}>{s.isApproved ? 'Verified' : 'Pending'}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => handleEdit(s)}>
                          <span className="material-icons" style={{ fontSize: 18 }}>edit</span>
                        </button>
                        <button className="btn btn-ghost btn-sm" style={{ color: 'var(--error)' }} onClick={() => handleDelete(s._id)}>
                          <span className="material-icons" style={{ fontSize: 18 }}>delete_sweep</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Branch Outgoing Restock Purchase Orders */}
        <div className="card" style={{ padding: 0 }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)' }}>
            <h3 className="title-md">Branch Restock Purchase Orders</h3>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>PO ID</th><th>Supplier</th><th>Items</th><th>Source</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody>
                {restockOrders.length === 0 ? (
                  <tr><td colSpan="6" style={{ textAlign: 'center', padding: 30 }}>No restock requests submitted yet.</td></tr>
                ) : restockOrders.map(ro => (
                  <tr key={ro._id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>PO-{String(ro._id).slice(-6).toUpperCase()}</td>
                    <td>{ro.supplier?.name || 'Supplier'}</td>
                    <td style={{ fontSize: '0.82rem' }}>{ro.items?.map(i => `${i.medicine?.name || 'Medicine'} ×${i.quantity}`).join(', ')}</td>
                    <td>{ro.autoGenerated ? <span className="badge badge-info">Auto (Preorder)</span> : <span className="badge badge-neutral">Manual</span>}</td>
                    <td><span className={`badge ${ro.status === 'Delivered' ? 'badge-success' : ro.status === 'Rejected' ? 'badge-error' : 'badge-warning'}`}>{ro.status}</span></td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--on-surface-variant)' }}>{new Date(ro.updatedAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add Supplier Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 500 }}>
            <div className="section-header">
              <h2 className="section-title">{formData._id ? 'Edit Supplier' : 'New Supplier Account'}</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowModal(false)}><span className="material-icons">close</span></button>
            </div>
            <form onSubmit={handleAddSupplier} className="login-form" style={{ marginTop: 20 }}>
              <div className="input-group">
                <label className="input-label">Company Name</label>
                <input className="input" required value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} />
              </div>
              <div className="input-group" style={{ marginTop: 12 }}>
                <label className="input-label">Email Address</label>
                <input className="input" type="email" required value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} />
              </div>
              <div className="input-group" style={{ marginTop: 12 }}>
                <label className="input-label">Contact Phone</label>
                <input className="input" value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} />
              </div>
              <div style={{ marginTop: 24, display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">{formData._id ? 'Save' : 'Create Supplier'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Request Restock Modal */}
      {showRestockModal && (
        <div className="modal-overlay" onClick={() => setShowRestockModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="section-header">
              <h2 className="section-title">Request Medicine Restock</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowRestockModal(false)}><span className="material-icons">close</span></button>
            </div>
            <form onSubmit={handleRequestRestock} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="input-group">
                <label className="input-label">Supplier</label>
                <select className="input" required value={restockForm.supplier} onChange={e => setRestockForm({ ...restockForm, supplier: e.target.value })}>
                  <option value="">Choose supplier...</option>
                  {suppliers.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                </select>
              </div>
              <div className="input-group">
                <label className="input-label">Medicine</label>
                <select className="input" required value={restockForm.medicine} onChange={e => setRestockForm({ ...restockForm, medicine: e.target.value })}>
                  <option value="">Choose medicine...</option>
                  {medicines.map(m => <option key={m._id} value={m._id}>{m.name} (Stock: {m.stockQuantity})</option>)}
                </select>
              </div>
              <div className="input-group">
                <label className="input-label">Quantity</label>
                <input className="input" type="number" min="1" required value={restockForm.quantity} onChange={e => setRestockForm({ ...restockForm, quantity: e.target.value })} />
              </div>
              <div className="input-group">
                <label className="input-label">Notes</label>
                <input className="input" placeholder="e.g. Urgent stock replenishment" value={restockForm.notes} onChange={e => setRestockForm({ ...restockForm, notes: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowRestockModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Send Request</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
