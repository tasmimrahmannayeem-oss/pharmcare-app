const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const app = require('../server');
const Pharmacy = require('../models/Pharmacy');
const User = require('../models/User');
const Medicine = require('../models/Medicine');
const Order = require('../models/Order');
const Restock = require('../models/RestockOrder');
const Appointment = require('../models/Appointment');
const Doctor = require('../models/DoctorProfile');
const Reminder = require('../models/RefillReminder');
const Notification = require('../models/Notification');
const { sendRefills } = require('../services/reminderScheduler');
const { expireSubscriptions } = require('../services/subscriptionService');
const { heldQuantity } = require('../services/preorderService');

let db, server, base, branch, other;
const users = {};
before(async () => {
  process.env.JWT_SECRET = 'proposal-test-only';
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  await mongoose.connect(db.getUri());
  [branch, other] = await Pharmacy.create([{ name: 'Branch A', location: 'Test' }, { name: 'Branch B', location: 'Test' }]);
  for (const [name, role] of Object.entries({ buyer: 'Customer', second: 'Customer', admin: 'Super Admin', owner: 'Pharmacy Owner',
    staff: 'Pharmacist', outside: 'Pharmacist', assistant: 'Store Assistant', doctor: 'Doctor', supplier: 'Supplier', rider: 'Delivery Rider' })) {
    users[name] = await User.create({ name, role, email: name + '@example.test', password: 'test',
      isApproved: true, assignedPharmacy: name === 'outside' ? other._id : branch._id });
  }
  await Appointment.init();
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  await db?.stop();
});
async function request(who, method, route, data, expected = 200) {
  const response = await fetch(base + route, { method, headers: {
    Authorization: 'Bearer ' + jwt.sign({ id: users[who].id }, process.env.JWT_SECRET), 'Content-Type': 'application/json'
  }, body: data && JSON.stringify(data) });
  const body = await response.text();
  assert.equal(response.status, expected, method + ' ' + route + ' ' + body.slice(0, 400));
  return response.headers.get('content-type')?.includes('json') ? JSON.parse(body) : body;
}
function batch(name, stockQuantity = 0) {
  return Medicine.create({ name, stockQuantity, batchNumber: 'T1', sellPrice: 12, purchasePrice: 8, supplier: users.supplier._id,
    expiryDate: new Date(Date.now() + 864000000), pharmacy: branch._id });
}

test('purchase eligibility, explicit consent, reminders, notification history and audit persistence', async () => {
  const med = await batch('Refill item');
  const sale = await Order.create({ customer: users.buyer._id, pharmacy: branch._id, status: 'Delivered', totalAmount: 12,
    medicines: [{ medicine: med._id, quantity: 1, price: 12 }] });
  const purchases = await request('buyer', 'GET', '/refills/eligible-purchases');
  assert.ok(purchases.some(item => item.orderId === sale.id));
  const form = { sourceOrderId: sale.id, medicineId: med.id, intervalDays: 15 };
  await request('buyer', 'POST', '/refills', form, 400);
  await request('second', 'POST', '/refills', { ...form, consentGiven: true }, 400);
  const reminder = await request('buyer', 'POST', '/refills', { ...form, consentGiven: true }, 201);
  const headers = { Authorization: 'Bearer ' + jwt.sign({ id: users.buyer.id }, process.env.JWT_SECRET), 'Content-Type': 'application/json' };
  const attempts = await Promise.all(Array.from({ length: 3 }, () => fetch(base + '/refills', {
    method: 'POST', headers, body: JSON.stringify({ ...form, consentGiven: true })
  })));
  assert.deepEqual(attempts.map(r => r.status).sort(), [201, 201, 403]);
  await request('outside', 'PATCH', '/refills/' + reminder._id, { validateSchedule: true }, 403);
  await request('supplier', 'GET', '/refills', undefined, 403);
  await Reminder.updateOne({ _id: reminder._id }, { nextReminderDate: new Date(0) });
  assert.equal(await sendRefills(), 1);
  assert.equal(await sendRefills(), 0);
  assert.ok(await Notification.exists({ recipient: users.buyer._id, type: 'REFILL_REMINDER' }));
  assert.ok(await require('../models/AuditLog').exists({ action: 'ACCESS_DENIED', actor: users.supplier._id }));
});

test('preorders merge procurement, preserve holds across sales and convert exactly once', async () => {
  const med = await batch('Reserved item');
  const form = { medicineId: med.id, quantity: 2 };
  const reservations = await Promise.all(['buyer', 'second'].map(who => request(who, 'POST', '/preorders', form, 201)));
  const requests = await Restock.find({ 'items.medicine': med._id });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].items[0].quantity, 4);
  await request('supplier', 'PATCH', '/suppliers/orders/' + requests[0].id, { status: 'Delivered' });
  await request('supplier', 'PATCH', '/suppliers/orders/' + requests[0].id, { status: 'Delivered' });
  assert.equal((await Medicine.findById(med.id)).stockQuantity, 4);
  assert.equal(await heldQuantity(med._id), 4);
  const order = await Order.create({ customer: users.buyer._id, pharmacy: branch._id, totalAmount: 12,
    paymentMethod: 'Cash', medicines: [{ medicine: med._id, quantity: 1, price: 12 }] });
  await request('buyer', 'PATCH', '/orders/' + order.id + '/confirm', {}, 409);
  const convert = '/preorders/' + reservations[0]._id + '/convert';
  await request('outside', 'POST', convert, {}, 400);
  const result = await request('buyer', 'POST', convert, {});
  assert.equal(result.order.paymentStatus, 'Pending');
  await request('buyer', 'POST', convert, {}, 400);
  assert.equal((await Medicine.findById(med.id)).stockQuantity, 2);
});

test('two-branch pilot keeps receipts, reservations, sales, patient orders and billing in their branch', async () => {
  const north = await batch('Two-branch pilot item');
  const south = await Medicine.create({ name: north.name, batchNumber: north.batchNumber, stockQuantity: 12,
    sellPrice: 12, purchasePrice: 8, expiryDate: north.expiryDate, pharmacy: other._id });
  const reservation = await request('buyer', 'POST', '/preorders', { medicineId: north.id, quantity: 3 }, 201);
  const purchase = await Restock.findOne({ pharmacy: branch._id, 'items.medicine': north._id });
  await request('supplier', 'PATCH', '/suppliers/orders/' + purchase.id, { status: 'Delivered' });
  assert.equal(await heldQuantity(north._id), 3);
  const sale = await request('outside', 'POST', '/orders/pos', { medicines: [{ medicine: south.id, quantity: 2 }] }, 201);
  assert.equal(sale.pharmacy, other.id);
  assert.equal(await heldQuantity(north._id), 3);
  const { order } = await request('buyer', 'POST', '/preorders/' + reservation._id + '/convert', {});
  assert.equal((await Medicine.findById(north.id)).stockQuantity, 0);
  assert.equal((await Medicine.findById(south.id)).stockQuantity, 10);
  await request('outside', 'GET', '/orders/' + order._id, undefined, 404);
  await request('outside', 'GET', '/subscriptions/pharmacy/me?pharmacyId=' + branch.id, undefined, 403);
});

test('conflicting bookings occupy one slot and other customers cannot see the appointment', async () => {
  const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const doc = await Doctor.create({ user: users.doctor._id, pharmacy: branch._id, name: 'Test doctor', specialty: 'Test',
    qualifications: 'Test', chamberLocation: 'Test', registrationNumber: 'TEST', consultationFee: 100, verificationStatus: 'Verified' });
  const form = { doctorId: doc.id, appointmentDate: date, slotTime: '17:00', patientName: 'Test customer' };
  await Doctor.updateOne({ _id: doc._id }, { verificationStatus: 'Pending' });
  await request('buyer', 'GET', '/doctors/' + doc.id, undefined, 404);
  assert.ok(!(await request('buyer', 'GET', '/doctors?includeUnverified=true')).some(d => d._id === doc.id));
  await Doctor.updateOne({ _id: doc._id }, { verificationStatus: 'Verified' });
  assert.equal((await request('buyer', 'GET', '/doctors/' + doc.id))._id, doc.id);
  const book = who => fetch(base + '/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json',
    Authorization: 'Bearer ' + jwt.sign({ id: users[who].id }, process.env.JWT_SECRET) }, body: JSON.stringify(form) });
  const results = await Promise.all(['buyer', 'second'].map(book));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  assert.equal((await request(results[0].status === 201 ? 'second' : 'buyer', 'GET', '/appointments')).length, 0);
  assert.equal((await request('doctor', 'GET', '/appointments')).length, 1);
  assert.equal((await request('outside', 'GET', '/appointments')).length, 0);
});

test('a prescription preorder needs branch review and an expired hold is released once', async () => {
  const med = await batch('Rx reservation', 1);
  await Medicine.updateOne({ _id: med._id }, { requiresPrescription: true });
  const form = { medicineId: med.id, quantity: 1 };
  await request('buyer', 'POST', '/preorders', form, 400);
  const po = await request('buyer', 'POST', '/preorders', { ...form, prescriptionImage: 'data:image/png;base64,YQ==' }, 201);
  assert.equal(await heldQuantity(med._id), 0);
  await request('outside', 'PATCH', '/preorders/' + po._id + '/verify', { action: 'Approve' }, 409);
  await request('staff', 'PATCH', '/preorders/' + po._id + '/verify', { action: 'Approve' });
  assert.equal(await heldQuantity(med._id), 1);
  await require('../models/Preorder').updateOne({ _id: po._id }, { reservedUntil: new Date(0) });
  const { expireStaleReservations } = require('../services/preorderService');
  assert.equal(await expireStaleReservations(branch._id), 1);
  assert.equal(await expireStaleReservations(branch._id), 0);
  assert.equal(await heldQuantity(med._id), 0);
  assert.equal((await Medicine.findById(med.id)).stockQuantity, 1);
});

test('subscription rules affect delivery, data retention, expiry notifications and branch access', async () => {
  await request('buyer', 'POST', '/subscriptions/customer/change', { targetTier: 'Premium' });
  const premium = await request('buyer', 'GET', '/subscriptions/customer/me');
  assert.equal(premium.isPremium, true);
  const old = new Date();
  old.setUTCMonth(old.getUTCMonth() - 6);
  const archive = await Order.collection.insertOne({ customer: users.buyer._id, pharmacy: branch._id, createdAt: old,
    status: 'Delivered', medicines: [], totalAmount: 0 });
  const archivedId = String(archive.insertedId);
  assert.equal((await request('buyer', 'GET', '/orders/' + archivedId))._id, archivedId);
  const invoice = premium.billingHistory[0];
  assert.equal(invoice.status, 'Pending');
  const settle = '/subscriptions/billing/' + invoice._id + '/settle';
  await request('buyer', 'PATCH', settle, { reference: 'test receipt' }, 403);
  assert.equal((await request('admin', 'PATCH', settle, { reference: 'test receipt' })).status, 'Paid');
  await request('admin', 'PATCH', settle, { reference: 'test receipt' }, 409);
  assert.equal((await request('buyer', 'GET', '/subscriptions/customer/delivery-preview?subtotal=100&deliveryMethod=Delivery')).deliveryFee, 0);
  const CustomerSubscription = require('../models/CustomerSubscription');
  await CustomerSubscription.updateOne({ customer: users.buyer._id }, { expiryDate: new Date(0) });
  await expireSubscriptions();
  assert.equal((await request('buyer', 'GET', '/subscriptions/customer/me')).tier, 'Free');
  await request('buyer', 'GET', '/orders/' + archivedId, undefined, 404);
  assert.ok(!(await request('buyer', 'GET', '/orders')).some(o => o._id === archivedId));
  assert.ok(await Notification.exists({ recipient: users.buyer._id, title: 'Subscription expired' }));
  await request('admin', 'POST', '/subscriptions/pharmacy/assign', { pharmacyId: branch.id, tier: 'Basic' });
  await request('owner', 'GET', '/ml/restock', undefined, 403);
  await request('admin', 'POST', '/subscriptions/pharmacy/assign', { pharmacyId: branch.id, tier: 'Premium' });
  assert.ok((await request('owner', 'GET', '/ml/restock')).success);
  await request('owner', 'GET', '/subscriptions/pharmacy/me?pharmacyId=' + other.id, undefined, 403);
});

test('branch limits apply to simultaneous creation and reassignment by administrators', async () => {
  const branchOwner = await User.create({ name: 'Limited owner', role: 'Pharmacy Owner', email: 'limited@example.test', password: 'test' });
  const first = await request('admin', 'POST', '/pharmacies', { name: 'First', location: 'Test', owner: branchOwner.id }, 201);
  await request('admin', 'POST', '/subscriptions/pharmacy/assign', { pharmacyId: first._id, tier: 'Basic' });
  await request('admin', 'PATCH', '/pharmacies/' + other.id, { owner: branchOwner.id }, 403);
  await request('admin', 'POST', '/subscriptions/pharmacy/assign', { pharmacyId: first._id, tier: 'Standard' });
  const headers = { Authorization: 'Bearer ' + jwt.sign({ id: users.admin.id }, process.env.JWT_SECRET), 'Content-Type': 'application/json' };
  const results = await Promise.all([1, 2, 3].map(i => fetch(base + '/pharmacies', { method: 'POST', headers,
    body: JSON.stringify({ name: 'Branch ' + i, location: 'Test', owner: branchOwner.id }) })));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 201, 403]);
});

test('forecast observations and reorder quantities use completed sales of the selected batch and branch', async () => {
  const med = await batch('Forecast batch');
  const sale = { pharmacy: branch._id, customer: users.buyer._id, totalAmount: 60,
    medicines: [{ medicine: med._id, quantity: 5, price: 12 }] };
  await Order.create([{ ...sale, status: 'Pending' }, { ...sale, status: 'Delivered', pharmacy: other._id, customer: users.second._id },
    { ...sale, status: 'Delivered', returnRequest: { status: 'Approved' } }]);
  const forecast = () => request('owner', 'GET', '/ml/forecast?medicineId=' + med.id);
  const restock = async () => (await request('owner', 'GET', '/ml/restock')).data.find(item => item.medicineId === med.id);
  assert.equal((await forecast()).data.dataSufficiency.level, 'insufficient');
  await Order.create({ ...sale, status: 'Delivered' });
  assert.equal((await restock()).recommendedReorder, 0);
  await Order.create({ ...sale, status: 'Confirmed', saleChannel: 'POS', paymentStatus: 'Paid' });
  const results = (await forecast()).data;
  assert.equal(results.dataSufficiency.orderCount, 2);
  assert.equal(results.historicalData.reduce((sum, day) => sum + day.units, 0), 10);
  assert.ok((await restock()).recommendedReorder > 0);
});

test('inventory preview and import reject invalid rows and keep writes in the assigned branch', async () => {
  const csvText = 'name,batchNumber,stockQuantity,purchasePrice,sellPrice,expiryDate\nCSV item,ONE,2,10,15,2035-01-01\nBad item,TWO,2,-4,15,2035-01-01';
  const data = { csvText, pharmacyId: other.id };
  const preview = await request('staff', 'POST', '/medicines/bulk-validate', data);
  assert.equal(preview.errorCount, 1);
  assert.equal(await Medicine.countDocuments({ name: 'CSV item' }), 0);
  await request('staff', 'POST', '/medicines/bulk-import', data, 201);
  assert.ok(await Medicine.exists({ name: 'CSV item', pharmacy: branch._id }));
  assert.equal(await Medicine.countDocuments({ name: 'Bad item' }), 0);
});

test('clinical profile disclosure requires consent and branch relationship, and an assistant cannot override a warning', async () => {
  const med = await batch('Reviewitem', 4);
  const [profile] = await request('buyer', 'GET', '/clinical/health-profiles');
  assert.equal(profile.consentClinicalCheck, false);
  await request('buyer', 'PATCH', '/clinical/health-profiles/' + profile._id, {
    consentClinicalCheck: true, allergies: [{ allergen: 'Reviewitem', severity: 'Moderate' }]
  });
  const check = await request('buyer', 'POST', '/clinical/check-interactions', { medicineIds: [med.id] });
  assert.equal(check.highestSeverity, 'Allergy');
  await request('outside', 'GET', '/clinical/health-profiles?customerId=' + users.buyer.id, undefined, 403);
  const pos = { medicines: [{ medicine: med.id, quantity: 1 }], customerId: users.buyer.id, pharmacistDecision: 'Approved After Review' };
  await request('assistant', 'POST', '/orders/pos', pos, 403);
  assert.equal((await Medicine.findById(med.id)).stockQuantity, 4);
  await request('buyer', 'PATCH', '/clinical/health-profiles/' + profile._id, { consentClinicalCheck: false });
  assert.equal((await request('buyer', 'POST', '/clinical/check-interactions', { medicineIds: [med.id] })).warningCount, 0);
});

test('sponsored campaigns require approval, exclude prescription medicines and stop spending at their budget', async () => {
  const med = await batch('Listing', 3);
  const form = { medicine: med.id, title: 'Test listing', budget: 1, startDate: new Date(Date.now() - 60000),
    endDate: new Date(Date.now() + 86400000) };
  await Medicine.updateOne({ _id: med.id }, { requiresPrescription: true });
  await request('owner', 'POST', '/ads', form, 400);
  await Medicine.updateOne({ _id: med.id }, { requiresPrescription: false });
  const ad = await request('owner', 'POST', '/ads', form, 201);
  assert.ok(!(await request('buyer', 'GET', '/ads/active')).some(c => c._id === ad._id));
  await request('owner', 'PATCH', '/ads/' + ad._id + '/review', { action: 'Approve' }, 403);
  await request('admin', 'PATCH', '/ads/' + ad._id + '/review', { action: 'Approve' });
  assert.ok((await request('buyer', 'GET', '/ads/active')).some(c => c._id === ad._id));
  const counts = await Promise.all(Array.from({ length: 5 }, () =>
    request('buyer', 'POST', '/ads/' + ad._id + '/track', { eventType: 'impression' })));
  assert.equal(counts.filter(c => c.tracked).length, 4);
  assert.ok(!(await request('buyer', 'GET', '/ads/active')).some(c => c._id === ad._id));
});
