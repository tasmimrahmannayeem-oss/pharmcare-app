import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '../context/RoleContext'

export default function SmartInsights() {
  const { userData } = useRole()
  const navigate = useNavigate()
  const [pharmacyName, setPharmacyName] = useState('')
  const [insights, setInsights] = useState(null)
  const [medicines, setMedicines] = useState([])
  const [selectedMedId, setSelectedMedId] = useState('')
  const [suppliers, setSuppliers] = useState([])
  const [selectedSupplier, setSelectedSupplier] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [entitlementError, setEntitlementError] = useState(null)
  const [requestMsg, setRequestMsg] = useState('')

  const token = userData?.token || localStorage.getItem('token')
  const pharmacyId = userData?.assignedPharmacy
    ? (typeof userData.assignedPharmacy === 'object' ? userData.assignedPharmacy._id : userData.assignedPharmacy)
    : ''

  useEffect(() => {
    const fetchMeta = async () => {
      if (!token) return
      try {
        if (pharmacyId) {
          const pRes = await fetch(`/api/pharmacies/${pharmacyId}`, { headers: { 'Authorization': `Bearer ${token}` } })
          if (pRes.ok) {
            const pData = await pRes.json()
            setPharmacyName(pData.name || '')
          }
        } else {
          setPharmacyName('All Branches')
        }
        const mRes = await fetch(`/api/medicines${pharmacyId ? `?pharmacy=${pharmacyId}` : ''}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
        if (mRes.ok) {
          const mData = await mRes.json()
          setMedicines(Array.isArray(mData) ? mData : [])
        }
        const uRes = await fetch('/api/users', { headers: { 'Authorization': `Bearer ${token}` } })
        if (uRes.ok) {
          const uData = await uRes.json()
          const supList = Array.isArray(uData) ? uData.filter(u => u.role === 'Supplier' && u.isApproved) : []
          setSuppliers(supList)
          if (supList.length > 0) setSelectedSupplier(supList[0]._id)
        }
      } catch (error) { console.error(error) }
    }
    fetchMeta()
  }, [pharmacyId, token])

  useEffect(() => {
    const fetchInsights = async () => {
      if (!userData) return
      try {
        setLoading(true)
        setError(null)
        setEntitlementError(null)
        const params = new URLSearchParams()
        if (pharmacyId) params.set('pharmacyId', pharmacyId)
        if (selectedMedId) params.set('medicineId', selectedMedId)
        const qs = params.toString() ? `?${params.toString()}` : ''

        const res = await fetch(`/api/ml/insights${qs}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
        const json = await res.json()
        if (res.status === 403 && json.code) {
          setEntitlementError(json)
          return
        }
        if (res.ok) {
          setInsights(json.success ? json.data : (json.data || json))
        } else {
          throw new Error(json.message || 'Failed to fetch insights')
        }
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }
    fetchInsights()
  }, [userData, pharmacyId, selectedMedId, token])

  const handleQuickRestock = async (item) => {
    const supId = item.supplierId || selectedSupplier
    if (!supId) {
      alert('No approved supplier found. Please add or select a supplier in Supplier Management.')
      navigate('/suppliers')
      return
    }
    if (!item.recommendedReorder || item.recommendedReorder <= 0) return

    try {
      const res = await fetch('/api/suppliers/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          supplier: supId,
          items: [{ medicine: item.medicineId, quantity: item.recommendedReorder }],
          notes: `Forecast-driven restock (${item.urgency} urgency; ~${item.daysUntilStockout}d stockout)`
        })
      })
      const data = await res.json()
      if (res.ok) {
        setRequestMsg(`Restock PO requested for ${item.name} (+${item.recommendedReorder} units).`)
        setTimeout(() => setRequestMsg(''), 4000)
      } else {
        alert(data.message || 'Failed to submit restock request')
      }
    } catch {
      alert('Network error submitting restock request')
    }
  }

  if (loading) {
    return (
      <div className="fade-up" style={{ padding: 40, textAlign: 'center', color: 'var(--on-surface-variant)' }}>
        <div style={{ display: 'inline-block', width: 40, height: 40, borderRadius: '50%', border: '3px solid rgba(6, 182, 212, 0.2)', borderTopColor: '#06b6d4', animation: 'spin 1s linear infinite' }}></div>
        <p style={{ marginTop: 16 }}>Running EMA + Regression Demand Analysis...</p>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  if (entitlementError) {
    return (
      <div className="fade-up card text-center" style={{ padding: 50 }}>
        <span className="material-icons" style={{ fontSize: 56, color: 'var(--tertiary-container)' }}>workspace_premium</span>
        <h2 style={{ marginTop: 14 }}>Demand Forecasting Locked ({entitlementError.currentTier} Plan)</h2>
        <p style={{ color: 'var(--on-surface-variant)', maxWidth: 460, margin: '8px auto 20px' }}>{entitlementError.message}</p>
        <button className="btn btn-primary" onClick={() => navigate('/pharmacy-subscription')}>View Pharmacy Subscription</button>
      </div>
    )
  }

  if (error || !insights) {
    return (
      <div className="fade-up" style={{ padding: 40, textAlign: 'center' }}>
        <span className="material-icons" style={{ fontSize: 48, color: 'var(--on-surface-variant)', opacity: 0.5 }}>psychology</span>
        <h2 style={{ marginTop: 16, color: 'var(--on-surface)' }}>No AI Data Available</h2>
        <p style={{ color: 'var(--on-surface-variant)' }}>{error || "We couldn't load the smart insights for this pharmacy."}</p>
      </div>
    )
  }

  const activeForecast = selectedMedId && insights.medicineForecast ? insights.medicineForecast : insights.forecast
  const sufficiency = activeForecast?.dataSufficiency
  const maxDailyRevenue = Math.max(
    ...(activeForecast?.historicalData?.map(d => d.revenue) || [0]),
    ...(activeForecast?.forecast?.map(d => d.revenue) || [0]),
    1
  )

  const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const daysOfWeekShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h1 className="page-title">Demand Forecasting & Smart Insights</h1>
            <span className="badge badge-info">EMA + Linear Regression</span>
          </div>
          <p className="page-subtitle">Pharmacy & medicine-level forecasting · {pharmacyName || 'Assigned Branch'}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select className="input" style={{ width: 240, padding: '8px 12px', fontSize: '0.85rem' }} value={selectedMedId} onChange={e => setSelectedMedId(e.target.value)}>
            <option value="">All Pharmacy Medicines (Aggregate)</option>
            {medicines.map(m => (
              <option key={m._id} value={m._id}>{m.name} ({m.genericName || 'Generic'})</option>
            ))}
          </select>
          {suppliers.length > 0 && (
            <select className="input" style={{ width: 200, padding: '8px 12px', fontSize: '0.85rem' }} value={selectedSupplier} onChange={e => setSelectedSupplier(e.target.value)}>
              {suppliers.map(s => <option key={s._id} value={s._id}>Supplier: {s.name}</option>)}
            </select>
          )}
        </div>
      </div>

      {requestMsg && (
        <div style={{ background: 'var(--secondary-fixed)', color: 'var(--secondary)', padding: '10px 16px', borderRadius: 10, marginBottom: 16, fontWeight: 600 }}>
          ✓ {requestMsg}
        </div>
      )}

      {/* Data Sufficiency & Methodology Disclosure */}
      {sufficiency && (
        <div className="card" style={{
          marginBottom: 20, padding: '12px 18px',
          background: sufficiency.level === 'insufficient' ? 'var(--error-container)' : sufficiency.level === 'limited' ? 'var(--tertiary-fixed)' : 'var(--surface-lowest)',
          borderLeft: `4px solid ${sufficiency.level === 'insufficient' ? 'var(--error)' : sufficiency.level === 'limited' ? 'var(--tertiary-container)' : '#06b6d4'}`
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>
              <span style={{ textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.05em', marginRight: 8 }}>
                Data Confidence: {sufficiency.level}
              </span>
              {sufficiency.message}
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>
              Method: {activeForecast?.methodology || 'EMA (7d) + Linear Regression'}
            </span>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid-4" style={{ marginBottom: 24 }}>
        <div className="stat-card" style={{ background: 'linear-gradient(135deg, #0891b2, #06b6d4)', color: 'white' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="material-icons" style={{ color: 'white', fontSize: 22 }}>trending_up</span>
            </div>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'rgba(255,255,255,0.9)', background: 'rgba(255,255,255,0.2)', padding: '3px 8px', borderRadius: 999 }}>
              {activeForecast?.growthPercentage > 0 ? '+' : ''}{activeForecast?.growthPercentage || 0}%
            </span>
          </div>
          <div style={{ fontFamily: 'var(--font-headline)', fontSize: '1.75rem', fontWeight: 800, marginTop: 10 }}>
            ৳{((activeForecast?.predictedRevenue?.weekly || 0) / 1000).toFixed(1)}k
          </div>
          <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.85)' }}>
            Predicted Revenue (Next 7d){selectedMedId ? ' · Selected SKU' : ''}
          </div>
        </div>

        <div className="stat-card">
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--error-container)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="material-icons" style={{ color: 'var(--error)', fontSize: 22 }}>warning</span>
          </div>
          <div className="stat-value" style={{ fontSize: '1.75rem' }}>{insights.summaryStats?.itemsNeedingRestock || 0}</div>
          <div className="stat-label">Stockout / Expiry Alerts</div>
        </div>

        <div className="stat-card">
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--tertiary-fixed)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="material-icons" style={{ color: 'var(--tertiary-container)', fontSize: 22 }}>inventory_2</span>
          </div>
          <div className="stat-value" style={{ fontSize: '1.75rem' }}>{insights.summaryStats?.overstockCount || 0}</div>
          <div className="stat-label">Overstock Risk SKUs</div>
        </div>

        <div className="stat-card">
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--secondary-fixed)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="material-icons" style={{ color: 'var(--secondary)', fontSize: 22 }}>event</span>
          </div>
          <div className="stat-value" style={{ fontSize: '1.5rem' }}>
            {Object.entries(insights.seasonalTrends?.dayRevenue || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || '—'}
          </div>
          <div className="stat-label">Peak Sales Day</div>
        </div>
      </div>

      <div className="grid-2" style={{ gap: 24, marginBottom: 24 }}>
        {/* Historical Actuals vs AI Forecast Chart */}
        <div className="card">
          <div className="section-header">
            <h3 className="section-title">Actual Sales vs Predicted Forecast</h3>
            <span className="badge" style={{ background: 'rgba(6, 182, 212, 0.1)', color: '#06b6d4' }}>
              {selectedMedId ? 'Medicine Forecast' : 'Branch Forecast'}
            </span>
          </div>
          <div className="chart-scroll-wrap">
            <div className="chart-inner-wrap" style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 200, paddingBottom: 8, marginTop: 16 }}>
              {activeForecast?.historicalData?.slice(-7).map((d, i) => (
                <div key={`hist-${i}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end', opacity: 0.7 }}>
                  <span style={{ fontSize: '0.65rem', fontWeight: 600, color: 'var(--on-surface-variant)' }}>৳{(d.revenue / 1000).toFixed(1)}k</span>
                  <div style={{ width: '100%' }}>
                    <div style={{ height: `${Math.max(4, (d.revenue / maxDailyRevenue) * 145)}px`, background: 'var(--primary)', borderRadius: '4px 4px 0 0' }} />
                  </div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--on-surface-variant)', fontWeight: 500 }}>
                    {new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' })}
                  </span>
                </div>
              ))}
              <div style={{ width: 1, height: '100%', background: 'var(--outline-variant)', margin: '0 4px' }}></div>
              {activeForecast?.forecast?.map((d, i) => (
                <div key={`pred-${i}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#06b6d4' }}>৳{(d.revenue / 1000).toFixed(1)}k</span>
                  <div style={{ width: '100%' }}>
                    <div style={{
                      height: `${Math.max(4, (d.revenue / maxDailyRevenue) * 145)}px`,
                      background: 'linear-gradient(180deg, rgba(6, 182, 212, 0.8), rgba(6, 182, 212, 0.2))',
                      borderRadius: '4px 4px 0 0',
                      borderTop: '2px dashed #06b6d4'
                    }} />
                  </div>
                  <span style={{ fontSize: '0.68rem', color: '#0891b2', fontWeight: 600 }}>
                    {new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' })}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>
            <span>Solid Blue = Actual Historical Sales</span>
            <span>Dashed Cyan = Model Prediction ({activeForecast?.predictedUnits?.weekly || 0} units/7d)</span>
          </div>
        </div>

        {/* Demand Heatmap */}
        <div className="card">
          <h3 className="section-title" style={{ marginBottom: 16 }}>Demand Heatmap by Day of Week</h3>
          <div className="chart-scroll-wrap">
            <div className="chart-inner-wrap" style={{ display: 'flex', gap: 8, height: 180 }}>
              {daysOfWeek.map((day, i) => {
                const rev = insights.seasonalTrends?.dayRevenue?.[day] || 0
                const cnt = insights.seasonalTrends?.dayCounts?.[day] || 0
                const allVals = Object.values(insights.seasonalTrends?.dayRevenue || {})
                const maxVal = allVals.length > 0 ? Math.max(...allVals) : 1
                const intensity = maxVal > 0 ? Math.min(1, Math.max(0.15, rev / maxVal)) : 0.15
                return (
                  <div key={day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <div style={{
                      flex: 1, width: '100%', borderRadius: 'var(--radius-sm)',
                      background: `linear-gradient(180deg, rgba(6, 182, 212, ${Math.min(1, intensity + 0.2)}), rgba(6, 182, 212, ${Math.max(0.1, intensity * 0.35)}))`,
                      border: '1px solid rgba(6, 182, 212, 0.25)',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 4
                    }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: intensity > 0.45 ? 'white' : '#0891b2' }}>
                        {rev >= 1000 ? `৳${(rev / 1000).toFixed(1)}k` : `৳${Math.round(rev)}`}
                      </span>
                      <span style={{ fontSize: '0.65rem', color: intensity > 0.45 ? 'rgba(255,255,255,0.85)' : 'var(--on-surface-variant)' }}>{cnt} orders</span>
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)', fontWeight: 600 }}>{daysOfWeekShort[i]}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Full Medicine-Specific Restock, Stockout, Overstock & Expiry Analysis Table */}
      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h3 className="title-md">Medicine-Specific Demand, Restock & Expiry Recommendations</h3>
            <p style={{ fontSize: '0.78rem', color: 'var(--on-surface-variant)' }}>
              Combines 60-day consumption velocity, safety stock, overstock thresholds, and expiry dates.
            </p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/suppliers')}>Supplier Portal →</button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Medicine</th>
                <th>Current Stock</th>
                <th>Consumption / 7d Forecast</th>
                <th>Stockout / Overstock</th>
                <th>Expiry Awareness</th>
                <th>Suggested Reorder</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {(insights.restock || []).length === 0 ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', padding: 32 }}>No medicines found for this branch.</td></tr>
              ) : insights.restock.map(item => (
                <tr key={item.medicineId}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{item.name}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>{item.genericName || '—'}</div>
                  </td>
                  <td style={{ fontWeight: 700 }}>{item.currentStock}</td>
                  <td>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>{item.dailyConsumption}/day</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>
                      {item.hasEnoughHistory ? `Est. 7d: ${item.predicted7DayDemand} · 30d: ${item.predicted30DayDemand}` : 'Low history (insufficient orders)'}
                    </div>
                  </td>
                  <td>
                    <span className={`badge ${item.stockoutRisk === 'high' ? 'badge-error' : item.stockoutRisk === 'medium' ? 'badge-warning' : 'badge-success'}`}>
                      {item.daysUntilStockout >= 999 ? 'No sales' : `${item.daysUntilStockout}d supply`}
                    </span>
                    {item.overstockRisk && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--tertiary-container)', marginTop: 4, fontWeight: 600 }}>
                        Overstock: {item.overstockNote}
                      </div>
                    )}
                  </td>
                  <td>
                    {item.expiryRecommendation ? (
                      <span style={{ fontSize: '0.74rem', color: 'var(--error)', fontWeight: 600 }}>{item.expiryRecommendation}</span>
                    ) : (
                      <span style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>
                        {item.daysToExpiry !== null ? `${item.daysToExpiry}d to expiry` : 'OK'}
                      </span>
                    )}
                  </td>
                  <td style={{ fontWeight: 800, color: item.recommendedReorder > 0 ? 'var(--primary-container)' : 'var(--on-surface-variant)' }}>
                    {item.recommendedReorder > 0 ? `+${item.recommendedReorder}` : '0'}
                  </td>
                  <td>
                    {item.recommendedReorder > 0 ? (
                      <button className="btn btn-primary btn-sm" onClick={() => handleQuickRestock(item)}>
                        Request Restock
                      </button>
                    ) : (
                      <span className="badge badge-neutral">Optimal</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
