const express = require('express');
const { randomBytes } = require('node:crypto');
const Order = require('../models/Order');
const { protect, authorize } = require('../middleware/auth');
const { adjustOrderStock, orderError } = require('../services/orderInventory');

const router = express.Router();
const { endpoint, credentials, validPayment, settle, reconcile, releaseAttempt } = require('../services/paymentRecovery');
const configured = () => Boolean(process.env.SSLCOMMERZ_STORE_ID && process.env.SSLCOMMERZ_STORE_PASSWORD && process.env.PUBLIC_APP_URL);
const appUrl = path => new URL(path, process.env.PUBLIC_APP_URL).href;

router.get('/config', protect, (req, res) => res.json({ available: configured() }));

// Treat client redirects and IPNs as hints. Only the merchant validation API can settle an order.
router.post('/callback/:kind', express.urlencoded({ extended: false, limit: '32kb' }), async (req, res) => {
  if (!configured()) return res.sendStatus(503);
  const { tran_id: reference, val_id: validationId } = req.body || {};
  const order = typeof reference === 'string' && await Order.findOne({ 'gateway.reference': reference });
  if (!order) return res.sendStatus(404);
  try {
    if (validationId) {
      const query = new URLSearchParams({ ...credentials(), val_id: validationId, format: 'json' });
      const response = await fetch(endpoint() + '/validator/api/validationserverAPI.php?' + query, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) return res.sendStatus(502);
      const payment = await response.json();
      if (!validPayment(order, payment)) return res.sendStatus(409);
      await settle(order, payment);
    } else if (['fail', 'cancel'].includes(req.params.kind)) {
      await reconcile(order);
    } else return res.sendStatus(400);
    return req.params.kind === 'ipn' ? res.sendStatus(200) : res.redirect(303, appUrl('/orders'));
  } catch { return res.sendStatus(502); }
});

router.post('/:id', protect, authorize('Customer', 'Super Admin'), async (req, res) => {
  if (!configured()) return res.status(503).json({ message: 'Online payments are unavailable until the merchant gateway is configured.' });
  try {
    const reference = randomBytes(12).toString('hex');
    const order = await Order.db.transaction(async session => {
      const order = await Order.findOne({ _id: req.params.id, customer: req.user._id, status: 'Pending' }).session(session);
      if (!order || ['Cash', 'Cash on Delivery'].includes(order.paymentMethod)) throw orderError('Select an unpaid online order.');
      if (order.gateway?.reference) return order;
      if (!order.allocated) await adjustOrderStock(order, -1, session);
      order.allocated = true;
      order.gateway = { reference, initiatedAt: new Date() };
      return order.save({ session });
    });
    if (order.gateway.reference !== reference) {
      if (order.gateway.checkoutUrl) return res.json({ checkoutUrl: order.gateway.checkoutUrl });
      throw orderError('Payment initiation is pending. Check the order before retrying.', 409);
    }
    const callback = kind => appUrl('/api/payments/callback/' + kind);
    const payload = new URLSearchParams({ ...credentials(), total_amount: order.totalAmount.toFixed(2), currency: 'BDT',
      tran_id: reference, success_url: callback('success'), fail_url: callback('fail'), cancel_url: callback('cancel'), ipn_url: callback('ipn'),
      cus_name: req.user.name, cus_email: req.user.email, cus_phone: order.contactPhone || req.user.phone || '',
      cus_add1: order.deliveryAddress || req.user.address || 'Pickup', cus_city: 'Dhaka', cus_country: 'Bangladesh',
      shipping_method: 'NO', product_name: 'Pharmacy order', product_category: 'Retail', product_profile: 'general' });
    const response = await fetch(endpoint() + '/gwprocess/v4/api.php', { method: 'POST', body: payload, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw orderError('Gateway connection failed. Payment status needs reconciliation.', 502);
    const data = await response.json();
    if (data.status !== 'SUCCESS') {
      await releaseAttempt(order._id, reference);
      throw orderError('The payment gateway declined the checkout session.', 502);
    }
    const checkout = new URL(data.GatewayPageURL);
    if (checkout.protocol !== 'https:' || !/(^|\.)sslcommerz\.com$/i.test(checkout.hostname)) throw orderError('Invalid gateway redirect.', 502);
    const published = await Order.updateOne({ _id: order._id, status: 'Pending', 'gateway.reference': reference }, { $set: { 'gateway.checkoutUrl': checkout.href } });
    if (!published.matchedCount) throw orderError('Payment attempt expired. Please retry.', 409);
    return res.json({ checkoutUrl: checkout.href });
  } catch (error) { return res.status(error.status || 502).json({ message: error.message }); }
});

module.exports = router;
module.exports.validPayment = validPayment;
