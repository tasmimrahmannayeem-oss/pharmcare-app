const { before, after, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const app = require('../server');
const User = require('../models/User');
const Order = require('../models/Order');
const Pharmacy = require('../models/Pharmacy');
const Medicine = require('../models/Medicine');
const { recoverUnpublishedPayments } = require('../services/paymentRecovery');

const http = global.fetch;
let replica, server, origin, token, customer, medicine, order;
const pharmacy = new mongoose.Types.ObjectId();
before(async () => {
  Object.assign(process.env, { JWT_SECRET: 'local-test-only', SSLCOMMERZ_STORE_ID: 'test',
    SSLCOMMERZ_STORE_PASSWORD: 'test', PUBLIC_APP_URL: 'http://localhost' });
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replica.getUri());
  customer = await User.create({ name: 'Buyer', email: 'buyer@example.test', password: 'test', isApproved: true });
  token = jwt.sign({ id: customer.id }, process.env.JWT_SECRET);
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (replica) await replica.stop();
});
function newOrder() {
  return Order.create({ customer: customer._id, pharmacy, medicines: [{ medicine: medicine._id, quantity: 1, price: 100 }],
    totalAmount: 100, paymentMethod: 'Online payment' });
}
beforeEach(async () => {
  await Order.deleteMany({});
  medicine = await Medicine.create({ name: 'Test item', batchNumber: '1', stockQuantity: 1, purchasePrice: 50, sellPrice: 100,
    pharmacy, expiryDate: new Date(Date.now() + 86400000) });
  order = await newOrder();
});
function pay(id = order.id) {
  return http(origin + '/api/payments/' + id, { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
}
const checkout = () => Response.json({ status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/checkout' });

test('a timed-out initialization releases stock after reconciliation and the customer can retry', async t => {
  const gateway = t.mock.method(global, 'fetch', async () => { throw new Error('timeout'); });
  assert.equal((await pay()).status, 502);
  assert.equal((await Medicine.findById(medicine.id)).stockQuantity, 0);
  await Order.updateOne({ _id: order.id }, { 'gateway.initiatedAt': new Date(Date.now() - 120000) });
  gateway.mock.mockImplementation(async () => Response.json({ APIConnect: 'FAILED' }));
  await recoverUnpublishedPayments();
  assert.equal((await Order.findById(order.id)).allocated, true);
  gateway.mock.mockImplementation(async () => Response.json({ APIConnect: 'DONE', element: [] }));
  await Promise.all([recoverUnpublishedPayments(), recoverUnpublishedPayments()]);
  assert.equal((await Medicine.findById(medicine.id)).stockQuantity, 1);
  assert.equal((await Order.findById(order.id)).allocated, false);
  gateway.mock.mockImplementation(checkout);
  assert.equal((await pay()).status, 200);
});

test('concurrent orders can reserve the last unit only once', async t => {
  t.mock.method(global, 'fetch', checkout);
  const other = await newOrder();
  const responses = await Promise.all([pay(), pay(other.id)]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  assert.equal(await Order.countDocuments({ allocated: true }), 1);
  assert.equal((await Medicine.findById(medicine.id)).stockQuantity, 0);
});

test('duplicate verified callbacks confirm an order once', async t => {
  const gateway = t.mock.method(global, 'fetch', checkout);
  assert.equal((await pay()).status, 200);
  const { reference } = (await Order.findById(order.id)).gateway;
  gateway.mock.mockImplementation(async () => Response.json({ status: 'VALID', amount: '100', currency: 'BDT', risk_level: '0', tran_id: reference }));
  const callback = () => http(origin + '/api/payments/callback/ipn', { method: 'POST', body: new URLSearchParams({ tran_id: reference, val_id: 'test' }) });
  const responses = await Promise.all([callback(), callback()]);
  assert.deepEqual(responses.map(response => response.status), [200, 200]);
  const settled = await Order.findById(order.id);
  assert.equal(settled.paymentStatus, 'Paid');
  assert.equal(settled.statusTimeline.length, 1);
});

test('a verified cancellation releases inventory once and a fresh checkout can succeed', async t => {
  const gateway = t.mock.method(global, 'fetch', checkout);
  assert.equal((await pay()).status, 200);
  const cancelled = (await Order.findById(order.id)).gateway.reference;
  gateway.mock.mockImplementation(async () => Response.json({ APIConnect: 'DONE',
    element: [{ tran_id: cancelled, status: 'CANCELLED' }] }));
  const cancel = () => http(origin + '/api/payments/callback/cancel', { method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ tran_id: cancelled }) });
  assert.equal((await cancel()).status, 303);
  assert.equal((await cancel()).status, 404);
  assert.equal((await Medicine.findById(medicine.id)).stockQuantity, 1);
  const pending = await Order.findById(order.id);
  assert.equal(pending.paymentStatus, 'Pending');
  assert.equal(pending.allocated, false);
  gateway.mock.mockImplementation(checkout);
  assert.equal((await pay()).status, 200);
  const retry = (await Order.findById(order.id)).gateway.reference;
  assert.notEqual(retry, cancelled);
  gateway.mock.mockImplementation(async () => Response.json({ status: 'VALID', amount: 100,
    currency: 'BDT', risk_level: '0', tran_id: retry }));
  const success = await http(origin + '/api/payments/callback/success', { method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ tran_id: retry, val_id: 'test-retry' }) });
  assert.equal(success.status, 303);
  assert.equal((await Order.findById(order.id)).paymentStatus, 'Paid');
  assert.equal((await Medicine.findById(medicine.id)).stockQuantity, 0);
});

test('staff order access is limited to their assigned pharmacy', async () => {
  const otherBranch = await Pharmacy.create({ name: 'Other branch', location: 'Test location' });
  const staff = await User.create({ name: 'Staff', role: 'Pharmacist', email: 'staff@example.test', password: 'test',
    assignedPharmacy: otherBranch._id, isApproved: true });
  const response = await http(origin + '/api/orders/' + order.id, { headers: { Authorization: 'Bearer ' + jwt.sign({ id: staff.id }, process.env.JWT_SECRET) } });
  assert.equal(response.status, 404);
});
