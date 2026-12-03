const mongoose = require('mongoose');

const pharmacySubscriptionSchema = new mongoose.Schema({
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy', required: true, unique: true },
  plan: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true },
  tier: { type: String, enum: ['Basic', 'Standard', 'Premium'], default: 'Standard' },
  status: { type: String, enum: ['Active', 'Expired', 'Suspended', 'Cancelled'], default: 'Active' },
  billingCycle: { type: String, enum: ['Monthly', 'Yearly'], default: 'Monthly' },
  startDate: { type: Date, default: Date.now },
  expiryDate: { type: Date, required: true },
  autoRenew: { type: Boolean, default: true },
  adCreditsRemaining: { type: Number, default: 0 },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  notes: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('PharmacySubscription', pharmacySubscriptionSchema);
