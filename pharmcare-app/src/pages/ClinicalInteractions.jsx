import { useState, useEffect } from 'react'
import { useRole } from '../context/RoleContext'
import ClinicalSafetyBanner from '../components/ClinicalSafetyBanner'

export default function ClinicalInteractions() {
  const { role, userData } = useRole()
  const [rules, setRules] = useState([])
  const [medicines, setMedicines] = useState([])
  const [selectedMedIds, setSelectedMedIds] = useState([])
  const [adHocAllergies, setAdHocAllergies] = useState('')
  const [medicineSearch, setMedicineSearch] = useState('')
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState('')
  const [checkResult, setCheckResult] = useState(null)
  const [search, setSearch] = useState('')
  const [showAddModal, setShowAddModal] = useState(false)
  const [ruleForm, setRuleForm] = useState({
    drugA: '', drugB: '', severity: 'Moderate', mechanism: '', clinicalEffect: '', recommendation: '', source: '', sourceReference: ''
  })

  const token = userData?.token || localStorage.getItem('token')

  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    const options = { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal }
    async function load() {
      const [rulesResponse, medicineResponse] = await Promise.all([
        fetch('/api/clinical/interactions?search=' + encodeURIComponent(search), options),
        fetch('/api/medicines', options)
      ])
      if (rulesResponse.ok) setRules((await rulesResponse.json()).rules || [])
      if (medicineResponse.ok) setMedicines(await medicineResponse.json())
    }
    load().catch(error => { if (!controller.signal.aborted) console.error(error) })
    return () => controller.abort()
  }, [search, token, revision])

  const handleRunCheck = async () => {
    setChecking(true)
    setCheckError('')
    setCheckResult(null)
    try {
      const res = await fetch('/api/clinical/check-interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          medicineIds: selectedMedIds,
          adHocAllergies: adHocAllergies.split(',').map(s => s.trim()).filter(Boolean)
        })
      })
      if (!res.ok) throw new Error('Check unavailable. Please try again.')
      setCheckResult(await res.json())
    } catch {
      setCheckError('Check unavailable. Please try again.')
    } finally {
      setChecking(false)
    }
  }

  const handleAddRule = async (e) => {
    e.preventDefault()
    const res = await fetch('/api/clinical/interactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(ruleForm)
    })
    if (res.ok) {
      setShowAddModal(false)
      setRuleForm({ drugA: '', drugB: '', severity: 'Moderate', mechanism: '', clinicalEffect: '', recommendation: '', source: '', sourceReference: '' })
      setRevision(value => value + 1)
    } else {
      const err = await res.json()
      alert(err.message || 'Failed to save rule')
    }
  }

  return (
    <div className="fade-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 className="page-title">Clinical Drug Interaction & Allergy Reference</h1>
          <p className="page-subtitle">Structured, source-cited interaction library and clinical regimen safety checker</p>
        </div>
        {['pharmacist', 'owner', 'superadmin'].includes(role) && (
          <button className="btn btn-primary btn-sm" onClick={() => setShowAddModal(true)}>
            <span className="material-icons" style={{ fontSize: 16 }}>add</span> Add Cited Rule
          </button>
        )}
      </div>

      {/* Interactive Checker Tool */}
      <div className="card" style={{ marginBottom: 24 }}>
        <h3 className="title-md" style={{ marginBottom: 12 }}>Interactive Interaction & Allergy Checker</h3>
        <fieldset disabled={checking} style={{ border: 0, padding: 0, margin: 0 }}>
        <input className="input" type="search" aria-label="Find a medicine" placeholder="Find by medicine or generic name" value={medicineSearch} onChange={e => setMedicineSearch(e.target.value)} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, maxHeight: 180, overflowY: 'auto' }}>
          {medicines.filter(m => selectedMedIds.includes(m._id) || [m.name, m.genericName].some(name => name?.toLowerCase().includes(medicineSearch.trim().toLowerCase()))).map(m => {
            const active = selectedMedIds.includes(m._id)
            return (
              <button key={m._id} type="button"
                className={`badge ${active ? 'badge-info' : 'badge-neutral'}`}
                style={{ cursor: 'pointer', padding: '6px 12px' }}
                aria-pressed={active}
                onClick={() => { setCheckResult(null); setSelectedMedIds(prev => active ? prev.filter(id => id !== m._id) : [...prev, m._id]) }}
              >
                {m.name} ({m.genericName || 'Generic'})
              </button>
            )
          })}
        </div>
        <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <input className="input" style={{ flex: 1 }} placeholder="Test patient allergies (e.g. Penicillin, Aspirin, Sulfa)" value={adHocAllergies} onChange={e => { setCheckResult(null); setAdHocAllergies(e.target.value) }} />
          <button className="btn btn-primary btn-sm" onClick={handleRunCheck} disabled={selectedMedIds.length === 0}>
            Check Safety
          </button>
        </div>
        </fieldset>
        {checkError && <p role="alert">{checkError}</p>}
        {checkResult && <ClinicalSafetyBanner clinicalResult={checkResult} />}
      </div>

      {/* Interaction Library Table */}
      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--outline-variant)', display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h3 className="title-md">Curated Interaction Rules ({rules.length})</h3>
          <input className="input" style={{ width: 260, padding: '6px 12px' }} placeholder="Filter by drug or effect..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Drug Pair</th><th>Severity</th><th>Clinical Effect & Recommendation</th><th>Citation / Source</th></tr></thead>
            <tbody>
              {rules.map(r => (
                <tr key={r._id}>
                  <td style={{ fontWeight: 700, textTransform: 'capitalize' }}>{r.drugA} + {r.drugB}</td>
                  <td><span className={`badge ${r.severity === 'Major' ? 'badge-error' : r.severity === 'Moderate' ? 'badge-warning' : 'badge-info'}`}>{r.severity}</span></td>
                  <td style={{ fontSize: '0.82rem' }}>
                    <div><strong>Effect:</strong> {r.clinicalEffect}</div>
                    <div style={{ color: 'var(--primary-container)', marginTop: 2 }}><strong>Guidance:</strong> {r.recommendation}</div>
                  </td>
                  <td style={{ fontSize: '0.78rem', color: 'var(--on-surface-variant)' }}>
                    <div>{r.source}</div>
                    <div>{r.sourceReference}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showAddModal && (
        <div className="modal-overlay" onClick={() => setShowAddModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 540 }}>
            <div className="section-header">
              <h2 className="section-title">Add Cited Drug Interaction Rule</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowAddModal(false)}><span className="material-icons">close</span></button>
            </div>
            <form onSubmit={handleAddRule} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="grid-3">
                <input className="input" required placeholder="Drug A generic" value={ruleForm.drugA} onChange={e => setRuleForm({ ...ruleForm, drugA: e.target.value })} />
                <input className="input" required placeholder="Drug B generic" value={ruleForm.drugB} onChange={e => setRuleForm({ ...ruleForm, drugB: e.target.value })} />
                <select className="input" value={ruleForm.severity} onChange={e => setRuleForm({ ...ruleForm, severity: e.target.value })}>
                  <option value="Major">Major</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Minor">Minor</option>
                </select>
              </div>
              <input className="input" required placeholder="Pharmacological mechanism" value={ruleForm.mechanism} onChange={e => setRuleForm({ ...ruleForm, mechanism: e.target.value })} />
              <input className="input" required placeholder="Clinical effect" value={ruleForm.clinicalEffect} onChange={e => setRuleForm({ ...ruleForm, clinicalEffect: e.target.value })} />
              <input className="input" required placeholder="Pharmacist recommendation" value={ruleForm.recommendation} onChange={e => setRuleForm({ ...ruleForm, recommendation: e.target.value })} />
              <div className="grid-2">
                <input className="input" required placeholder="Verifiable source (e.g. FDA Label, BNF)" value={ruleForm.source} onChange={e => setRuleForm({ ...ruleForm, source: e.target.value })} />
                <input className="input" placeholder="Section / Reference" value={ruleForm.sourceReference} onChange={e => setRuleForm({ ...ruleForm, sourceReference: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowAddModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Rule</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
