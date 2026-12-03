import { useState, useEffect } from 'react'
import { useCart } from '../context/CartContext'
import { useRole } from '../context/RoleContext'
import { useNavigate } from 'react-router-dom'
import ClinicalSafetyBanner from '../components/ClinicalSafetyBanner'

export default function Checkout() {
  const { cartItems, updateQuantity, removeFromCart, cartTotal, clearCart, prescriptionFile, setPrescriptionFile, selectedPharmacy } = useCart()
  const { userData } = useRole()
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [ordered, setOrdered] = useState(false)
  const [loading, setLoading] = useState(false)
  const [pharmacies, setPharmacies] = useState([])
  const [selectedPharmacyId, setSelectedPharmacyId] = useState(selectedPharmacy?._id || '')
  const [rewards, setRewards] = useState(null)
  const [useCoupon, setUseCoupon] = useState(false)
  const [contactPhone, setContactPhone] = useState(userData?.phone || '')
  const [deliveryNotes, setDeliveryNotes] = useState('')
  const [onlineAvailable, setOnlineAvailable] = useState(false)
  const [shippingAddress, setShippingAddress] = useState('')
  const [deliveryMethod, setDeliveryMethod] = useState('Delivery')
  const [paymentMethod, setPaymentMethod] = useState('Cash on Delivery')
  const [previewUrl, setPreviewUrl] = useState(null)
  const [clinicalResult, setClinicalResult] = useState(null)
  const [checkingSafety, setCheckingSafety] = useState(false)
  const [deliveryInfo, setDeliveryInfo] = useState({ deliveryFee: 60, discountApplied: 0, tier: 'Free', isPremium: false, reason: 'Standard delivery' })

  const token = localStorage.getItem('token')

  useEffect(() => {
    const headers = { Authorization: 'Bearer ' + token }
    fetch('/api/orders/rewards', { headers }).then(r => r.ok && r.json()).then(setRewards).catch(() => setRewards(null))
    fetch('/api/payments/config', { headers }).then(r => r.ok && r.json()).then(d => setOnlineAvailable(Boolean(d?.available))).catch(() => setOnlineAvailable(false))
  }, [token])

  // Generate preview URL when prescription file changes
  useEffect(() => {
    if (prescriptionFile) {
      const url = URL.createObjectURL(prescriptionFile)
      setPreviewUrl(url)
      return () => URL.revokeObjectURL(url)
    } else {
      setPreviewUrl(null)
    }
  }, [prescriptionFile])

  // Load pharmacies
  useEffect(() => {
    fetch('/api/pharmacies', { headers: { 'Authorization': `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => {
        const branches = Array.isArray(data) ? data : []
        setPharmacies(branches)
        if (branches.length > 0) setSelectedPharmacyId(current => current || branches[0]._id)
      })
      .catch(() => setPharmacies([]))
  }, [token])

  // Pre-fill address from user profile
  useEffect(() => {
    const userId = userData?._id
    if (!userId) return
    fetch(`/api/users/${userId}`, { headers: { 'Authorization': `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => {
        if (data.address) setShippingAddress(data.address)
        else if (data.phone) setShippingAddress('')
      })
      .catch(() => {})
  }, [token, userData?._id])

  // Check clinical interactions & delivery subscription benefits
  useEffect(() => {
    if (!token || cartItems.length === 0) return
    setCheckingSafety(true)
    fetch('/api/clinical/check-interactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ medicineIds: cartItems.map(i => i._id) })
    })
      .then(r => r.ok ? r.json() : null)
      .then(d => d && setClinicalResult(d))
      .catch(() => {})
      .finally(() => setCheckingSafety(false))
  }, [cartItems, token])

  useEffect(() => {
    if (!token) return
    fetch(`/api/subscriptions/customer/delivery-preview?subtotal=${cartTotal}&deliveryMethod=${deliveryMethod}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(r => r.ok ? r.json() : null)
      .then(d => d && setDeliveryInfo(d))
      .catch(() => {})
  }, [cartTotal, deliveryMethod, token])

  const hasRxItem = cartItems.some(i => i.requiresPrescription)
  const subtotal = cartTotal
  const delivery = deliveryInfo.deliveryFee ?? (deliveryMethod === 'Pickup' ? 0 : 60)
  const couponSavings = useCoupon && rewards?.coupon ? Number((subtotal * rewards.percent / 100).toFixed(2)) : 0
  const tax = (subtotal - couponSavings) * 0.08
  const total = subtotal - couponSavings + delivery + tax

  const fileToBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = () => resolve(reader.result)
    reader.onerror = error => reject(error)
  })

  const handlePlaceOrder = async () => {
    if (deliveryMethod === 'Delivery' && (!shippingAddress.trim() || !contactPhone.trim())) {
      alert('Enter your delivery address and contact phone.')
      setStep(2)
      return
    }
    if (!selectedPharmacyId) {
      alert('Please select a pharmacy branch for order fulfillment.')
      setStep(2)
      return
    }

    if (hasRxItem && !prescriptionFile) {
      alert('Your cart contains prescription medicines. Please upload a prescription image before checking out.')
      setStep(1)
      return
    }

    try {
      setLoading(true)
      const formData = new FormData()
      formData.append('pharmacy', selectedPharmacyId)
      if (useCoupon && rewards?.coupon) formData.append('coupon', rewards.coupon)
      formData.append('deliveryAddress', shippingAddress)
      formData.append('contactPhone', contactPhone)
      formData.append('deliveryNotes', deliveryNotes)
      formData.append('paymentMethod', paymentMethod)
      formData.append('deliveryMethod', deliveryMethod)
      const attributedCampaign = sessionStorage.getItem('attributedCampaignId')
      if (attributedCampaign && !hasRxItem) {
        formData.append('attributedCampaign', attributedCampaign)
      }
      formData.append('medicines', JSON.stringify(cartItems.map(i => ({
        medicine: i._id,
        quantity: i.quantity,
        price: i.sellPrice
      }))))
      
      if (prescriptionFile) {
        formData.append('prescriptionImage', prescriptionFile)
        try {
          const base64 = await fileToBase64(prescriptionFile)
          formData.append('prescriptionDataUri', base64)
        } catch (e) {
          console.error('Base64 conversion failed', e)
        }
      }

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: formData
      })
      
      if (res.ok) {
        sessionStorage.removeItem('attributedCampaignId')
        setOrdered(true)
        clearCart()
      } else {
        const err = await res.json()
        alert(`Order failed: ${err.message}`)
      }
    } catch {
      alert('Error connecting to server')
    } finally {
      setLoading(false)
    }
  }

  if (cartItems.length === 0 && !ordered) {
    return (
      <div className="fade-up text-center" style={{ padding: 100 }}>
        <span className="material-icons" style={{ fontSize: 64, color: 'var(--outline)' }}>shopping_cart</span>
        <h2 style={{ marginTop: 20 }}>Your cart is empty</h2>
        <button className="btn btn-primary" style={{ marginTop: 20 }} onClick={() => navigate('/catalogue')}>Back to Shop</button>
      </div>
    )
  }

  if (ordered) return (
    <div className="fade-up" style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', minHeight:400, textAlign:'center', gap:16 }}>
      <div style={{ width:80, height:80, background:'var(--secondary-fixed)', borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center' }}>
        <span className="material-icons" style={{ fontSize:44, color:'var(--secondary)' }}>check_circle</span>
      </div>
      <h2 style={{ fontFamily:'var(--font-headline)', fontSize:'1.75rem', fontWeight:800 }}>Order Placed!</h2>
      <p style={{ color:'var(--on-surface-variant)', maxWidth:360 }}>Thank you! Your order has been registered and is being processed by our pharmacy team.</p>
      <div style={{ display:'flex', gap:12, flexWrap:'wrap', justifyContent:'center' }}>
        <button className="btn btn-primary" onClick={() => navigate('/catalogue')}>Continue Shopping</button>
        <button className="btn btn-ghost" onClick={() => navigate('/orders')}>Track My Order</button>
      </div>
    </div>
  )

  return (
    <div className="fade-up">
      <div className="page-header">
        <h1 className="page-title">Checkout</h1>
        <p className="page-subtitle">Review your cart, attach prescription, and confirm delivery</p>
      </div>

      <div style={{ display:'flex', gap:0, marginBottom:32 }}>
        {['Review & Rx', 'Delivery', 'Confirm'].map((s, i) => (
          <div key={s} style={{ display:'flex', alignItems:'center', flex:1 }}>
            <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:4 }}>
              <div style={{ width:32, height:32, borderRadius:'50%', background: step > i ? 'var(--primary-container)' : step === i+1 ? 'var(--primary-container)' : 'var(--surface-high)', color: 'white', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'0.875rem', fontWeight:700 }}>
                {step > i+1 ? <span className="material-icons" style={{fontSize:16}}>check</span> : i+1}
              </div>
              <span style={{ fontSize:'0.75rem', fontWeight:step===i+1?700:500, color:step===i+1?'var(--primary-container)':'var(--on-surface-variant)', textAlign:'center' }}>{s}</span>
            </div>
            {i < 2 && <div style={{ flex:1, height:2, background: step > i+1 ? 'var(--primary-container)' : 'var(--outline-variant)', margin:'0 8px', marginBottom:20 }} />}
          </div>
        ))}
      </div>

      <div className="checkout-layout">
        <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
          {step === 1 && (
            <>
              {/* Cart Items Card */}
              <div className="card" style={{ padding:0 }}>
                <div style={{ padding:'16px 20px', borderBottom:'1px solid var(--outline-variant)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <h3 className="title-md">Cart Items ({cartItems.length})</h3>
                  {hasRxItem && (
                    <span className="badge badge-error" style={{ display:'flex', alignItems:'center', gap:4 }}>
                      <span className="material-icons" style={{ fontSize:14 }}>priority_high</span> Prescription Required
                    </span>
                  )}
                </div>
                {Array.isArray(cartItems) && cartItems.map((item, i) => (
                  <div key={item._id} style={{ display:'flex', alignItems:'center', gap:12, padding:'14px 16px', borderBottom: i < cartItems.length-1 ? '1px solid rgba(196,197,213,0.3)' : 'none', flexWrap:'wrap' }}>
                    <div style={{ width:44, height:44, borderRadius:10, background:'var(--primary-fixed)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                      <span className="material-icons" style={{ color:'var(--primary-container)', fontSize:22 }}>medication</span>
                    </div>
                    <div style={{ flex:1, minWidth:120 }}>
                      <div style={{ fontWeight:600, fontSize:'0.9375rem', display:'flex', alignItems:'center', gap:6 }}>
                        {item.name}
                        {item.requiresPrescription && <span className="badge badge-error" style={{ fontSize:'0.65rem', padding:'2px 6px' }}>Rx</span>}
                      </div>
                      <div style={{ fontSize:'0.75rem', color:'var(--on-surface-variant)' }}>{item.genericName || 'Medicine'}</div>
                    </div>
                    <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                      <button className="btn btn-ghost btn-sm" style={{ padding:'4px 8px' }} onClick={() => updateQuantity(item._id, item.quantity - 1)}>−</button>
                      <span style={{ fontWeight:700, minWidth:20, textAlign:'center' }}>{item.quantity}</span>
                      <button className="btn btn-ghost btn-sm" style={{ padding:'4px 8px' }} onClick={() => updateQuantity(item._id, item.quantity + 1)}>+</button>
                    </div>
                    <div style={{ fontWeight:700, color:'var(--primary-container)', minWidth:60, textAlign:'right', fontSize:'0.9375rem' }}>৳{((item.sellPrice || 0) * item.quantity).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                    <button className="btn btn-ghost btn-sm" style={{ color:'var(--error)', padding:4 }} onClick={() => removeFromCart(item._id)}>
                      <span className="material-icons" style={{fontSize:18}}>delete</span>
                    </button>
                  </div>
                ))}
              </div>

              {/* Clinical Interaction & Allergy Check */}
              <ClinicalSafetyBanner clinicalResult={clinicalResult} loading={checkingSafety} compact={false} />

              {/* Dedicated Prescription Upload Card */}
              <div className="card" style={{ border: hasRxItem && !prescriptionFile ? '2px dashed var(--error)' : '1px solid var(--outline-variant)' }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:12, flexWrap:'wrap', gap:8 }}>
                  <div>
                    <h3 className="title-md" style={{ display:'flex', alignItems:'center', gap:8 }}>
                      <span className="material-icons" style={{ color:'var(--primary)' }}>receipt_long</span>
                      Prescription Upload {hasRxItem ? <span style={{ color:'var(--error)', fontSize:'0.85rem' }}>*Required for Rx items</span> : <span style={{ color:'var(--on-surface-variant)', fontSize:'0.85rem', fontWeight:400 }}>(Optional)</span>}
                    </h3>
                    <p style={{ fontSize:'0.8125rem', color:'var(--on-surface-variant)', marginTop:2 }}>
                      Upload a photo or scan of your doctor's prescription so our pharmacists can verify and dispense your medicines safely.
                    </p>
                  </div>
                  {prescriptionFile && (
                    <button className="btn btn-ghost btn-sm" style={{ color:'var(--error)', padding:'4px 8px' }} onClick={() => setPrescriptionFile(null)}>
                      <span className="material-icons" style={{ fontSize:16 }}>close</span> Remove File
                    </button>
                  )}
                </div>

                <input 
                  type="file" 
                  id="checkout-rx-file" 
                  hidden 
                  accept="image/*,application/pdf"
                  onChange={e => {
                    if (e.target.files && e.target.files[0]) {
                      setPrescriptionFile(e.target.files[0])
                    }
                  }} 
                />

                {!prescriptionFile ? (
                  <label 
                    htmlFor="checkout-rx-file"
                    style={{
                      border: '2px dashed #cbd5e1',
                      borderRadius: 12,
                      padding: '24px 20px',
                      background: '#f8fafc',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      cursor: 'pointer',
                      transition: 'border-color 0.2s',
                      textAlign: 'center'
                    }}
                  >
                    <div style={{ width:48, height:48, borderRadius:'50%', background:'var(--primary-fixed)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                      <span className="material-icons" style={{ color:'var(--primary-container)', fontSize:26 }}>add_photo_alternate</span>
                    </div>
                    <div style={{ fontWeight:700, fontSize:'0.9375rem', color:'var(--primary-container)' }}>
                      Tap here to upload your Prescription
                    </div>
                    <div style={{ fontSize:'0.75rem', color:'var(--on-surface-variant)' }}>
                      Supports JPG, PNG, WEBP or PDF (Max 10MB)
                    </div>
                  </label>
                ) : (
                  <div style={{ display:'flex', alignItems:'center', gap:16, background:'var(--surface-low)', padding:'14px 16px', borderRadius:10, flexWrap:'wrap' }}>
                    {previewUrl && (
                      <img 
                        src={previewUrl} 
                        alt="Prescription Preview" 
                        style={{ width:64, height:64, borderRadius:8, objectFit:'cover', border:'1px solid var(--outline-variant)' }} 
                      />
                    )}
                    <div style={{ flex:1, minWidth:160 }}>
                      <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                        <span className="material-icons" style={{ color:'var(--secondary)', fontSize:18 }}>check_circle</span>
                        <span style={{ fontWeight:700, fontSize:'0.9rem' }}>{prescriptionFile.name}</span>
                      </div>
                      <div style={{ fontSize:'0.75rem', color:'var(--on-surface-variant)', marginTop:2 }}>
                        {(prescriptionFile.size / 1024).toFixed(1)} KB · Ready to submit with order
                      </div>
                    </div>
                    <label 
                      htmlFor="checkout-rx-file" 
                      className="btn btn-ghost btn-sm" 
                      style={{ cursor:'pointer', border:'1px solid var(--outline-variant)', borderRadius:8 }}
                    >
                      <span className="material-icons" style={{ fontSize:16 }}>swap_horiz</span> Replace
                    </label>
                  </div>
                )}
              </div>
            </>
          )}

          {step === 2 && (
            <div className="card">
              <h3 className="title-md" style={{ marginBottom:20 }}>Delivery Information</h3>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:16 }}>
                <div className="input-group" style={{ gridColumn:'span 2' }}>
                  <label className="input-label">Select Pharmacy Branch</label>
                  <select className="input" value={selectedPharmacyId} onChange={e => setSelectedPharmacyId(e.target.value)}>
                    <option value="" disabled>Choose a pharmacy branch...</option>
                    {Array.isArray(pharmacies) && pharmacies.map(p => (
                      <option key={p._id} value={p._id}>{p.name} - {p.location}</option>
                    ))}
                  </select>
                </div>
                <div className="input-group" style={{ gridColumn:'span 2' }}>
                  <label className="input-label">Fulfillment Method</label>
                  <div style={{ display: 'flex', gap: 10 }}>
                    {['Delivery', 'Pickup'].map(dm => (
                      <button key={dm} type="button"
                        className={`btn btn-sm ${deliveryMethod === dm ? 'btn-primary' : 'btn-ghost'}`}
                        style={{ border: deliveryMethod === dm ? 'none' : '1.5px solid var(--outline-variant)' }}
                        onClick={() => setDeliveryMethod(dm)}
                      >{dm}</button>
                    ))}
                  </div>
                </div>
                <div className="input-group" style={{ gridColumn:'span 2' }}><label className="input-label">Delivery Address</label><input className="input" value={shippingAddress} placeholder="Enter your delivery address" onChange={e => setShippingAddress(e.target.value)} /></div>

                <div className="input-group" style={{ gridColumn: 'span 2' }}>
                  <label className="input-label">Payment Method</label>
                  {rewards && <p>{rewards.points} loyalty points · Earn one point per ৳100 of delivered purchases.</p>}
                  {rewards?.coupon && <label><input type="checkbox" checked={useCoupon} onChange={e => setUseCoupon(e.target.checked)} /> Apply {rewards.coupon} for {rewards.percent}% off medicines</label>}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: 10 }}>
                    {(onlineAvailable ? ['Cash on Delivery', 'Online payment'] : ['Cash on Delivery']).map(m => (
                      <button key={m}
                        type="button"
                        className={`btn btn-sm ${paymentMethod === m ? 'btn-primary' : 'btn-ghost'}`}
                        style={{ border: paymentMethod === m ? 'none' : '1.5px solid var(--outline-variant)', justifyContent:'center' }}
                        onClick={() => setPaymentMethod(m)}
                      >{m}</button>
                    ))}
                  </div>
                </div>

                <div className="input-group"><label className="input-label">Contact Phone</label><input className="input" type="tel" value={contactPhone} onChange={e => setContactPhone(e.target.value)} /></div>
                <div className="input-group"><label className="input-label">Delivery Notes</label><input className="input" value={deliveryNotes} onChange={e => setDeliveryNotes(e.target.value)} placeholder="Optional notes for delivery" /></div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="card">
              <h3 className="title-md" style={{ marginBottom:16 }}>Order Confirmation</h3>
              <p style={{ color:'var(--on-surface-variant)' }}>Please review your order details before placing it.</p>
              
              <div style={{ background:'var(--surface-low)', borderRadius:'var(--radius)', padding:16, marginTop:16, display:'flex', flexDirection:'column', gap:8 }}>
                {Array.isArray(cartItems) && cartItems.map(i => (
                  <div key={i._id} style={{ display:'flex', justifyContent:'space-between', padding:'4px 0', fontSize:'0.875rem' }}>
                    <span>{i.name} × {i.quantity}</span>
                    <span style={{ fontWeight:600 }}>৳{((i.sellPrice || 0) * i.quantity).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                ))}
                
                {prescriptionFile && (
                  <div style={{ borderTop:'1px dashed var(--outline-variant)', paddingTop:8, marginTop:4, display:'flex', alignItems:'center', gap:8, fontSize:'0.8125rem', color:'var(--secondary)' }}>
                    <span className="material-icons" style={{ fontSize:16 }}>attach_file</span>
                    <span>Prescription Attached: <strong>{prescriptionFile.name}</strong></span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div style={{ display:'flex', gap:12, justifyContent:'flex-end', flexWrap:'wrap' }}>
            {step > 1 && <button className="btn btn-ghost" onClick={() => setStep(s => s-1)}>Back</button>}
            <button 
              className="btn btn-primary" 
              disabled={loading}
              onClick={() => step < 3 ? setStep(s => s+1) : handlePlaceOrder()}
            >
              {loading ? 'Processing Order...' : step < 3 ? 'Proceed to Next Step' : 'Confirm & Place Order'}
            </button>
          </div>
        </div>

        {/* Order Summary Sidebar */}
        <div className="card" style={{ height:'fit-content', display:'flex', flexDirection:'column', gap:16 }}>
          <h3 className="title-md">Order Summary</h3>
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            <div style={{ display:'flex', justifyContent:'space-between' }}><span className="text-muted">Subtotal</span><span>৳{(subtotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
              <span className="text-muted">Delivery {deliveryInfo.isPremium && <span className="badge badge-success" style={{ marginLeft: 4, fontSize: '0.65rem', padding: '2px 6px' }}>Premium</span>}</span>
              <span>{delivery === 0 ? 'Free' : `৳${(delivery || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}</span>
            </div>
            {deliveryInfo.discountApplied > 0 && (
              <div style={{ fontSize: '0.75rem', color: 'var(--secondary)', fontWeight: 600 }}>
                ✓ {deliveryInfo.reason} (Saved ৳{deliveryInfo.discountApplied.toFixed(2)})
              </div>
            )}
            <div style={{ display:'flex', justifyContent:'space-between' }}><span className="text-muted">Tax (VAT 8%)</span><span>৳{(tax || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
            <div style={{ borderTop:'1px solid var(--outline-variant)', paddingTop:12, display:'flex', justifyContent:'space-between', fontSize:'1.25rem', fontWeight:800, color:'var(--primary-container)' }}>
              <span>Total</span><span>৳{(total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
          
          <div style={{ background:'var(--surface-low)', padding:12, borderRadius:8, fontSize:'0.75rem', color:'var(--on-surface-variant)', display:'flex', alignItems:'center', gap:6 }}>
            <span className="material-icons" style={{ fontSize:16, color:'var(--secondary)' }}>verified_user</span>
            <span>All medicines are verified & dispensed by certified pharmacists.</span>
          </div>
        </div>
      </div>
    </div>
  )
}
