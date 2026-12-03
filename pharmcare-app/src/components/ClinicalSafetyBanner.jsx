export default function ClinicalSafetyBanner({
  clinicalResult,
  loading = false,
  showDecisionControls = false,
  decision = '',
  setDecision = () => {},
  decisionNote = '',
  setDecisionNote = () => {},
  compact = false
}) {
  if (loading) {
    return (
      <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--surface-low)', fontSize: '0.8125rem', color: 'var(--on-surface-variant)', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="material-icons" style={{ fontSize: 18, color: 'var(--primary)' }}>health_and_safety</span>
        Running drug interaction & allergy check...
      </div>
    )
  }

  if (!clinicalResult) return null

  const { warningCount, warnings = [], allergyProfileStatus, dataSourceInfo } = clinicalResult

  if (warningCount === 0) {
    return (
      <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--secondary-fixed)', color: 'var(--secondary)', fontSize: '0.8125rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
          <span className="material-icons" style={{ fontSize: 18 }}>verified_user</span>
          <span>No known interactions or allergy conflicts detected in checked dataset</span>
        </div>
        {!compact && (
          <span style={{ fontSize: '0.72rem', opacity: 0.9 }}>
            {allergyProfileStatus} · Decision support only
          </span>
        )}
      </div>
    )
  }

  const sevColors = {
    Allergy: { bg: '#fef2f2', border: '#dc2626', badge: 'badge-error', icon: 'dangerous', text: '#991b1b' },
    Major: { bg: '#ffdad6', border: '#ba1a1a', badge: 'badge-error', icon: 'warning', text: '#8c1111' },
    Moderate: { bg: '#fef3c7', border: '#d97706', badge: 'badge-warning', icon: 'report_problem', text: '#92400e' },
    Minor: { bg: '#e0f2fe', border: '#0284c7', badge: 'badge-info', icon: 'info', text: '#075985' }
  }

  const topTheme = sevColors[clinicalResult.highestSeverity] || sevColors.Moderate

  return (
    <div style={{
      borderRadius: 12,
      border: `2px solid ${topTheme.border}`,
      background: topTheme.bg,
      padding: compact ? 12 : 16,
      display: 'flex',
      flexDirection: 'column',
      gap: 12
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="material-icons" style={{ color: topTheme.border, fontSize: 22 }}>{topTheme.icon}</span>
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.9375rem', color: topTheme.text }}>
              Clinical Safety Alert ({warningCount} {warningCount === 1 ? 'Warning' : 'Warnings'} · Highest: {clinicalResult.highestSeverity})
            </div>
            <div style={{ fontSize: '0.75rem', color: topTheme.text, opacity: 0.9 }}>
              {allergyProfileStatus}
            </div>
          </div>
        </div>
        <span className={`badge ${topTheme.badge}`}>Pharmacist Review Required</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {warnings.map((w, idx) => {
          const theme = sevColors[w.severity] || sevColors.Moderate
          return (
            <div key={idx} style={{ background: 'rgba(255,255,255,0.88)', borderRadius: 8, padding: '10px 12px', borderLeft: `4px solid ${theme.border}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a' }}>
                  {w.category}: {w.medicinesInvolved?.join(' + ')}
                  {w.allergen ? ` (Allergen: ${w.allergen})` : ''}
                </div>
                <span className={`badge ${theme.badge}`}>{w.severity}</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#334155', marginTop: 4 }}>{w.clinicalEffect}</div>
              {w.mechanism && (
                <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2 }}>
                  <strong>Mechanism:</strong> {w.mechanism}
                </div>
              )}
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: theme.text, marginTop: 4 }}>
                Action: {w.recommendation}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 4 }}>
                Source: {w.source}{w.sourceReference ? ` (${w.sourceReference})` : ''}
              </div>
            </div>
          )
        })}
      </div>

      {showDecisionControls && (
        <div style={{ background: 'rgba(255,255,255,0.92)', borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontWeight: 700, fontSize: '0.8125rem', color: '#0f172a' }}>
            Pharmacist Clinical Review Decision
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: 8 }}>
            <select className="input" style={{ padding: '8px 10px', fontSize: '0.8125rem' }} value={decision} onChange={e => setDecision(e.target.value)}>
              <option value="">Select review decision...</option>
              <option value="Approved After Review">Approved After Clinical Review</option>
              <option value="Modified">Regimen Modified / Patient Counselled</option>
              <option value="Rejected">Hold / Do Not Dispense</option>
            </select>
            <input
              className="input"
              style={{ padding: '8px 10px', fontSize: '0.8125rem' }}
              placeholder="Clinical note / pharmacist verification reason..."
              value={decisionNote}
              onChange={e => setDecisionNote(e.target.value)}
            />
          </div>
        </div>
      )}

      <div style={{ fontSize: '0.7rem', color: topTheme.text, lineHeight: 1.4, borderTop: '1px solid rgba(0,0,0,0.08)', paddingTop: 6 }}>
        <strong>Clinical Disclaimer & Data Scope:</strong> {dataSourceInfo?.limitations || 'Automated interaction checks are decision-support aids only and do not replace professional clinical judgment.'}
      </div>
    </div>
  )
}
