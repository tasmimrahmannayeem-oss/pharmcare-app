import { useCallback, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useRole } from '../context/RoleContext'
import { useCart } from '../context/CartContext'

export default function MedicineSearch() {
  const navigate = useNavigate()
  const { userData } = useRole()
  const { addToCart, setPrescriptionFile, prescriptionFile, selectedPharmacy } = useCart()
  const [medicines, setMedicines] = useState([])
  const [sponsoredAds, setSponsoredAds] = useState([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [manufacturer, setManufacturer] = useState('All')
  const [sort, setSort] = useState('name-asc')
  const [showRxModal, setShowRxModal] = useState(false)
  const [substitutesModal, setSubstitutesModal] = useState(null)

  const fetchSponsoredAds = useCallback(async () => {
    try {
      const token = userData?.token || localStorage.getItem('token')
      if (!token) return
      const res = await fetch('/api/ads/active', { headers: { 'Authorization': `Bearer ${token}` } })
      if (res.ok) {
        const ads = await res.json()
        const listings = Array.isArray(ads) ? ads.filter(a => a.type === 'sponsored_listing' && a.medicine && !a.medicine.requiresPrescription) : []
        setSponsoredAds(listings)
        listings.slice(0, 3).forEach(ad => {
          fetch(`/api/ads/${ad._id}/track`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ eventType: 'impression' })
          }).catch(() => {})
        })
      }
    } catch (error) { console.error(error) }
  }, [userData?.token])

  const fetchMedicines = useCallback(async (pharmId) => {
    try {
      setLoading(true)
      const token = userData?.token || localStorage.getItem('token')
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {}

      let res = await fetch(pharmId ? `/api/medicines?pharmacy=${pharmId}` : '/api/medicines', { headers })
      let data = await res.json()

      if (!res.ok || !Array.isArray(data) || data.length === 0) {
        const fallbackRes = await fetch('/api/medicines', { headers })
        const fallbackData = await fallbackRes.json()
        if (Array.isArray(fallbackData)) {
          data = fallbackData
        }
      }
      setMedicines(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('Fetch error:', err)
    } finally {
      setLoading(false)
    }
  }, [userData?.token])

  useEffect(() => {
    const activePharm = selectedPharmacy || (typeof userData?.assignedPharmacy === 'object' ? userData.assignedPharmacy : null)
    const activePharmId = activePharm?._id || (typeof userData?.assignedPharmacy === 'string' ? userData.assignedPharmacy : '')

    fetchMedicines(activePharmId)
    fetchSponsoredAds()
  }, [fetchMedicines, fetchSponsoredAds, selectedPharmacy, userData.assignedPharmacy])

  const handleViewSubstitutes = async (med) => {
    try {
      const token = userData?.token || localStorage.getItem('token')
      const res = await fetch(`/api/medicines/${med._id}/substitutes`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (res.ok) {
        setSubstitutesModal(await res.json())
      }
    } catch (error) { console.error(error) }
  }

  const handleAddToCart = (item, isBuyNow = false, campaignId = null) => {
    if (campaignId) {
      sessionStorage.setItem('attributedCampaignId', campaignId)
      const token = userData?.token || localStorage.getItem('token')
      fetch(`/api/ads/${campaignId}/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ eventType: 'click' })
      }).catch(() => {})
    }
    addToCart(item)
    if (isBuyNow) {
      navigate('/checkout')
    } else {
      alert(`${item.name} added to cart!`)
    }
  }

  const handleFileChange = (e) => {
    const file = e.target.files[0]
    if (file) {
      setPrescriptionFile(file)
      alert(`Prescription "${file.name}" uploaded successfully!`)
    }
  }

  const manufacturers = ['All', ...Array.from(new Set(medicines.map(m => m.manufacturer).filter(Boolean))).sort()]

  const filtered = medicines.filter(m =>
    (manufacturer === 'All' || m.manufacturer === manufacturer) &&
    (m.name.toLowerCase().includes(query.toLowerCase()) || (m.genericName && m.genericName.toLowerCase().includes(query.toLowerCase())))
  ).sort((a, b) => {
    if (sort === 'name-asc') return a.name.localeCompare(b.name)
    if (sort === 'price-asc') return a.sellPrice - b.sellPrice
    if (sort === 'price-desc') return b.sellPrice - a.sellPrice
    return 0
  })

  const matchingAds = sponsoredAds.filter(ad =>
    !query.trim() ||
    ad.medicine?.name?.toLowerCase().includes(query.toLowerCase()) ||
    ad.medicine?.genericName?.toLowerCase().includes(query.toLowerCase()) ||
    ad.title?.toLowerCase().includes(query.toLowerCase())
  )

  const stockStatus = (qty) => {
    if (qty === 0) return { label: 'Out of Stock', class: 'badge-error' }
    if (qty < 20) return { label: 'Low Stock', class: 'badge-warning' }
    return { label: 'In Stock', class: 'badge-success' }
  }

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">Medicine Search</h1>
          <p className="page-subtitle">Search verified medicines, view generic equivalents, or preorder out-of-stock items</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowRxModal(true)}>
          <span className="material-icons" style={{ fontSize: 18 }}>history_edu</span> New Rx
        </button>
      </div>

      {/* Sponsored Search Listings (Non-Rx only, clearly labeled Sponsored) */}
      {matchingAds.length > 0 && (
        <div className="card" style={{ marginBottom: 20, borderLeft: '4px solid #f59e0b', background: '#fffdf7' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="badge badge-warning">Sponsored</span>
              <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Promoted OTC Products</span>
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>Rx-only medicines & clinical safety are excluded from ads</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
            {matchingAds.slice(0, 3).map(ad => (
              <div key={ad._id} style={{ background: 'white', borderRadius: 10, padding: 12, border: '1px solid #fde68a', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem' }}>{ad.medicine.name}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>{ad.pharmacy?.name} · ৳{ad.medicine.sellPrice}</div>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => handleAddToCart(ad.medicine, false, ad._id)}>
                  Add
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Company filter row */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--on-surface-variant)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="material-icons" style={{ fontSize: 16 }}>factory</span>
          Filter by Company
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {manufacturers.map(m => (
            <button key={m}
              onClick={() => setManufacturer(m)}
              className={`badge ${manufacturer === m ? 'badge-info' : 'badge-neutral'}`}
              style={{ cursor: 'pointer', padding: '6px 14px', fontSize: '0.8125rem', fontWeight: manufacturer === m ? 700 : 500 }}
            >
              {m === 'All' ? 'All Companies' : m}
            </button>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 24, padding: 20 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div className="input-icon-wrap" style={{ flex: 1 }}>
            <span className="material-icons icon">search</span>
            <input className="input" placeholder="Search by name or generic name…" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
          <select className="input" style={{ width: 160 }} value={sort} onChange={e => setSort(e.target.value)}>
            <option value="name-asc">Sort: A-Z</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--outline-variant)', display: 'flex', justifyContent: 'space-between' }}>
          <span className="label-md text-muted">{filtered.length} products available</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Medicine</th><th>Company</th><th>Price</th><th>Availability</th><th>Rx</th><th>Action</th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: 40 }}>Loading catalogue...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: 40 }}>No results found.</td></tr>
              ) : filtered.map(m => {
                const status = stockStatus(m.stockQuantity)
                return (
                  <tr key={m._id}>
                    <td>
                      <div style={{ fontWeight: 700, fontSize: '0.9375rem' }}>{m.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)', marginTop: 2 }}>{m.genericName || ''}</div>
                    </td>
                    <td>
                      {m.manufacturer
                        ? <span style={{ fontSize: '0.8125rem', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <span className="material-icons" style={{ fontSize: 13, color: 'var(--outline)' }}>factory</span>
                            {m.manufacturer}
                          </span>
                        : <span style={{ color: 'var(--outline)' }}>—</span>
                      }
                    </td>
                    <td style={{ fontWeight: 700, color: 'var(--primary-container)' }}>৳{(m.sellPrice || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td><span className={`badge ${status.class}`}>{status.label}</span></td>
                    <td>{m.requiresPrescription ? <span className="badge badge-error">Required</span> : <span className="badge badge-success">OTC</span>}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {m.stockQuantity > 0 ? (
                          <>
                            <button className="btn btn-secondary btn-sm" onClick={() => handleAddToCart(m)}>
                              <span className="material-icons" style={{ fontSize: 14 }}>add_shopping_cart</span>
                              {m.requiresPrescription ? 'Add Rx' : 'Add'}
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => handleAddToCart(m, true)}>Buy Now</button>
                          </>
                        ) : (
                          <button className="btn btn-primary btn-sm" onClick={() => navigate(`/preorders?medicineId=${m._id}`)}>
                            <span className="material-icons" style={{ fontSize: 14 }}>bookmark_added</span> Preorder
                          </button>
                        )}
                        {m.genericName && (
                          <button className="btn btn-ghost btn-sm" title="Find clinical generic equivalents" onClick={() => handleViewSubstitutes(m)}>
                            Substitutes
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Generic Substitutes Modal */}
      {substitutesModal && createPortal(
        <div className="modal-overlay" onClick={() => setSubstitutesModal(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div className="section-header">
              <h2 className="section-title">Generic Substitutes ({substitutesModal.original?.genericName})</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setSubstitutesModal(null)}><span className="material-icons">close</span></button>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--on-surface-variant)', marginBottom: 12 }}>
              {substitutesModal.clinicalDisclaimer}
            </p>
            {substitutesModal.substitutes?.length === 0 ? (
              <div style={{ padding: 20, background: 'var(--surface-low)', borderRadius: 10, textAlign: 'center' }}>
                No in-stock generic substitutes found across participating branches.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {substitutesModal.substitutes.map(sub => (
                  <div key={sub._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 12, background: 'var(--surface-low)', borderRadius: 10 }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{sub.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>
                        {sub.pharmacy?.name || 'Branch'} · Stock: {sub.stockQuantity} · ৳{sub.sellPrice}
                      </div>
                    </div>
                    <button className="btn btn-secondary btn-sm" onClick={() => { handleAddToCart(sub); setSubstitutesModal(null) }}>
                      Add Substitute
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* New Prescription Modal */}
      {showRxModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)' }} onClick={() => setShowRxModal(false)} />
          <div style={{ position: 'relative', background: 'white', borderRadius: 12, padding: 32, width: '90%', maxWidth: 500, zIndex: 100000 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
              <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>Upload Prescription</h2>
              <button onClick={() => setShowRxModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><span className="material-icons">close</span></button>
            </div>
            <input type="file" id="rx-upload-search" hidden onChange={handleFileChange} accept="image/*,application/pdf" />
            <label htmlFor="rx-upload-search" style={{ border: '2px dashed #ddd', borderRadius: 12, padding: 32, background: '#f8f9fa', cursor: 'pointer', display: 'block', textAlign: 'center' }}>
              <span className="material-icons" style={{ fontSize: 48, color: '#00288e' }}>upload_file</span>
              <p style={{ marginTop: 12, fontWeight: 500 }}>{prescriptionFile ? `✓ ${prescriptionFile.name}` : 'Click to upload prescription photo'}</p>
            </label>
            <button className="btn btn-primary w-full" style={{ marginTop: 16, justifyContent: 'center' }} onClick={() => { setShowRxModal(false); navigate('/checkout') }}>
              Proceed to Checkout →
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
