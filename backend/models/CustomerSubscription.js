const mongoose = require('mongoose');

const customerSubscriptionSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  plan: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true },
  tier: { type: String, enum: ['Free', 'Premium'], default: 'Free' },
  status: { type: String, enum: ['Active', 'Expired', 'Cancelled'], default: 'Active' },
  billingCycle: { type: String, enum: ['Free', 'Monthly', 'Yearly'], default: 'Free' },
  startDate: { type: Date, default: Date.now },
  expiryDate: { type: Date },
  autoRenew: { type: Boolean, default: false },
  history: [{
    action: String,
    fromTier: String,
    toTier: String,
    amount: Number,
    note: String,
    date: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

module.exports = mongoose.model('CustomerSubscription', customerSubscriptionSchema);
