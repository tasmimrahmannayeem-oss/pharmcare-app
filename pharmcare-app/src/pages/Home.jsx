import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useCart } from '../context/CartContext'

const categories = [
  { icon: 'thermostat', label: 'Fever', sub: 'Antipyretics & Relief', color: '#ffdad6', icolor: '#ba1a1a' },
  { icon: 'healing', label: 'Pain Relief', sub: 'Analgesics & Topicals', color: '#ffdbce', icolor: '#872d00' },
  { icon: 'monitor_heart', label: 'Diabetes', sub: 'Monitoring & Care', color: '#dde1ff', icolor: '#1e40af' },
  { icon: 'spa', label: 'Vitamins', sub: 'Supplements & Health', color: '#6ffbbe', icolor: '#006c49' },
  { icon: 'psychology', label: 'Mental Health', sub: 'Wellness & Balance', color: '#b8c4ff', icolor: '#00288e' },
  { icon: 'child_care', label: 'Pediatrics', sub: 'Baby & Child Care', color: '#ffdbce', icolor: '#611e00' },
]

export default function Home() {
  const navigate = useNavigate()
  const { addToCart, selectedPharmacy, setPrescriptionFile, prescriptionFile } = useCart()
  const [featured, setFeatured] = useState([])
  const [sponsoredBanners, setSponsoredBanners] = useState([])
  const [loading, setLoading] = useState(true)
  const [showRxModal, setShowRxModal] = useState(false)

  useEffect(() => {
    const token = localStorage.getItem('token')
    const url = selectedPharmacy ? `/api/medicines?pharmacy=${selectedPharmacy._id}` : '/api/medicines'
    fetch(url, { headers: { 'Authorization': `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) {
          setFeatured(data.slice(0, 6).map(m => ({
            ...m,
            price: `৳${(m?.sellPrice ?? 0)?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
            desc: m.genericName || 'Certified Clinical Medicine',
            pack: 'Standard Packaging',
            tag: m.requiresPrescription ? 'Rx' : 'Best Seller',
            tagColor: m.requiresPrescription ? 'badge-error' : 'badge-success'
          })))
        }
      })
      .catch(err => console.error('Error fetching featured:', err))
      .finally(() => setLoading(false))

    // Fetch approved non-Rx sponsored banners
    if (token) {
      fetch('/api/ads/active', { headers: { 'Authorization': `Bearer ${token}` } })
        .then(r => r.ok ? r.json() : [])
        .then(ads => {
          if (Array.isArray(ads)) {
            const banners = ads.filter(a => a.type === 'banner').slice(0, 2)
            setSponsoredBanners(banners)
            banners.forEach(b => {
              fetch(`/api/ads/${b._id}/track`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ eventType: 'impression' })
              }).catch(() => {})
            })
          }
        })
        .catch(() => {})
    }
  }, [selectedPharmacy])

  return (
    <div className="fade-up" aria-busy={loading}>
      {/* Hero banner */}
      <div className="home-hero">
        <div className="home-hero-bg-circle1" />
        <div className="home-hero-bg-circle2" />
        <div className="home-hero-content">
          <p className="home-hero-badge">PharmaCare — Certified Clinical Pharmacy</p>
          <h2 className="home-hero-title">
            Access certified pharmacy services from the comfort of your home.
          </h2>
          <p className="home-hero-desc">High-quality medicines delivered with professional care.</p>
          <div className="home-hero-actions">
            <button className="btn btn-hero-shop" onClick={() => navigate('/catalogue')}>
              <span className="material-icons">shopping_bag</span>
              Shop Now
            </button>
            <button className="btn btn-hero-rx" onClick={() => setShowRxModal(true)}>
              <span className="material-icons">description</span>
              {prescriptionFile ? 'Rx Uploaded ✓' : 'Upload Prescription'}
            </button>
          </div>
        </div>
        <div className="home-hero-stats">
          {[
            { val: '10k+', label: 'Medicines' },
            { val: '24/7', label: 'Support' },
            { val: '2hr', label: 'Delivery' },
          ].map(s => (
            <div key={s.val} className="home-hero-stat-card">
              <div className="home-hero-stat-val">{s.val}</div>
              <div className="home-hero-stat-label">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Sponsored Promotions (Clearly labeled, non-Rx only) */}
      {sponsoredBanners.length > 0 && (
        <div style={{ marginBottom: 28, display: 'grid', gridTemplateColumns: sponsoredBanners.length > 1 ? '1fr 1fr' : '1fr', gap: 16 }}>
          {sponsoredBanners.map(ad => (
            <div key={ad._id} className="card" style={{ borderLeft: '4px solid #f59e0b', background: 'linear-gradient(135deg, #fffbeb, #ffffff)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span className="badge badge-warning">Sponsored</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>{ad.pharmacy?.name || 'Partner Pharmacy'}</span>
                </div>
                <div style={{ fontWeight: 800, fontSize: '1rem' }}>{ad.bannerHeadline || ad.title}</div>
                {ad.bannerDescription && <div style={{ fontSize: '0.825rem', color: 'var(--on-surface-variant)', marginTop: 2 }}>{ad.bannerDescription}</div>}
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => {
                const token = localStorage.getItem('token')
                sessionStorage.setItem('attributedCampaignId', ad._id)
                fetch(`/api/ads/${ad._id}/track`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                  body: JSON.stringify({ eventType: 'click' })
                }).catch(() => {})
                if (ad.medicine) {
                  addToCart(ad.medicine)
                  navigate('/checkout')
                } else {
                  navigate('/catalogue')
                }
              }}>
                {ad.ctaLabel || 'Explore'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Categories */}
      <div className="section-header">
        <h2 className="section-title">Shop by Category</h2>
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/catalogue')}>
          View all <span className="material-icons" style={{fontSize:16}}>arrow_forward</span>
        </button>
      </div>
      <div className="grid-3" style={{ marginBottom: 36 }}>
        {categories.map(c => (
          <button
            key={c.label}
            onClick={() => navigate('/catalogue')}
            style={{
              background: 'var(--surface-lowest)',
              border: 'none',
              borderRadius: 'var(--radius)',
              padding: '20px',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              cursor: 'pointer',
              transition: 'transform 0.15s, box-shadow 0.15s',
              boxShadow: 'var(--shadow-card)',
              textAlign: 'left',
              fontFamily: 'inherit',
            }}
            onMouseEnter={e => e.currentTarget.style.transform='translateY(-2px)'}
            onMouseLeave={e => e.currentTarget.style.transform='translateY(0)'}
          >
            <div style={{ width:46, height:46, borderRadius:12, background:c.color, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <span className="material-icons" style={{ color:c.icolor, fontSize:24 }}>{c.icon}</span>
            </div>
            <div>
              <div style={{ fontWeight:700, fontSize:'0.9375rem', color:'var(--on-surface)' }}>{c.label}</div>
              <div style={{ fontSize:'0.8rem', color:'var(--on-surface-variant)', marginTop:2 }}>{c.sub}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Featured Products */}
      <div className="section-header">
        <h2 className="section-title">Handpicked Essentials</h2>
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/catalogue')}>
          See all products <span className="material-icons" style={{fontSize:16}}>arrow_forward</span>
        </button>
      </div>
      <div className="grid-3">
        {featured.map(p => (
          <div
            key={p.name}
            className="card"
            style={{ display:'flex', flexDirection:'column', gap:12, cursor:'pointer', transition:'transform 0.15s' }}
            onMouseEnter={e => e.currentTarget.style.transform='translateY(-2px)'}
            onMouseLeave={e => e.currentTarget.style.transform='translateY(0)'}
          >
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
              <div style={{ width:52, height:52, borderRadius:12, background:'var(--primary-fixed)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                <span className="material-icons" style={{ color:'var(--primary-container)', fontSize:26 }}>medication</span>
              </div>
              <span className={`badge ${p.tagColor}`}>{p.tag}</span>
            </div>
            <div>
              <div style={{ fontWeight:700, fontSize:'0.9375rem' }}>{p.name}</div>
              <div style={{ fontSize:'0.8125rem', color:'var(--on-surface-variant)', marginTop:4 }}>{p.desc}</div>
              <div style={{ fontSize:'0.75rem', color:'var(--outline)', marginTop:2 }}>{p.pack}</div>
            </div>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginTop:'auto' }}>
              <span style={{ fontFamily:'var(--font-headline)', fontSize:'1.25rem', fontWeight:800, color:'var(--primary-container)' }}>{p.price}</span>
              <button className="btn btn-secondary btn-sm" onClick={(e) => {
                e.stopPropagation()
                addToCart(p)
                navigate('/checkout')
              }}>
                <span className="material-icons" style={{fontSize:15}}>add_shopping_cart</span>
                Add
              </button>
            </div>
          </div>
        ))}
      </div>
      {/* Prescription Upload Modal */}
      {showRxModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)' }} onClick={() => setShowRxModal(false)} />
          <div style={{
            position: 'relative', background: 'var(--surface)', borderRadius: 16, padding: 32,
            width: '90%', maxWidth: 480, zIndex: 100000, boxShadow: '0 20px 60px rgba(0,0,0,0.4)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
              <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>Upload Prescription</h2>
              <button onClick={() => setShowRxModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <span className="material-icons">close</span>
              </button>
            </div>
            <p style={{ color: 'var(--on-surface-variant)', marginBottom: 20, fontSize: '0.9rem' }}>
              Upload your doctor's prescription (JPG, PNG or PDF, max 5MB). It will be attached automatically when you place your next order.
            </p>
            <input
              type="file"
              id="rx-home-upload"
              hidden
              accept="image/jpeg,image/jpg,image/png,application/pdf"
              onChange={e => {
                const file = e.target.files[0]
                if (file) {
                  setPrescriptionFile(file)
                  setShowRxModal(false)
                  navigate('/catalogue')
                }
              }}
            />
            <label htmlFor="rx-home-upload" style={{
              display: 'block', border: prescriptionFile ? '2px solid var(--secondary)' : '2px dashed var(--outline-variant)',
              borderRadius: 12, padding: 40, textAlign: 'center', cursor: 'pointer',
              background: prescriptionFile ? 'var(--secondary-fixed)' : 'var(--surface-low)'
            }}>
              <span className="material-icons" style={{ fontSize: 48, color: prescriptionFile ? 'var(--secondary)' : 'var(--primary)' }}>
                {prescriptionFile ? 'task' : 'upload_file'}
              </span>
              <p style={{ marginTop: 12, fontWeight: 600 }}>
                {prescriptionFile ? `✓ ${prescriptionFile.name}` : 'Click to browse files'}
              </p>
              <p style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)', marginTop: 4 }}>JPG, PNG or PDF — max 5MB</p>
            </label>
            {prescriptionFile && (
              <button
                className="btn btn-secondary"
                style={{ width: '100%', marginTop: 16 }}
                onClick={() => { setShowRxModal(false); navigate('/catalogue') }}
              >
                Continue Shopping with Rx
              </button>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
