const Order = require('../models/Order');
const { adjustOrderStock } = require('./orderInventory');

const endpoint = () => process.env.SSLCOMMERZ_MODE === 'live' ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com';
const credentials = () => ({ store_id: process.env.SSLCOMMERZ_STORE_ID, store_passwd: process.env.SSLCOMMERZ_STORE_PASSWORD });

function validPayment(order, payment) {
  return ['VALID', 'VALIDATED'].includes(payment.status) && String(payment.risk_level) === '0' &&
    payment.tran_id === order.gateway.reference && payment.currency === 'BDT' &&
    payment.amount != null && payment.amount !== '' && Number.isFinite(Number(payment.amount)) &&
    Math.round(Number(payment.amount) * 100) === Math.round(order.totalAmount * 100);
}

async function settle(order, payment) {
  await Order.updateOne({ _id: order._id, status: 'Pending', allocated: true, 'gateway.reference': payment.tran_id }, {
    $set: { status: 'Confirmed', paymentStatus: 'Paid', 'gateway.validatedAt': new Date(), 'gateway.bankTransaction': payment.bank_tran_id },
    $push: { statusTimeline: { status: 'Confirmed', note: 'Online payment verified.' } }
  });
}

async function releaseAttempt(id, reference, unpublishedOnly = false) {
  await Order.db.transaction(async session => {
    const filter = { _id: id, status: 'Pending', 'gateway.reference': reference };
    if (unpublishedOnly) filter['gateway.checkoutUrl'] = null;
    const order = await Order.findOne(filter).session(session);
    if (!order) return;
    if (order.allocated) await adjustOrderStock(order, 1, session);
    order.allocated = false;
    order.gateway = undefined;
    await order.save({ session });
  });
}

async function reconcile(order, unpublishedOnly = false) {
  const reference = order.gateway.reference;
  const query = new URLSearchParams({ ...credentials(), tran_id: reference, format: 'json' });
  const response = await fetch(endpoint() + '/validator/api/merchantTransIDvalidationAPI.php?' + query, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Payment status lookup failed');
  const result = await response.json();
  if (result.APIConnect !== 'DONE') throw new Error('Payment status lookup was inconclusive');
  const records = result.element ?? [];
  if (!Array.isArray(records) || records.some(record => record.tran_id !== reference)) return;
  const paid = records.find(record => validPayment(order, record));
  if (paid) await settle(order, paid);
  else if ((records.length || unpublishedOnly) && records.every(record => ['FAILED', 'CANCELLED'].includes(record.status))) {
    await releaseAttempt(order._id, reference, unpublishedOnly);
  }
}

async function recoverUnpublishedPayments() {
  if (!process.env.SSLCOMMERZ_STORE_ID || !process.env.SSLCOMMERZ_STORE_PASSWORD) return;
  const stale = Order.find({ status: 'Pending', 'gateway.reference': { $type: 'string' }, 'gateway.checkoutUrl': null,
    'gateway.initiatedAt': { $lt: new Date(Date.now() - 60000) } }).select('gateway totalAmount').cursor();
  for await (const order of stale) {
    try { await reconcile(order, true); }
    catch (error) { console.error('Payment recovery failed for order', order.id, error.message); }
  }
}

module.exports = { endpoint, credentials, validPayment, settle, releaseAttempt, reconcile, recoverUnpublishedPayments };
