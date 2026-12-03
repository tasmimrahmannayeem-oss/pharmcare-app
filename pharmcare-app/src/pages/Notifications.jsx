import { useCallback, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '../context/RoleContext'

const typeIcons = {
  LOW_STOCK: 'inventory_2',
  EXPIRY_ALERT: 'schedule',
  ORDER_UPDATE: 'local_shipping',
  APPOINTMENT: 'calendar_month',
  REFILL_REMINDER: 'alarm',
  PREORDER_AVAILABLE: 'bookmark_added',
  SUBSCRIPTION_EXPIRY: 'workspace_premium',
  AD_APPROVAL: 'campaign',
  CLINICAL_ALERT: 'health_and_safety',
  SYSTEM: 'info'
}

export default function Notifications() {
  const { userData, role } = useRole()
  const navigate = useNavigate()
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [channels, setChannels] = useState(null)
  const [typeFilter, setTypeFilter] = useState('All')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [loading, setLoading] = useState(true)

  const token = userData?.token || localStorage.getItem('token')

  const fetchNotifications = useCallback(async () => {
    try {
      setLoading(true)
      const params = new URLSearchParams()
      if (typeFilter !== 'All') params.set('type', typeFilter)
      if (unreadOnly) params.set('unreadOnly', 'true')
      const res = await fetch(`/api/notifications?${params.toString()}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (res.ok) {
        const data = await res.json()
        setNotifications(data.notifications || [])
        setUnreadCount(data.unreadCount || 0)
        setChannels(data.channelCapabilities || null)
      }
    } catch (err) {
      console.error('Notification load error:', err)
    } finally {
      setLoading(false)
    }
  }, [token, typeFilter, unreadOnly])

  useEffect(() => {
    if (token) fetchNotifications()
  }, [typeFilter, unreadOnly, token, fetchNotifications])

  const handleMarkRead = async (id) => {
    await fetch(`/api/notifications/${id}/read`, {
      method: 'PATCH',
      headers: { 'Authorization': `Bearer ${token}` }
    })
    fetchNotifications()
  }

  const handleMarkAllRead = async () => {
    await fetch('/api/notifications/read-all', {
      method: 'PATCH',
      headers: { 'Authorization': `Bearer ${token}` }
    })
    fetchNotifications()
  }

  const handleSync = async () => {
    await fetch('/api/notifications/sync', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` }
    })
    fetchNotifications()
  }

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">Notification Centre</h1>
          <p className="page-subtitle">{unreadCount} unread alert(s) across orders, stock, expiry, appointments, refills & preorders</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {['owner', 'pharmacist', 'assistant', 'superadmin'].includes(role) && <button className="btn btn-ghost btn-sm" onClick={handleSync}>
            <span className="material-icons" style={{ fontSize: 16 }}>sync</span> Check Alerts
          </button>}
          <button className="btn btn-primary btn-sm" onClick={handleMarkAllRead} disabled={unreadCount === 0}>
            <span className="material-icons" style={{ fontSize: 16 }}>done_all</span> Mark All Read
          </button>
        </div>
      </div>

      {/* Honest Channel Status Banner */}
      {channels && (
        <div className="card" style={{ marginBottom: 16, padding: '12px 18px', display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>Delivery Channels:</span>
          <span className="badge badge-success">In-App: Active</span>
          <span className={`badge ${channels.email === 'not_configured' ? 'badge-neutral' : 'badge-info'}`}>
            Email: {channels.email === 'not_configured' ? 'Not Configured (SMTP env missing)' : channels.email}
          </span>
          <span className={`badge ${channels.sms === 'not_configured' ? 'badge-neutral' : 'badge-info'}`}>
            SMS: {channels.sms === 'not_configured' ? 'Not Configured (SMS gateway env missing)' : channels.sms}
          </span>
          <span className={`badge ${channels.push === 'not_configured' ? 'badge-neutral' : 'badge-info'}`}>
            Push: {channels.push === 'not_configured' ? 'Not Configured (VAPID env missing)' : channels.push}
          </span>
        </div>
      )}

      {/* Filter Bar */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        {['All', 'LOW_STOCK', 'EXPIRY_ALERT', 'ORDER_UPDATE', 'PREORDER_AVAILABLE', 'REFILL_REMINDER', 'APPOINTMENT', 'SUBSCRIPTION_EXPIRY', 'CLINICAL_ALERT'].map(t => (
          <button
            key={t}
            className={`badge ${typeFilter === t ? 'badge-info' : 'badge-neutral'}`}
            style={{ cursor: 'pointer', padding: '6px 12px' }}
            onClick={() => setTypeFilter(t)}
          >
            {t.replace('_', ' ')}
          </button>
        ))}
        <label style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
          <input type="checkbox" checked={unreadOnly} onChange={e => setUnreadOnly(e.target.checked)} />
          Unread only
        </label>
      </div>

      <div className="card" style={{ padding: 0 }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>Loading notifications...</div>
        ) : notifications.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--on-surface-variant)' }}>
            <span className="material-icons" style={{ fontSize: 44, opacity: 0.4 }}>notifications_none</span>
            <p style={{ marginTop: 8 }}>No notifications found for the selected filter.</p>
          </div>
        ) : notifications.map(n => (
          <div
            key={n._id}
            style={{
              display: 'flex', alignItems: 'flex-start', gap: 14, padding: '14px 20px',
              borderBottom: '1px solid rgba(196,197,213,0.3)',
              background: n.isRead ? 'transparent' : 'rgba(0,40,142,0.04)'
            }}
          >
            <div style={{
              width: 40, height: 40, borderRadius: 10, flexShrink: 0,
              background: n.severity === 'urgent' ? 'var(--error-container)' : n.severity === 'warning' ? 'var(--tertiary-fixed)' : 'var(--primary-fixed)',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <span className="material-icons" style={{ color: n.severity === 'urgent' ? 'var(--error)' : n.severity === 'warning' ? 'var(--tertiary-container)' : 'var(--primary-container)' }}>
                {typeIcons[n.type] || 'notifications'}
              </span>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: n.isRead ? 600 : 800, fontSize: '0.9375rem' }}>{n.title}</span>
                <span className="badge badge-neutral" style={{ fontSize: '0.68rem' }}>{n.type.replace('_', ' ')}</span>
                {!n.isRead && <span className="badge badge-info" style={{ fontSize: '0.68rem' }}>New</span>}
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--on-surface-variant)', marginTop: 4 }}>{n.message}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--outline)', marginTop: 4 }}>
                {new Date(n.createdAt).toLocaleString()}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {n.link && (
                <button className="btn btn-ghost btn-sm" onClick={() => { if (!n.isRead) handleMarkRead(n._id); navigate(n.link) }}>
                  Open →
                </button>
              )}
              {!n.isRead && (
                <button className="btn btn-secondary btn-sm" onClick={() => handleMarkRead(n._id)}>Mark Read</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
