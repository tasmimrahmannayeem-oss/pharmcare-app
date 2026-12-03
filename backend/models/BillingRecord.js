const mongoose = require('mongoose');

const billingRecordSchema = new mongoose.Schema({
  entityType: { type: String, enum: ['Customer', 'Pharmacy'], required: true },
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy' },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  planName: { type: String, required: true },
  tier: { type: String, required: true },
  billingCycle: { type: String, enum: ['Free', 'Monthly', 'Yearly'], default: 'Monthly' },
  amount: { type: Number, required: true, default: 0 },
  currency: { type: String, default: 'BDT' },
  paymentMethod: { type: String, default: 'Manual / Platform Billing' },
  gatewayMode: { type: String, default: 'Recorded (No live payment gateway connected)' },
  invoiceNumber: { type: String, required: true },
  status: { type: String, enum: ['Paid', 'Pending', 'Failed', 'Refunded'], default: 'Pending' },
  settlementReference: String,
  settledAt: Date,
  settledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  periodStart: { type: Date, default: Date.now },
  periodEnd: { type: Date },
  notes: { type: String, default: '' },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

billingRecordSchema.index({ entityType: 1, createdAt: -1 });
billingRecordSchema.index({ pharmacy: 1, createdAt: -1 });
billingRecordSchema.index({ customer: 1, createdAt: -1 });

module.exports = mongoose.model('BillingRecord', billingRecordSchema);
