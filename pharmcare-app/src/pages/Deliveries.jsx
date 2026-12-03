import { useEffect, useState } from 'react'
import { useRole } from '../context/RoleContext'
import { api } from '../utils/api'

export default function Deliveries() {
  const { role } = useRole()
  const [board, setBoard] = useState(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    api('/orders/deliveries')
      .then(result => { if (active) setBoard(result) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [revision])
  async function submit(event, order) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setError('')
    try {
      const action = role === 'rider' ? 'deliver' : 'rider'
      await api('/orders/' + order._id + '/' + action, { method: 'PATCH', body: JSON.stringify(data) })
      setRevision(value => value + 1)
    } catch (err) { setError(err.message) }
  }
  return <main>
    <h1 className="page-title">Deliveries</h1>
    {error && <p role="alert">{error}</p>}
    {!board && !error && <p>Loading deliveries…</p>}
    {board?.orders.length === 0 && <p>No deliveries in your queue.</p>}
    {board?.orders.map(order => <section className="card" key={order._id}>
      <h2 className="section-title">{order.customerName || 'Customer'} · {order.status}</h2>
      <p>{order.deliveryAddress || 'Address unavailable'} {order.contactPhone}</p>
      {order.deliveryNotes && <p>{order.deliveryNotes}</p>}
      {order.paymentMethod === 'Cash on Delivery' && order.status !== 'Delivered' && <p>Collect ৳{order.totalAmount.toFixed(2)} on delivery.</p>}
      {order.deliveryProof?.receivedBy && <p>Received by {order.deliveryProof.receivedBy}</p>}
      {role === 'rider' && order.status === 'Dispatched' && <form onSubmit={e => submit(e, order)}>
        <label>Received by <input className="input" name="receivedBy" required maxLength={120} /></label>
        <button className="btn btn-primary">Confirm delivery and collection</button>
      </form>}
      {role !== 'rider' && order.status === 'Being Processed' && <form onSubmit={e => submit(e, order)}>
        <label>Branch rider <select className="input" name="rider" defaultValue="" required>
          <option value="">Select rider</option>
          {board.riders.filter(r => r.assignedPharmacy === order.pharmacy).map(r => <option key={r._id} value={r._id}>{r.name}</option>)}
        </select></label>
        <button className="btn btn-primary">Dispatch order</button>
      </form>}
    </section>)}
  </main>
}
