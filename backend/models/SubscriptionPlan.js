const mongoose = require('mongoose');

const subscriptionPlanSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  targetType: { type: String, enum: ['Customer', 'Pharmacy'], required: true },
  name: { type: String, required: true },
  tier: { type: String, required: true }, // Customer: Free | Premium ; Pharmacy: Basic | Standard | Premium
  monthlyPrice: { type: Number, min: 0, required: true, default: 0 },
  yearlyPrice: { type: Number, min: 0, required: true, default: 0 },
  currency: { type: String, default: 'BDT' },
  description: { type: String, default: '' },
  customerBenefits: {
    priorityPreorder: { type: Boolean, default: false },
    deliveryDiscountPct: { type: Number, min: 0, max: 100, default: 0 },
    freeDeliveryThreshold: { type: Number, min: 0, default: 0 }, // 0 = never free unless 100% discount; >0 = free above threshold
    maxFamilyProfiles: { type: Number, min: 0, default: 1 },
    maxRefillReminders: { type: Number, min: 0, default: 3 },
    extendedHistoryMonths: { type: Number, min: 0, default: 3 }
  },
  pharmacyEntitlements: {
    maxBranches: { type: Number, min: 0, default: 1 },
    advancedForecasting: { type: Boolean, default: false },
    advancedAnalytics: { type: Boolean, default: false },
    supplierPortal: { type: Boolean, default: false },
    doctorChambers: { type: Boolean, default: false },
    advertisingEnabled: { type: Boolean, default: false },
    monthlyAdCredits: { type: Number, min: 0, default: 0 }
  },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('SubscriptionPlan', subscriptionPlanSchema);
