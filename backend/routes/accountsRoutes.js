const express = require('express');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const RestockOrder = require('../models/RestockOrder');
const { protect, authorize } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');

const Expense = mongoose.model('Expense', new mongoose.Schema({
  pharmacy: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  amount: { type: Number, required: true, min: 0.01 },
  description: { type: String, required: true, maxlength: 240 },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, required: true }
}, { timestamps: true }));

const router = express.Router();
router.use(protect, authorize('Pharmacy Owner', 'Super Admin'));
router.use((req, res, next) => {
  req.branch = req.user.role === 'Super Admin' ? req.query.pharmacy : req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
  if ((!req.branch && req.user.role !== 'Super Admin') || (req.branch && !mongoose.isObjectIdOrHexString(req.branch))) {
    return res.status(400).json({ message: 'Select a valid branch.' });
  }
  next();
});
router.get('/', async (req, res) => {
  const filter = req.branch ? { pharmacy: req.branch } : {};
  const [sales, purchases, expenses] = await Promise.all([
    Order.find({ ...filter, status: { $in: ['Confirmed', 'Being Processed', 'Dispatched', 'Delivered'] } })
      .select('totalAmount paymentStatus medicines returnRequest couponDiscount deliveryFee createdAt').lean(),
    RestockOrder.find({ ...filter, status: 'Delivered' }).populate('items.medicine', 'purchasePrice').lean(),
    Expense.find(filter).sort({ createdAt: -1 }).lean()
  ]);
  const entries = [];
  let cost = 0, missingCost = 0, receipts = 0, dues = 0, refunds = 0, netSales = 0;
  for (const sale of sales) {
    const returned = sale.returnRequest?.status === 'Approved';
    const value = sale.medicines.reduce((sum, line) => sum + line.price * line.quantity, 0) - (sale.couponDiscount || 0);
    if (!returned) netSales += value;
    if (!returned || !sale.returnRequest.restocked) {
      for (const line of sale.medicines) {
        if (line.costPrice == null) missingCost++;
        else cost += line.quantity * line.costPrice;
      }
    }
    if (sale.paymentStatus === 'Paid') receipts += sale.totalAmount;
    else if (!returned) dues += sale.totalAmount;
    if (returned) refunds += sale.returnRequest.refundDue || 0;
    entries.push({ id: String(sale._id), date: sale.createdAt, label: 'Sale · ' + sale.paymentStatus, amount: sale.totalAmount });
  }
  for (const po of purchases) {
    const amount = po.items.reduce((sum, item) => sum + item.quantity * (item.purchasePrice ?? item.medicine?.purchasePrice ?? 0), 0);
    entries.push({ id: String(po._id), date: po.receivedAt || po.updatedAt, label: 'Purchase received', amount: -amount });
  }
  for (const expense of expenses) entries.push({ id: String(expense._id), date: expense.createdAt, label: expense.description, amount: -expense.amount });
  const operatingExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  res.json({ receipts, dues, refunds, operatingExpenses, missingCost, profit: missingCost ? null : netSales - cost - operatingExpenses,
    entries: entries.sort((a, b) => b.date - a.date) });
});
router.post('/expenses', async (req, res) => {
  const { amount, description } = req.body;
  if (!req.branch || !Number.isFinite(amount) || amount <= 0 || !description?.trim() || description.length > 240) {
    return res.status(400).json({ message: 'Select a branch and enter a positive expense with a description.' });
  }
  const expense = await Expense.create({ pharmacy: req.branch, amount, description: description.trim(), recordedBy: req.user._id });
  await logAudit({ req, action: 'CREATE', resourceType: 'Expense', resourceId: expense._id, pharmacy: req.branch, resourceLabel: 'Recorded operating expense' });
  res.status(201).json(expense);
});
module.exports = router;
