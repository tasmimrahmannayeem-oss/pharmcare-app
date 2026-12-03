const mongoose = require('mongoose');

const refillHistorySchema = new mongoose.Schema({
  triggeredAt: { type: Date, default: Date.now },
  channel: { type: String, default: 'In-App' },
  status: { type: String, enum: ['Sent', 'Acknowledged', 'Reordered', 'Snoozed'], default: 'Sent' },
  note: { type: String, default: '' }
}, { _id: true });

const refillReminderSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  healthProfile: { type: mongoose.Schema.Types.ObjectId, ref: 'HealthProfile' },
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine' },
  medicineName: { type: String, required: true },
  genericName: { type: String, default: '' },
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy' },
  sourceOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  intervalDays: { type: Number, required: true, min: 1, max: 365 },
  dosageInstructions: { type: String, default: '' },
  lastPurchasedAt: { type: Date, default: Date.now },
  nextReminderDate: { type: Date, required: true },
  status: {
    type: String,
    enum: ['Active', 'Paused', 'Completed', 'Cancelled'],
    default: 'Active'
  },
  consentGiven: { type: Boolean, required: true, default: true },
  validatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  validatedByRole: { type: String },
  validationNote: { type: String },
  history: [refillHistorySchema]
}, { timestamps: true });

refillReminderSchema.index({ customer: 1, status: 1, nextReminderDate: 1 });

module.exports = mongoose.model('RefillReminder', refillReminderSchema);
