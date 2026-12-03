import { useEffect, useId, useRef, useState } from 'react'
import './MedicineDropdown.css'

export default function MedicineDropdown({ medicines, selectedIds, onToggle }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const container = useRef(null)
  const trigger = useRef(null)
  const search = useRef(null)
  const panelId = useId()
  const selected = medicines.filter(m => selectedIds.includes(m._id))
  const term = query.trim().toLowerCase()
  const matches = medicines.filter(m => [m.name, m.genericName].some(value => value?.toLowerCase().includes(term)))

  useEffect(() => {
    if (!open) return
    search.current?.focus()
    function dismiss(event) {
      if (!container.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  return (
    <div className="medicine-picker">
      <div className="medicine-picker-anchor" ref={container}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
        onKeyDown={event => {
          if (open && event.key === 'Escape') {
            event.preventDefault()
            trigger.current.focus()
            setOpen(false)
          }
        }}>
        <button type="button" ref={trigger} className="input medicine-picker-trigger"
          aria-expanded={open} aria-controls={panelId}
          onClick={() => { setQuery(''); setOpen(!open) }}>
          <span>{selected.length ? `Select medicines (${selected.length} selected)` : 'Select medicines'}</span>
          <span className="material-icons" aria-hidden="true">{open ? 'expand_less' : 'expand_more'}</span>
        </button>
        <div id={panelId} className="medicine-picker-panel" hidden={!open}>
          {open && <>
            <input ref={search} className="input" type="search" aria-label="Find a medicine"
              placeholder="Search by medicine or generic name" value={query} onChange={e => setQuery(e.target.value)} />
            <div className="medicine-picker-options" role="group" aria-label="Medicines">
              {matches.map(m => (
                <label key={m._id}>
                  <input type="checkbox" checked={selectedIds.includes(m._id)} onChange={() => onToggle(m._id)} />
                  <span>{m.name}{m.genericName && m.genericName !== m.name && ` (${m.genericName})`}</span>
                </label>
              ))}
              {!matches.length && <p role="status">{term ? 'No matching medicines.' : 'No medicines available.'}</p>}
            </div>
          </>}
        </div>
      </div>
      {selected.length > 0 && <div className="medicine-picker-selected" aria-label="Selected medicines">
        {selected.map(m => <button key={m._id} type="button" className="badge badge-info"
          aria-label={'Remove ' + m.name} onClick={() => onToggle(m._id)}>
          {m.name} <span aria-hidden="true">×</span>
        </button>)}
      </div>}
    </div>
  )
}
