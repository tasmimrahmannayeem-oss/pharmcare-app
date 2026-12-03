const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { once } = require('node:events');
const { chromium } = require('playwright-core');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const express = require('express');
const mongoose = require('mongoose');
const api = require('../server');
const User = require('../models/User');
const Pharmacy = require('../models/Pharmacy');
const Medicine = require('../models/Medicine');
const Order = require('../models/Order');

test('customer orders a prescription, pharmacist approves, rider delivers, customer sees receipt status', async t => {
  process.env.JWT_SECRET = 'isolated-browser-test';
  delete process.env.SSLCOMMERZ_STORE_ID;
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  let server, browser;
  t.after(async () => {
    await browser?.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    await replica.stop();
  });
  await mongoose.connect(replica.getUri());
  const branch = await Pharmacy.create({ name: 'Test Branch', location: 'Test District' });
  const password = 'browser-test-only';
  const users = await Promise.all(['Customer', 'Pharmacist', 'Delivery Rider'].map((role, index) => User.create({
    name: role, role, email: 'role' + index + '@example.test', password, isApproved: true,
    assignedPharmacy: index ? branch._id : undefined
  })));
  const medicine = await Medicine.create({ pharmacy: branch._id, name: 'Test Rx Item', batchNumber: 'RX-1', requiresPrescription: true,
    stockQuantity: 5, purchasePrice: 50, sellPrice: 100, expiryDate: new Date(Date.now() + 86400000) });

  const site = express();
  const dist = path.resolve(__dirname, '../../pharmcare-app/dist');
  site.use(api);
  site.use(express.static(dist));
  site.get('/{*path}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  server = site.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL || 'chrome' });
  async function login(user, destination) {
    const context = await browser.newContext();
    // Keep external fonts and assets out of this isolated workflow.
    await context.route(/^https?:\/\//, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('dialog', dialog => dialog.accept());
    await page.goto(origin);
    await page.getByPlaceholder('Enter your email').fill(user.email);
    await page.getByPlaceholder('Enter your password').fill(password);
    await page.getByRole('button', { name: /Sign In to SPMIS/ }).click();
    await page.waitForURL(origin + destination);
    return page;
  }

  const buyer = await login(users[0], '/home');
  await buyer.getByRole('link', { name: /Product Catalogue/ }).click();
  await buyer.getByRole('button', { name: /Choose Pharmacy Branch/ }).click();
  await buyer.getByText('Test Branch', { exact: true }).click();
  await buyer.getByRole('button', { name: /Add Rx/ }).click();
  await buyer.getByRole('link', { name: /Checkout/ }).click();
  await buyer.locator('input[type=file]').setInputFiles({
    name: 'test-prescription.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/azsAAAAASUVORK5CYII=', 'base64')
  });
  const proceed = buyer.getByRole('button', { name: /Proceed to Next Step/ });
  await proceed.click();
  await buyer.getByPlaceholder('Enter your delivery address').fill('Test address');
  await buyer.locator('input[type=tel]').fill('01000000000');
  await proceed.click();
  await buyer.getByRole('button', { name: /Confirm & Place Order/ }).click();
  await buyer.getByRole('button', { name: 'Track My Order' }).click();
  await buyer.getByRole('button', { name: 'Confirm order' }).click();
  await buyer.locator('.badge').filter({ hasText: /^Confirmed$/ }).waitFor();

  const staff = await login(users[1], '/prescriptions');
  const row = staff.getByRole('row').filter({ hasText: 'Test Rx Item' });
  await row.getByText(/Image Attached/).waitFor();
  await row.getByRole('button', { name: 'Verify' }).click();
  await staff.getByRole('button', { name: /Approve & Dispense/ }).click();
  await staff.waitForURL(origin + '/prescriptions');
  await staff.goto(origin + '/deliveries');
  await staff.getByLabel('Branch rider').selectOption({ label: users[2].name });
  await staff.getByRole('button', { name: 'Dispatch order' }).click();
  await staff.getByRole('heading', { name: /Dispatched/ }).waitFor();

  const rider = await login(users[2], '/deliveries');
  await rider.getByLabel('Received by').fill('Test recipient');
  await rider.getByRole('button', { name: 'Confirm delivery and collection' }).click();
  await rider.getByText('Received by Test recipient').waitFor();
  await buyer.reload();
  await buyer.locator('.badge').filter({ hasText: /^Delivered$/ }).waitFor();
  const order = await Order.findOne({ customer: users[0]._id });
  assert.equal(order.paymentStatus, 'Paid');
  assert.equal(order.clinicalCheckSummary.reviewedBy.toString(), users[1].id);
  assert.equal(order.rider.toString(), users[2].id);
  assert.equal((await Medicine.findById(medicine.id)).stockQuantity, 4);

  await t.test('customers can open the proposal service pages and schedule a reminder for their delivered medicine', async () => {
    for (const [route, title] of [['/doctors', 'Pharmacy Chamber Doctor Directory'], ['/appointments', 'Doctor Appointment Booking'],
      ['/preorders', 'Medicine Preorders & Reservations'], ['/subscription', 'Customer Subscription Plans'], ['/notifications', 'Notification Centre']]) {
      await buyer.goto(origin + route);
      await buyer.getByRole('heading', { name: title, exact: true }).waitFor();
    }
    await buyer.goto(origin + '/refills');
    await buyer.getByRole('button', { name: 'Schedule', exact: true }).click();
    const form = buyer.locator('form').filter({ has: buyer.locator('input[type=checkbox]') });
    await form.locator('input[type=number]').fill('18');
    await form.locator('input[type=checkbox]').check();
    await form.locator('button[type=submit]').click();
    await buyer.getByText('Every 18 day(s)').waitFor();
  });

  await t.test('clinical dropdown searches generic names and retains multiple medicines for the safety check', async () => {
    const second = await Medicine.create({ pharmacy: branch._id, name: 'Second item', genericName: 'Generic Two',
      batchNumber: 'T-2', stockQuantity: 5, purchasePrice: 7, sellPrice: 10, expiryDate: medicine.expiryDate });
    await staff.goto(origin + '/clinical');
    const trigger = staff.getByRole('button', { name: /^Select medicines/ });
    await trigger.click();
    await staff.getByRole('checkbox', { name: medicine.name }).check();
    const search = staff.getByRole('searchbox', { name: 'Find a medicine' });
    await search.fill('generic two');
    await staff.getByRole('checkbox', { name: /Second item/ }).check();
    await staff.keyboard.press('Escape');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    const [response] = await Promise.all([
      staff.waitForResponse(r => r.url().endsWith('/clinical/check-interactions')),
      staff.getByRole('button', { name: 'Check Safety' }).click()
    ]);
    assert.equal(response.status(), 200);
    assert.deepEqual(response.request().postDataJSON().medicineIds, [medicine.id, second.id]);
    await staff.getByRole('button', { name: 'Remove Second item' }).click();
    await staff.getByRole('button', { name: 'Remove ' + medicine.name }).click();
    assert.equal(await staff.getByRole('button', { name: 'Check Safety' }).isDisabled(), true);
  });

  await t.test('administrators configure plan terms through the existing billing dashboard', async () => {
    const admin = await User.create({ name: 'Admin', role: 'Super Admin', email: 'admin@example.test', password, isApproved: true });
    const page = await login(admin, '/superadmin');
    await page.goto(origin + '/superadmin/subscriptions');
    const card = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Customer Premium', exact: true }) });
    await card.getByText('Edit plan terms').click();
    await card.getByLabel('Refill reminders').fill('12');
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/api/subscriptions/plans') && response.request().method() === 'GET'),
      card.getByRole('button', { name: 'Save terms' }).click()
    ]);
    assert.equal((await require('../models/SubscriptionPlan').findOne({ code: 'CUSTOMER_PREMIUM' })).customerBenefits.maxRefillReminders, 12);
  });
});
