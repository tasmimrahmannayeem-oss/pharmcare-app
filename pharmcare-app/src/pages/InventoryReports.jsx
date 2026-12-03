import { useState, useEffect } from 'react'
import { useRole } from '../context/RoleContext'
import { exportToCSV } from '../utils/csvExport'

export default function InventoryReports() {
  const { userData } = useRole()
  const [pharmacyName, setPharmacyName] = useState('')
  const [medicines, setMedicines] = useState([])
  const [orders, setOrders] = useState([])
  const [restockData, setRestockData] = useState([])
  const [loading, setLoading] = useState(true)

  const token = userData?.token || localStorage.getItem('token')
  const pharmacyId = userData?.assignedPharmacy
    ? (typeof userData.assignedPharmacy === 'object' ? userData.assignedPharmacy._id : userData.assignedPharmacy)
    : ''

  useEffect(() => {
    const loadAll = async () => {
      if (!token) return
      setLoading(true)
      const headers = { 'Authorization': `Bearer ${token}` }
      try {
        if (pharmacyId) {
          const pRes = await fetch(`/api/pharmacies/${pharmacyId}`, { headers })
          if (pRes.ok) {
            const p = await pRes.json()
            setPharmacyName(p.name || '')
          }
        }
        const [mRes, oRes, rRes] = await Promise.all([
          fetch(`/api/medicines${pharmacyId ? `?pharmacy=${pharmacyId}` : ''}`, { headers }),
          fetch(`/api/orders${pharmacyId ? `?pharmacy=${pharmacyId}` : ''}`, { headers }),
          fetch(`/api/ml/restock${pharmacyId ? `?pharmacyId=${pharmacyId}` : ''}`, { headers })
        ])
        if (mRes.ok) setMedicines(await mRes.json())
        if (oRes.ok) setOrders(await oRes.json())
        if (rRes.ok) {
          const rJson = await rRes.json()
          setRestockData(Array.isArray(rJson.data) ? rJson.data : [])
        }
      } catch (err) {
        console.error('Inventory report load error:', err)
      } finally {
        setLoading(false)
      }
    }
    loadAll()
  }, [pharmacyId, token])

  // Real calculated metrics
  const totalStockValue = medicines.reduce((sum, m) => sum + (m.stockQuantity || 0) * (m.sellPrice || 0), 0)
  const validOrders = orders.filter(o => !['Cancelled', 'Rejected'].includes(o.status))
  const totalDispensed = validOrders.reduce(
    (sum, o) => sum + (o.medicines || []).reduce((s, it) => s + (it.quantity || 0), 0),
    0
  )

  const now = new Date()
  const expiredValue = medicines
    .filter(m => m.expiryDate && new Date(m.expiryDate) <= now)
    .reduce((sum, m) => sum + (m.stockQuantity || 0) * (m.purchasePrice || 0), 0)

  const expiringSoon = medicines
    .map(m => ({
      ...m,
      days: m.expiryDate ? Math.ceil((new Date(m.expiryDate) - now) / (1000 * 60 * 60 * 24)) : 999
    }))
    .filter(m => m.days <= 30)
    .sort((a, b) => a.days - b.days)
    .slice(0, 6)

  // Compute top dispensed medications dynamically from orders
  const medSalesMap = {}
  validOrders.forEach(o => {
    (o.medicines || []).forEach(it => {
      const id = it.medicine?._id || it.medicine
      const name = it.medicine?.name || 'Medicine'
      if (!id) return
      if (!medSalesMap[id]) medSalesMap[id] = { name, dispensed: 0, revenue: 0 }
      medSalesMap[id].dispensed += it.quantity || 0
      medSalesMap[id].revenue += (it.price || 0) * (it.quantity || 0)
    })
  })
  const topMeds = Object.values(medSalesMap).sort((a, b) => b.dispensed - a.dispensed).slice(0, 5)
  const maxDispensed = topMeds[0]?.dispensed || 1

  const deadStockCount = restockData.filter(r => r.overstockRisk).length

  const handleExportCSV = () => {
    const headers = ['Name', 'Generic Name', 'Batch Number', 'Stock Quantity', 'Purchase Price', 'Sell Price', 'Expiry Date']
    const rows = medicines.map(m => ({
      name: m.name,
      genericname: m.genericName || '',
      batchnumber: m.batchNumber,
      stockquantity: m.stockQuantity,
      purchaseprice: m.purchasePrice,
      sellprice: m.sellPrice,
      expirydate: m.expiryDate ? new Date(m.expiryDate).toISOString().split('T')[0] : ''
    }))
    exportToCSV(rows, 'Inventory_Health_Report', headers)
  }

  return (
    <div className="fade-up print-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">Inventory Reports</h1>
          <p className="page-subtitle">Live data · {pharmacyName || 'Assigned Branch'} · {medicines.length} SKUs</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }} className="no-print">
          <button className="btn btn-ghost btn-sm" onClick={handleExportCSV}><span className="material-icons" style={{ fontSize: 16 }}>table_view</span> Export CSV</button>
          <button className="btn btn-primary btn-sm" onClick={() => window.print()}><span className="material-icons" style={{ fontSize: 16 }}>download</span> Print / PDF</button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid-4" style={{ marginBottom: 28 }}>
        {[
          { label: 'Total Stock Retail Value', val: `৳${Math.round(totalStockValue).toLocaleString()}`, icon: 'account_balance_wallet', bg: 'var(--primary-fixed)', ic: 'var(--primary-container)' },
          { label: 'Units Dispensed (History)', val: totalDispensed.toLocaleString(), icon: 'medication', bg: 'var(--secondary-fixed)', ic: 'var(--secondary)' },
          { label: 'Overstock / Slow Items', val: deadStockCount, icon: 'inventory', bg: 'var(--surface-high)', ic: 'var(--on-surface-variant)' },
          { label: 'Expired Stock Cost', val: `৳${Math.round(expiredValue).toLocaleString()}`, icon: 'delete_sweep', bg: 'var(--error-container)', ic: 'var(--error)' },
        ].map(s => (
          <div className="stat-card" key={s.label}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: s.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="material-icons" style={{ color: s.ic, fontSize: 22 }}>{s.icon}</span>
            </div>
            <div className="stat-value" style={{ fontSize: '1.75rem' }}>{loading ? '—' : s.val}</div>
            <div className="stat-label">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="grid-2" style={{ gap: 24 }}>
        {/* Top dispensed medications */}
        <div className="card">
          <div className="section-header">
            <h3 className="section-title">Top Dispensed Medications</h3>
            <span className="badge badge-info">Live Orders</span>
          </div>
          {topMeds.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--on-surface-variant)' }}>No dispensed order data yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {topMeds.map((m, i) => (
                <div key={m.name + i}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <div>
                      <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{m.name}</span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)', marginLeft: 8 }}>#{i + 1}</span>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--primary-container)' }}>৳{Math.round(m.revenue).toLocaleString()}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--on-surface-variant)' }}>{m.dispensed} units</div>
                    </div>
                  </div>
                  <div style={{ height: 8, background: 'var(--surface-high)', borderRadius: 999 }}>
                    <div style={{ height: '100%', borderRadius: 999, width: `${Math.round((m.dispensed / maxDispensed) * 100)}%`, background: 'linear-gradient(90deg, var(--primary), var(--primary-container))' }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Expiring soon */}
        <div className="card">
          <div className="section-header">
            <h3 className="section-title">Expiring Within 30 Days</h3>
            <span className="badge badge-warning">{expiringSoon.length} Batch(es)</span>
          </div>
          {expiringSoon.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--secondary)' }}>No batches expiring within 30 days.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {expiringSoon.map(e => (
                <div key={e._id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: e.days <= 0 ? 'var(--error-container)' : 'var(--tertiary-fixed)', borderRadius: 'var(--radius-sm)' }}>
                  <span className="material-icons" style={{ color: e.days <= 0 ? 'var(--error)' : 'var(--tertiary-container)', fontSize: 20 }}>schedule</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{e.name} ({e.batchNumber})</div>
                    <div style={{ fontSize: '0.75rem', color: e.days <= 0 ? 'var(--error)' : 'var(--tertiary-container)' }}>
                      Expires {new Date(e.expiryDate).toLocaleDateString()} · {e.stockQuantity} units
                    </div>
                  </div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--error)' }}>
                    {e.days <= 0 ? 'EXPIRED' : `${e.days}d`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* AI Restock Predictions */}
      {restockData.length > 0 && (
        <div className="card" style={{ marginTop: 24, padding: 0 }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)', display: 'flex', justifyContent: 'space-between' }}>
            <h3 className="section-title">Restock & Expiry Velocity Summary</h3>
            <span className="badge badge-info">Smart Restock</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Medicine Name</th><th>Current Stock</th><th>Consumption Rate</th><th>Days Until Stockout</th><th>Recommended Qty</th><th>Status</th></tr>
              </thead>
              <tbody>
                {restockData.map((item, idx) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: 600 }}>{item.name}</td>
                    <td>{item.currentStock} units</td>
                    <td style={{ color: 'var(--on-surface-variant)' }}>~{item.dailyConsumption} units/day</td>
                    <td style={{ fontWeight: 600, color: item.daysUntilStockout <= 7 ? 'var(--error)' : item.daysUntilStockout <= 14 ? '#f59e0b' : '#10b981' }}>
                      {item.daysUntilStockout >= 999 ? 'No recent sales' : `${item.daysUntilStockout} days`}
                    </td>
                    <td style={{ fontWeight: 700, color: 'var(--primary-container)' }}>+{item.recommendedReorder}</td>
                    <td>
                      <span className={`badge ${item.urgency === 'critical' ? 'badge-error' : item.urgency === 'warning' ? 'badge-warning' : 'badge-success'}`}>
                        {item.urgency}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
