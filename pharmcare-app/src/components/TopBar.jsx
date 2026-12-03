import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useRole, roles } from '../context/RoleContext'
import { useCart } from '../context/CartContext'
import PharmacySelectModal from './PharmacySelectModal'
import './TopBar.css'

const pageTitles = {
  '/support': 'Customer Support',
  '/home': 'Online Pharmacy',
  '/search': 'Medicine Search',
  '/catalogue': 'Product Catalogue',
  '/checkout': 'Checkout',
  '/orders': 'My Orders',
  '/profile': 'My Profile',
  '/preorders': 'Medicine Preorders',
  '/refills': 'Refill Reminders',
  '/doctors': 'Doctor Directory',
  '/appointments': 'Doctor Appointments',
  '/subscription': 'Customer Subscription Plans',
  '/notifications': 'Notification Centre',
  '/clinical': 'Clinical Drug Interactions & Safety',
  '/fulfillment': 'Fulfillment Status',
  '/prescriptions': 'Prescription Queue',
  '/admin': 'Pharmacy Dashboard',
  '/inventory': 'Inventory Management',
  '/inventory/reports': 'Inventory Reports',
  '/pos': 'POS Billing',
  '/analytics': 'Sales Analytics',
  '/smart-insights': 'AI Smart Insights',
  '/staff': 'Staff Management',
  '/suppliers': 'Supplier Management',
  '/chamber-doctors': 'Chamber Doctors',
  '/advertising': 'Pharmacy Advertising',
  '/pharmacy-subscription': 'Pharmacy Subscription',
  '/doctor/dashboard': 'Doctor Dashboard',
  '/doctor/schedule': 'Daily Schedule & Queue',
  '/supplier/dashboard': 'Supplier Dashboard',
  '/supplier/orders': 'Purchase Orders',
  '/superadmin': 'Super Admin Dashboard',
  '/superadmin/users': 'User Management',
  '/superadmin/pharmacies': 'Pharmacy Management',
  '/superadmin/subscriptions': 'Subscription & Billing Management',
  '/superadmin/advertising': 'Ad Campaign Approvals',
  '/superadmin/doctors': 'Doctor Registration Verification',
  '/superadmin/audit': 'System Audit Log',
}

export default function TopBar({ toggleMobileSidebar }) {
  const { role, setRole, userData } = useRole()
  const { selectedPharmacy } = useCart()
  const location = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [showBranchModal, setShowBranchModal] = useState(false)
  const [notifCount, setNotifCount] = useState(0)
  const [recentNotifs, setRecentNotifs] = useState([])
  const [showNotifDropdown, setShowNotifDropdown] = useState(false)
  const [showViewSwitch, setShowViewSwitch] = useState(false)
  const dropdownRef = useRef(null)
  const notifRef = useRef(null)

  const [revision, setRevision] = useState(0)
  const refreshNotifications = () => setRevision(value => value + 1)
  useEffect(() => {
    const controller = new AbortController()
    async function loadNotifications() {
      const token = localStorage.getItem('token')
      if (!token) return
      try {
        const res = await fetch('/api/notifications', { signal: controller.signal, headers: { 'Authorization': `Bearer ${token}` } })
        if (res.ok) {
          const data = await res.json()
          if (controller.signal.aborted) return
          setNotifCount(data.unreadCount || 0)
          setRecentNotifs(Array.isArray(data.notifications) ? data.notifications.slice(0, 5) : [])
        }
      } catch (error) { if (!controller.signal.aborted) console.error(error) }
    }
    void loadNotifications()
    return () => controller.abort()
  }, [role, location.pathname, revision])

  useEffect(() => {
    const handleOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false)
        setShowViewSwitch(false)
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifDropdown(false)
      }
    }
    if (open || showNotifDropdown) document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [open, showNotifDropdown])

  const handleMarkReadAndGo = async (n) => {
    const token = localStorage.getItem('token')
    if (!n.isRead && token) {
      await fetch(`/api/notifications/${n._id}/read`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` }
      }).catch(() => {})
    }
    setShowNotifDropdown(false)
    refreshNotifications()
    if (n.link) navigate(n.link)
    else navigate('/notifications')
  }

  const handleSignOut = () => {
    localStorage.clear()
    setOpen(false)
    navigate('/')
  }

  const handleSwitchAccount = () => {
    localStorage.clear()
    setOpen(false)
    navigate('/')
  }

  const title = pageTitles[location.pathname] ||
    (location.pathname.startsWith('/prescriptions/') ? 'Prescription Verification' : 'SPMIS')
  const currentRole = roles[role] || roles.customer

  return (
    <header className="topbar" style={{ overflow: 'visible' }}>
      <div className="topbar-left">
        <button 
          className="mobile-menu-btn" 
          onClick={toggleMobileSidebar}
          aria-label="Open Menu"
        >
          <span className="material-icons">menu</span>
        </button>

        <h1 className="topbar-title">{title}</h1>
        <div className="live-indicator">
          <span className="live-dot" />
          <span className="live-label">Live</span>
        </div>

        {role === 'customer' && (
          <button 
            className="topbar-location-btn" 
            onClick={() => setShowBranchModal(true)}
            title={selectedPharmacy ? selectedPharmacy.name : 'Select Pharmacy Branch'}
            aria-label="Select Pharmacy Branch"
          >
            <span className="material-icons topbar-location-icon">location_on</span>
            <span className="topbar-location-text">
              <span className="topbar-location-name">
                {selectedPharmacy ? selectedPharmacy.name : 'Select Pharmacy Branch'}
              </span>
              {selectedPharmacy?.address && (
                <span className="topbar-location-address">
                  {selectedPharmacy.address}
                </span>
              )}
              {!selectedPharmacy && (
                <span className="topbar-location-sub">Tap to choose branch</span>
              )}
            </span>
            <span className="material-icons topbar-location-chevron">expand_more</span>
          </button>
        )}
      </div>

      <div className="topbar-right">
        {/* Notifications Bell + Popover */}
        <div style={{ position: 'relative' }} ref={notifRef}>
          <button
            className="topbar-icon-btn"
            onClick={() => { setShowNotifDropdown(v => !v); refreshNotifications(); }}
            title="Notification Centre"
            style={{ position: 'relative' }}
          >
            <span className="material-icons">notifications</span>
            {notifCount > 0 && (
              <span className="notif-badge">{notifCount > 9 ? '9+' : notifCount}</span>
            )}
          </button>

          {showNotifDropdown && (
            <div className="role-dropdown" style={{ width: 320, right: 0 }}>
              <div style={{ padding: '12px 16px', background: 'var(--surface-low)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--outline-variant)' }}>
                <span style={{ fontWeight: 700, fontSize: '0.875rem' }}>Notifications ({notifCount} unread)</span>
                <button className="btn btn-ghost btn-sm" style={{ padding: '2px 8px', fontSize: '0.75rem' }} onClick={() => { setShowNotifDropdown(false); navigate('/notifications'); }}>
                  View All
                </button>
              </div>
              <div style={{ maxHeight: 280, overflowY: 'auto' }}>
                {recentNotifs.length === 0 ? (
                  <div style={{ padding: 24, textAlign: 'center', color: 'var(--on-surface-variant)', fontSize: '0.8125rem' }}>
                    No notifications yet.
                  </div>
                ) : recentNotifs.map(n => (
                  <button
                    key={n._id}
                    onClick={() => handleMarkReadAndGo(n)}
                    style={{
                      width: '100%', textAlign: 'left', padding: '10px 14px',
                      borderBottom: '1px solid rgba(196,197,213,0.25)',
                      background: n.isRead ? 'transparent' : 'rgba(0,40,142,0.04)',
                      display: 'flex', flexDirection: 'column', gap: 3, cursor: 'pointer'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      <span style={{ fontWeight: n.isRead ? 600 : 700, fontSize: '0.8125rem', color: n.severity === 'urgent' ? 'var(--error)' : 'var(--on-surface)' }}>
                        {n.title}
                      </span>
                      {!n.isRead && <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--primary)', flexShrink: 0 }} />}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)', lineHeight: 1.35 }}>{n.message}</div>
                  </button>
                ))}
              </div>
              <div style={{ padding: '8px 12px', borderTop: '1px solid var(--outline-variant)', textAlign: 'center' }}>
                <button className="btn btn-primary btn-sm w-full" style={{ justifyContent: 'center' }} onClick={() => { setShowNotifDropdown(false); navigate('/notifications'); }}>
                  Open Notification Centre
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User account menu */}
        {role !== 'customer' && (
          <div className="role-switcher" ref={dropdownRef}>
            <button
              className="role-switcher-btn"
              onClick={() => { setOpen(o => !o); setShowViewSwitch(false) }}
              aria-haspopup="true"
              aria-expanded={open}
            >
              <div className="role-avatar" style={{ background: currentRole.color ? `linear-gradient(135deg, ${currentRole.color}, var(--primary-container))` : undefined }}>
                <span className="material-icons">{currentRole.icon}</span>
              </div>
              <div className="role-info">
                <span className="role-name">{userData?.name || currentRole.name}</span>
                <span className="role-label">{currentRole.label}</span>
              </div>
              <span className="material-icons role-chevron" style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>expand_more</span>
            </button>

            {open && (
              <div className="role-dropdown">
                <div className="role-dropdown-user">
                  <div className="role-dropdown-avatar" style={{ background: currentRole.color ? `linear-gradient(135deg, ${currentRole.color}, var(--primary-container))` : undefined }}>
                    <span className="material-icons">{currentRole.icon}</span>
                  </div>
                  <div>
                    <div className="role-dropdown-username">{userData?.name || currentRole.name}</div>
                    <div className="role-dropdown-email">{userData?.email || currentRole.label}</div>
                  </div>
                </div>

                <div className="role-dropdown-divider" />

                <div className="role-dropdown-badge-row">
                  <div className="role-dropdown-badge">
                    <span className="material-icons" style={{ fontSize: 14 }}>{currentRole.icon}</span>
                    {currentRole.label}
                  </div>
                </div>

                {role === 'superadmin' && (
                  <>
                    <div className="role-dropdown-divider" />
                    <button
                      className="role-option"
                      onClick={() => setShowViewSwitch(v => !v)}
                    >
                      <span className="material-icons" style={{ fontSize: 18 }}>swap_horiz</span>
                      <span>Switch View</span>
                      <span className="material-icons" style={{ fontSize: 16, marginLeft: 'auto', opacity: 0.5 }}>
                        {showViewSwitch ? 'expand_less' : 'expand_more'}
                      </span>
                    </button>
                    {showViewSwitch && (
                      <div className="role-view-panel">
                        {Object.entries(roles)
                          .filter(([key]) => key !== 'customer')
                          .map(([key, r]) => (
                            <button
                              key={key}
                              className={`role-view-option ${role === key ? 'active' : ''}`}
                              onClick={() => {
                                setRole(key)
                                setOpen(false)
                                setShowViewSwitch(false)
                                const dest = {
                                  superadmin: '/superadmin', owner: '/admin',
                                  pharmacist: '/prescriptions', assistant: '/pos',
                                  supplier: '/supplier/dashboard', doctor: '/doctor/dashboard'
                                }
                                navigate(dest[key] || '/superadmin')
                              }}
                            >
                              <span className="material-icons" style={{ fontSize: 16 }}>{r.icon}</span>
                              <span>{r.label}</span>
                              {role === key && <span className="material-icons" style={{ fontSize: 14, marginLeft: 'auto', color: 'var(--primary)' }}>check_circle</span>}
                            </button>
                          ))}
                      </div>
                    )}
                  </>
                )}

                <div className="role-dropdown-divider" />

                <button className="role-option" onClick={handleSwitchAccount}>
                  <span className="material-icons" style={{ fontSize: 18 }}>manage_accounts</span>
                  <span>Switch Account</span>
                </button>

                <button className="role-option role-option-danger" onClick={handleSignOut}>
                  <span className="material-icons" style={{ fontSize: 18 }}>logout</span>
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <PharmacySelectModal isOpen={showBranchModal} onClose={() => setShowBranchModal(false)} />
    </header>
  )
}
