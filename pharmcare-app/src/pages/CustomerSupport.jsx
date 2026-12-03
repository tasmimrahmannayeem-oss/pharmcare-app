import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../utils/api'

export default function CustomerSupport() {
  const [branches, setBranches] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api('/pharmacies', { signal: controller.signal })
      .then(data => { if (data) setBranches(data) })
      .catch(err => { if (!controller.signal.aborted) setError(err.message) })
    return () => controller.abort()
  }, [])

  return <section>
    <h1 className="page-title">Customer support</h1>
    <p>For help with an order, contact the pharmacy listed in <Link to="/orders">your orders</Link>.</p>
    <h2 className="section-title">Pharmacy contacts</h2>
    {error && <p role="alert">{error}</p>}
    {!branches && !error && <p>Loading pharmacies…</p>}
    {branches?.length === 0 && <p>No pharmacies are listed yet.</p>}
    {branches?.map(branch => <article key={branch._id} className="card">
      <h3>{branch.name}</h3>
      <p>{branch.address || branch.location}</p>
      {branch.contactPhone
        ? <a href={'tel:' + branch.contactPhone}>{branch.contactPhone}</a>
        : <p>No phone number listed.</p>}
    </article>)}
  </section>
}
