import { useCallback, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '../context/RoleContext'
import { useCart } from '../context/CartContext'

const statusBadge = {
  Pending: 'badge-warning', Confirmed: 'badge-info', 'Being Processed': 'badge-info',
  Dispatched: 'badge-warning', Delivered: 'badge-success', Cancelled: 'badge-error', Rejected: 'badge-error'
}

export default function CustomerProfile() {
  const navigate = useNavigate()
  const { userData } = useRole()
  const { selectedPharmacy } = useCart()
  const [activeTab, setActiveTab] = useState('profile')
  const [showEditModal, setShowEditModal] = useState(false)
  const [profile, setProfile] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [orders, setOrders] = useState([])
  const [healthProfiles, setHealthProfiles] = useState([])
  const [subscriptionInfo, setSubscriptionInfo] = useState(null)
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [loadingOrders, setLoadingOrders] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')

  // Allergy & Family profile form states
  const [allergyInput, setAllergyInput] = useState({ allergen: '', reaction: '', severity: 'Moderate' })
  const [showFamilyModal, setShowFamilyModal] = useState(false)
  const [familyForm, setFamilyForm] = useState({ memberName: '', relationship: 'Spouse', bloodGroup: '', allergiesText: '' })

  const token = userData?.token || localStorage.getItem('token')
  const userId = userData?._id

  const fetchOrders = useCallback(async () => {
    try {
      setLoadingOrders(true)
      const res = await fetch('/api/orders', {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      const data = await res.json()
      setOrders(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('Orders fetch error:', err)
    } finally {
      setLoadingOrders(false)
    }
  }, [token])

  const fetchSubscription = useCallback(async () => {
    try {
      const res = await fetch('/api/subscriptions/customer/me', {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (res.ok) setSubscriptionInfo(await res.json())
    } catch (error) { console.error(error) }
  }, [token])

  const fetchProfile = useCallback(async () => {
    try {
      setLoadingProfile(true)
      const res = await fetch(`/api/users/${userId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      const data = await res.json()
      if (res.ok) {
        setProfile(data)
        setEditForm({
          name: data.name || '',
          email: data.email || '',
          phone: data.phone || '',
          address: data.address || ''
        })
      }
    } catch (err) {
      console.error('Profile fetch error:', err)
    } finally {
      setLoadingProfile(false)
    }
  }, [token, userId])

  const fetchHealthProfiles = useCallback(async () => {
    try {
      const res = await fetch('/api/clinical/health-profiles', {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (res.ok) {
        const data = await res.json()
        setHealthProfiles(Array.isArray(data) ? data : [])
      }
    } catch (error) { console.error(error) }
  }, [token])

  useEffect(() => {
    if (!userId) return
    fetchProfile()
    fetchSubscription()
    fetchHealthProfiles()
  }, [fetchHealthProfiles, fetchProfile, fetchSubscription, userId])

  useEffect(() => {
    if (activeTab === 'orders' || activeTab === 'health') fetchOrders()
  }, [activeTab, fetchOrders])

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(editForm)
      })
      const data = await res.json()
      if (res.ok) {
        setProfile(data)
        setSaveMsg('Profile updated successfully!')
        setShowEditModal(false)
        setTimeout(() => setSaveMsg(''), 3000)
      } else {
        alert(data.message || 'Failed to update')
      }
    } catch {
      alert('Connection error')
    } finally {
      setSaving(false)
    }
  }

  const primaryHealth = healthProfiles.find(h => h.isPrimary) || healthProfiles[0]

  const handleAddAllergy = async (e) => {
    e.preventDefault()
    if (!primaryHealth || !allergyInput.allergen.trim()) return
    const nextAllergies = [...(primaryHealth.allergies || []), allergyInput]
    const res = await fetch(`/api/clinical/health-profiles/${primaryHealth._id}`, {
      method: 'PATCH',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ allergies: nextAllergies })
    })
    if (res.ok) {
      setAllergyInput({ allergen: '', reaction: '', severity: 'Moderate' })
      fetchHealthProfiles()
      setSaveMsg('Allergy profile updated for clinical safety checks.')
      setTimeout(() => setSaveMsg(''), 3000)
    }
  }

  const handleRemoveAllergy = async (hp, idx) => {
    const nextAllergies = (hp.allergies || []).filter((_, i) => i !== idx)
    const res = await fetch(`/api/clinical/health-profiles/${hp._id}`, {
      method: 'PATCH',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ allergies: nextAllergies })
    })
    if (res.ok) fetchHealthProfiles()
  }

  const handleToggleConsent = async (hp, field) => {
    const res = await fetch(`/api/clinical/health-profiles/${hp._id}`, {
      method: 'PATCH',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: !hp[field] })
    })
    if (res.ok) fetchHealthProfiles()
  }

  const handleCreateFamilyProfile = async (e) => {
    e.preventDefault()
    const allergies = familyForm.allergiesText
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .map(allergen => ({ allergen, severity: 'Moderate', reaction: 'Self-reported' }))

    const res = await fetch('/api/clinical/health-profiles', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        memberName: familyForm.memberName,
        relationship: familyForm.relationship,
        bloodGroup: familyForm.bloodGroup,
        allergies,
        consentClinicalCheck: familyForm.consentClinicalCheck === true,
        consentRefillReminders: familyForm.consentRefillReminders === true
      })
    })
    const data = await res.json()
    if (res.ok) {
      setShowFamilyModal(false)
      setFamilyForm({ memberName: '', relationship: 'Spouse', bloodGroup: '', allergiesText: '' })
      fetchHealthProfiles()
    } else {
      alert(data.message || 'Could not add family profile')
    }
  }

  const handleDeleteFamilyProfile = async (id) => {
    if (!window.confirm('Delete this family health profile?')) return
    const res = await fetch(`/api/clinical/health-profiles/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    })
    if (res.ok) fetchHealthProfiles()
  }

  if (loadingProfile) {
    return (
      <div className="fade-up" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 300 }}>
        <div style={{ textAlign: 'center' }}>
          <span className="material-icons" style={{ fontSize: 48, color: 'var(--outline)', animation: 'spin 1s linear infinite' }}>refresh</span>
          <p style={{ marginTop: 12, color: 'var(--on-surface-variant)' }}>Loading your profile...</p>
        </div>
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="fade-up card text-center" style={{ padding: 60 }}>
        <span className="material-icons" style={{ fontSize: 48, color: 'var(--outline)' }}>person_off</span>
        <p style={{ marginTop: 12 }}>Could not load profile. Please log in again.</p>
      </div>
    )
  }

  const memberSince = profile.createdAt
    ? new Date(profile.createdAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    : 'N/A'

  return (
    <>
      <div className="fade-up">
        {saveMsg && (
          <div style={{ background: 'var(--secondary-fixed)', color: 'var(--secondary)', padding: '12px 20px', borderRadius: 10, marginBottom: 16, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="material-icons" style={{ fontSize: 18 }}>check_circle</span>
            {saveMsg}
          </div>
        )}

        {/* Profile header */}
        <div className="card" style={{ marginBottom: 24, background: 'linear-gradient(135deg, var(--primary-fixed) 0%, var(--surface-lowest) 100%)', display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'linear-gradient(135deg, var(--primary), var(--primary-container))', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <span className="material-icons" style={{ color: 'white', fontSize: 40 }}>person</span>
          </div>
          <div style={{ flex: 1 }}>
            <h2 style={{ fontFamily: 'var(--font-headline)', fontSize: '1.5rem', fontWeight: 800 }}>{profile.name}</h2>
            <div style={{ color: 'var(--on-surface-variant)', fontSize: '0.9rem' }}>
              {profile.email}{profile.phone ? ` · ${profile.phone}` : ''}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="badge badge-success">Verified Patient</span>
              <span className={`badge ${subscriptionInfo?.isPremium ? 'badge-warning' : 'badge-neutral'}`} style={{ cursor: 'pointer' }} onClick={() => navigate('/subscription')}>
                {subscriptionInfo?.tier || 'Free'} Plan
              </span>
              <span className="badge badge-info">Member since {memberSince}</span>
              {selectedPharmacy && <span className="badge badge-neutral">{selectedPharmacy.name}</span>}
            </div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => setShowEditModal(true)}>
            <span className="material-icons" style={{ fontSize: 16 }}>edit</span> Edit Profile
          </button>
        </div>

        {/* Tabs */}
        <div className="tabs">
          {[['profile', 'person', 'Profile'], ['orders', 'shopping_bag', 'My Orders'], ['health', 'favorite', 'Allergies & Family Health']].map(([k, icon, label]) => (
            <button key={k} className={`tab ${activeTab === k ? 'active' : ''}`} onClick={() => setActiveTab(k)}>
              <span className="material-icons" style={{ fontSize: 18, verticalAlign: 'middle', marginRight: 6 }}>{icon}</span>{label}
            </button>
          ))}
        </div>

        {/* Profile Tab */}
        {activeTab === 'profile' && (
          <div className="grid-2">
            <div className="card">
              <h3 className="title-md" style={{ marginBottom: 16 }}>Personal Information</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {[
                  ['Full Name', profile.name],
                  ['Email Address', profile.email],
                  ['Phone Number', profile.phone || '—'],
                  ['Address', profile.address || '—'],
                  ['Account Role', profile.role],
                  ['Member Since', memberSince]
                ].map(([l, v]) => (
                  <div key={l} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid rgba(196,197,213,0.25)' }}>
                    <span style={{ color: 'var(--on-surface-variant)', fontSize: '0.875rem' }}>{l}</span>
                    <span style={{ fontWeight: 600, textAlign: 'right', maxWidth: 220 }}>{v}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="card">
              <h3 className="title-md" style={{ marginBottom: 16 }}>Account & Plan Status</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {[
                  ['Subscription Tier', `${subscriptionInfo?.tier || 'Free'} (${subscriptionInfo?.status || 'Active'})`],
                  ['Family Profiles Limit', `${healthProfiles.length} / ${subscriptionInfo?.benefits?.maxFamilyProfiles || 1}`],
                  ['Preferred Branch', selectedPharmacy?.name || 'Not selected'],
                  ['Account ID', profile._id?.slice(-8).toUpperCase() || '—']
                ].map(([l, v]) => (
                  <div key={l} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid rgba(196,197,213,0.25)' }}>
                    <span style={{ color: 'var(--on-surface-variant)', fontSize: '0.875rem' }}>{l}</span>
                    <span style={{ fontWeight: 600, textAlign: 'right', maxWidth: 200 }}>{v}</span>
                  </div>
                ))}
              </div>
              <button className="btn btn-ghost btn-sm" style={{ marginTop: 14 }} onClick={() => navigate('/subscription')}>
                <span className="material-icons" style={{ fontSize: 16 }}>workspace_premium</span> Manage Subscription Plan
              </button>
            </div>
          </div>
        )}

        {/* Orders Tab */}
        {activeTab === 'orders' && (
          <div className="card" style={{ padding: 0 }}>
            {loadingOrders ? (
              <div style={{ textAlign: 'center', padding: 60 }}>Loading your orders...</div>
            ) : orders.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 60 }}>
                <span className="material-icons" style={{ fontSize: 48, color: 'var(--outline)' }}>shopping_bag</span>
                <p style={{ marginTop: 12 }}>No orders yet.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Order ID</th><th>Date</th><th>Items</th><th>Total</th><th>Payment</th><th>Status</th></tr></thead>
                  <tbody>
                    {orders.map(o => (
                      <tr key={o._id}>
                        <td style={{ fontWeight: 600 }}>ORD-{o._id.slice(-6).toUpperCase()}</td>
                        <td>{new Date(o.createdAt).toLocaleDateString('en-GB')}</td>
                        <td style={{ fontSize: '0.8rem' }}>{o.medicines?.map(m => m.medicine?.name || 'Item').join(', ') || '—'}</td>
                        <td style={{ fontWeight: 700, color: 'var(--primary-container)' }}>৳{(o.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                        <td style={{ fontSize: '0.8rem' }}>{o.paymentMethod || '—'}</td>
                        <td><span className={`badge ${statusBadge[o.status] || 'badge-neutral'}`}>{o.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Health, Allergies & Family Profiles Tab */}
        {activeTab === 'health' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {primaryHealth && (
              <div className="grid-2">
                <div className="card">
                  <div className="section-header">
                    <h3 className="title-md">My Recorded Allergies (Safety Check)</h3>
                    <span className="badge badge-info">{primaryHealth.allergies?.length || 0} Recorded</span>
                  </div>
                  <p style={{ fontSize: '0.8125rem', color: 'var(--on-surface-variant)', marginBottom: 12 }}>
                    Recorded allergies are automatically checked against medicines during checkout and pharmacist verification when consent is enabled.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                    {(primaryHealth.allergies || []).length === 0 ? (
                      <div style={{ padding: 12, background: 'var(--surface-low)', borderRadius: 8, fontSize: '0.8125rem', color: 'var(--on-surface-variant)' }}>
                        No allergies recorded yet.
                      </div>
                    ) : primaryHealth.allergies.map((a, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: 'var(--error-container)', borderRadius: 8 }}>
                        <div>
                          <span style={{ fontWeight: 700, color: 'var(--error)' }}>{a.allergen}</span>
                          <span className="badge badge-error" style={{ marginLeft: 8, fontSize: '0.68rem' }}>{a.severity}</span>
                          {a.reaction && <div style={{ fontSize: '0.75rem', color: '#7f1d1d' }}>Reaction: {a.reaction}</div>}
                        </div>
                        <button className="btn btn-ghost btn-sm" style={{ color: 'var(--error)' }} onClick={() => handleRemoveAllergy(primaryHealth, idx)}>
                          <span className="material-icons" style={{ fontSize: 16 }}>delete</span>
                        </button>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleAddAllergy} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="grid-2" style={{ gap: 8 }}>
                      <input className="input" required placeholder="Allergen (e.g. Penicillin, Aspirin)" value={allergyInput.allergen} onChange={e => setAllergyInput({ ...allergyInput, allergen: e.target.value })} />
                      <select className="input" value={allergyInput.severity} onChange={e => setAllergyInput({ ...allergyInput, severity: e.target.value })}>
                        <option value="Mild">Mild</option>
                        <option value="Moderate">Moderate</option>
                        <option value="Severe">Severe</option>
                      </select>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input className="input" placeholder="Reaction (e.g. Rash, Anaphylaxis)" value={allergyInput.reaction} onChange={e => setAllergyInput({ ...allergyInput, reaction: e.target.value })} />
                      <button type="submit" className="btn btn-primary btn-sm">Add Allergy</button>
                    </div>
                  </form>
                </div>

                <div className="card">
                  <h3 className="title-md" style={{ marginBottom: 12 }}>Privacy & Clinical Consent</h3>
                  <p style={{ fontSize: '0.8125rem', color: 'var(--on-surface-variant)', marginBottom: 14 }}>
                    Control how your health and medication history are shared with verified pharmacy staff.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: 'var(--surface-low)', borderRadius: 10, cursor: 'pointer' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>Clinical Allergy & Interaction Screening</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>Allow pharmacists to check orders against your allergies</div>
                      </div>
                      <input type="checkbox" checked={primaryHealth.consentClinicalCheck} onChange={() => handleToggleConsent(primaryHealth, 'consentClinicalCheck')} style={{ width: 18, height: 18, accentColor: 'var(--primary)' }} />
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: 'var(--surface-low)', borderRadius: 10, cursor: 'pointer' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>Refill Reminder Notifications</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>Receive alerts when regular medications are due</div>
                      </div>
                      <input type="checkbox" checked={primaryHealth.consentRefillReminders} onChange={() => handleToggleConsent(primaryHealth, 'consentRefillReminders')} style={{ width: 18, height: 18, accentColor: 'var(--primary)' }} />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* Family Health Profiles (Premium Feature) */}
            <div className="card">
              <div className="section-header">
                <div>
                  <h3 className="title-md">Family Health Profiles ({healthProfiles.length}/{subscriptionInfo?.benefits?.maxFamilyProfiles || 1})</h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--on-surface-variant)' }}>
                    {subscriptionInfo?.isPremium
                      ? 'Your plan allows ' + subscriptionInfo.benefits.maxFamilyProfiles + ' health profiles.'
                      : 'Free plan includes 1 personal profile. Upgrade to Premium for family profiles.'}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {!subscriptionInfo?.isPremium && (
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate('/subscription')}>Upgrade to Premium</button>
                  )}
                  <button className="btn btn-primary btn-sm" onClick={() => setShowFamilyModal(true)}>
                    <span className="material-icons" style={{ fontSize: 16 }}>group_add</span> Add Family Member
                  </button>
                </div>
              </div>

              <div className="grid-3">
                {healthProfiles.map(hp => (
                  <div key={hp._id} style={{ padding: 14, borderRadius: 10, background: 'var(--surface-low)', border: '1px solid var(--outline-variant)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <div style={{ fontWeight: 700 }}>{hp.memberName}</div>
                      <span className="badge badge-info">{hp.relationship}</span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>
                      Blood Group: {hp.bloodGroup || 'Not set'} · Allergies: {hp.allergies?.length || 0}
                    </div>
                    {hp.allergies?.length > 0 && (
                      <div style={{ marginTop: 6, fontSize: '0.75rem', color: 'var(--error)' }}>
                        {hp.allergies.map(a => a.allergen).join(', ')}
                      </div>
                    )}
                    {!hp.isPrimary && <div>
                      <label><input type="checkbox" checked={!!hp.consentClinicalCheck} onChange={() => handleToggleConsent(hp, 'consentClinicalCheck')} /> Share for pharmacist review</label>
                      <label><input type="checkbox" checked={!!hp.consentRefillReminders} onChange={() => handleToggleConsent(hp, 'consentRefillReminders')} /> Allow refill reminders</label>
                    </div>}
                    {!hp.isPrimary && (
                      <button className="btn btn-ghost btn-sm" style={{ color: 'var(--error)', marginTop: 8, padding: '2px 6px' }} onClick={() => handleDeleteFamilyProfile(hp._id)}>
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Edit Profile Modal */}
      {showEditModal && (
        <div className="modal-overlay" onClick={() => setShowEditModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="section-header">
              <h2 className="section-title">Edit Profile</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowEditModal(false)}>
                <span className="material-icons">close</span>
              </button>
            </div>
            <form onSubmit={handleSaveProfile} style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="grid-2">
                <div className="input-group">
                  <label className="input-label">Full Name</label>
                  <input className="input" value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} required />
                </div>
                <div className="input-group">
                  <label className="input-label">Email</label>
                  <input className="input" type="email" value={editForm.email} onChange={e => setEditForm({ ...editForm, email: e.target.value })} required />
                </div>
              </div>
              <div className="grid-2">
                <div className="input-group">
                  <label className="input-label">Phone Number</label>
                  <input className="input" value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} placeholder="+880 1711 000000" />
                </div>
                <div className="input-group">
                  <label className="input-label">Address</label>
                  <input className="input" value={editForm.address} onChange={e => setEditForm({ ...editForm, address: e.target.value })} placeholder="House no, Road, Area, City" />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowEditModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Family Member Modal */}
      {showFamilyModal && (
        <div className="modal-overlay" onClick={() => setShowFamilyModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="section-header">
              <h2 className="section-title">Add Family Health Profile</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowFamilyModal(false)}>
                <span className="material-icons">close</span>
              </button>
            </div>
            <form onSubmit={handleCreateFamilyProfile} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="input-group">
                <label className="input-label">Member Full Name</label>
                <input className="input" required value={familyForm.memberName} onChange={e => setFamilyForm({ ...familyForm, memberName: e.target.value })} />
              </div>
              <div className="grid-2">
                <div className="input-group">
                  <label className="input-label">Relationship</label>
                  <select className="input" value={familyForm.relationship} onChange={e => setFamilyForm({ ...familyForm, relationship: e.target.value })}>
                    <option value="Spouse">Spouse</option>
                    <option value="Child">Child</option>
                    <option value="Parent">Parent</option>
                    <option value="Sibling">Sibling</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="input-group">
                  <label className="input-label">Blood Group</label>
                  <input className="input" placeholder="e.g. O+" value={familyForm.bloodGroup} onChange={e => setFamilyForm({ ...familyForm, bloodGroup: e.target.value })} />
                </div>
              </div>
              <div className="input-group">
                <label className="input-label">Known Allergies (comma-separated)</label>
                <input className="input" placeholder="e.g. Penicillin, Sulfa" value={familyForm.allergiesText} onChange={e => setFamilyForm({ ...familyForm, allergiesText: e.target.value })} />
              </div>
              <label><input type="checkbox" checked={!!familyForm.consentClinicalCheck} onChange={e => setFamilyForm({ ...familyForm, consentClinicalCheck: e.target.checked })} /> Share this profile for pharmacist review</label>
              <label><input type="checkbox" checked={!!familyForm.consentRefillReminders} onChange={e => setFamilyForm({ ...familyForm, consentRefillReminders: e.target.checked })} /> Allow refill reminders for this profile</label>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowFamilyModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Profile</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
