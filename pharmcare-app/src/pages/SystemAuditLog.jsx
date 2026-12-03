import { useCallback, useState, useEffect } from 'react'
import { useRole } from '../context/RoleContext'

const statusBadge = { Success: 'badge-success', Warning: 'badge-warning', Failed: 'badge-error' }
const actionColor = {
  CREATE: 'var(--primary-container)',
  UPDATE: 'var(--secondary)',
  DELETE: 'var(--error)',
  VERIFY: 'var(--secondary)',
  APPROVE: 'var(--secondary)',
  REJECT: 'var(--error)',
  PRICE_CHANGE: '#d97706',
  STOCK_ADJUST: '#0284c7',
  BULK_IMPORT: 'var(--primary)',
  STATUS_CHANGE: 'var(--primary-container)',
  SUBSCRIPTION_CHANGE: '#7c3aed',
  AD_APPROVAL: '#0891b2',
  CLINICAL_REVIEW: '#dc2626',
  LOGIN_SUCCESS: 'var(--secondary)',
  LOGIN_FAILED: 'var(--error)',
  PASSWORD_RESET: '#d97706',
  PREORDER: '#0f766e',
  APPOINTMENT: '#2563eb'
}

export default function SystemAuditLog() {
  const { userData } = useRole()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [selectedDate, setSelectedDate] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [auditLogs, setAuditLogs] = useState([])
  const [loading, setLoading] = useState(true)

  const token = userData?.token || localStorage.getItem('token')

  const fetchLogs = useCallback(async () => {
    if (!token) return
    try {
      setLoading(true)
      const params = new URLSearchParams({ page: String(page), limit: '25' })
      if (filter !== 'All') params.set('status', filter)
      if (search.trim()) params.set('search', search.trim())
      if (selectedDate) params.set('date', selectedDate)

      const res = await fetch(`/api/audit-logs?${params.toString()}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (res.ok) {
        const data = await res.json()
        setAuditLogs(Array.isArray(data.logs) ? data.logs : [])
        setTotal(data.total || 0)
        setTotalPages(data.totalPages || 1)
      }
    } catch (err) {
      console.error('Failed to fetch audit logs:', err)
    } finally {
      setLoading(false)
    }
  }, [filter, page, search, selectedDate, token])

  useEffect(() => {
    fetchLogs()
  }, [filter, selectedDate, page, token, fetchLogs])

  const handleExportCSV = () => {
    const headers = ['Log ID', 'Timestamp', 'Actor', 'Role', 'Action', 'Resource Type', 'Details', 'IP Address', 'Status']
    const rows = auditLogs.map(l => [
      `LOG-${String(l._id).slice(-6).toUpperCase()}`,
      new Date(l.createdAt).toISOString(),
      `"${l.actorName}"`,
      `"${l.actorRole}"`,
      l.action,
      `"${l.resourceType}"`,
      `"${(l.resourceLabel || '').replace(/"/g, '""')}"`,
      l.ipAddress || 'internal',
      l.status
    ])
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n')
    const link = document.createElement('a')
    link.setAttribute('href', encodeURI(csvContent))
    link.setAttribute('download', `system_audit_log_${selectedDate || 'all'}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">System Audit Log</h1>
          <p className="page-subtitle">Immutable database-persisted trail of operational, clinical, and security events</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-ghost btn-sm" onClick={fetchLogs}>
            <span className="material-icons" style={{ fontSize: 18 }}>refresh</span> Refresh
          </button>
          <button className="btn btn-ghost btn-sm" onClick={handleExportCSV}>
            <span className="material-icons" style={{ fontSize: 18 }}>download</span> Export CSV
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <div className="input-icon-wrap" style={{ flex: 1, minWidth: 200 }}>
          <span className="material-icons icon">search</span>
          <input
            className="input"
            placeholder="Search actor, action, resource… (press Enter)"
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && (setPage(1), fetchLogs())}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="input-icon-wrap">
            <span className="material-icons icon">date_range</span>
            <input type="date" className="input" value={selectedDate} onChange={e => { setPage(1); setSelectedDate(e.target.value) }} />
          </div>
          {selectedDate && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setPage(1); setSelectedDate('') }}>All Dates</button>
          )}
          {['All', 'Success', 'Warning', 'Failed'].map(f => (
            <button key={f} className={`badge ${filter === f ? 'badge-info' : 'badge-neutral'}`}
              style={{ cursor: 'pointer', padding: '7px 12px', fontSize: '0.8rem' }}
              onClick={() => { setPage(1); setFilter(f) }}>{f}</button>
          ))}
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Timestamp / ID</th><th>User / Role</th><th>Action</th><th>Resource / Details</th><th>IP Address</th><th>Status</th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: 40 }}>Loading persistent audit records...</td></tr>
              ) : auditLogs.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--on-surface-variant)' }}>
                    <span className="material-icons" style={{ fontSize: 36, opacity: 0.5, marginBottom: 8, display: 'block' }}>history_toggle_off</span>
                    No audit records found matching current filters.
                  </td>
                </tr>
              ) : auditLogs.map(l => (
                <tr key={l._id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{new Date(l.createdAt).toLocaleTimeString()}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>
                      {new Date(l.createdAt).toLocaleDateString()} · LOG-{String(l._id).slice(-6).toUpperCase()}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{l.actorName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>{l.actorRole}</div>
                  </td>
                  <td>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, color: actionColor[l.action] || 'var(--primary)', padding: '4px 8px', background: 'var(--surface-high)', borderRadius: 4 }}>
                      {l.action}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.8125rem' }}>
                    <div style={{ fontWeight: 600 }}>{l.resourceLabel}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>{l.resourceType}</div>
                  </td>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.8125rem', color: 'var(--on-surface-variant)' }}>{l.ipAddress || 'internal'}</td>
                  <td><span className={`badge ${statusBadge[l.status] || 'badge-neutral'}`}>{l.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ padding: '12px 20px', borderTop: '1px solid var(--outline-variant)', fontSize: '0.8125rem', color: 'var(--on-surface-variant)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Showing {auditLogs.length} of {total} immutable records (Page {page} of {totalPages})</span>
          <div style={{ display: 'flex', gap: 12 }}>
            <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Previous</button>
            <button className="btn btn-ghost btn-sm" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Next</button>
          </div>
        </div>
      </div>
    </div>
  )
}
