const mongoose = require('mongoose');

const adCampaignSchema = new mongoose.Schema({
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy', required: true },
  title: { type: String, required: true, trim: true },
  type: { type: String, enum: ['sponsored_listing', 'banner'], default: 'sponsored_listing' },
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine' },
  bannerHeadline: { type: String, default: '' },
  bannerDescription: { type: String, default: '' },
  ctaLabel: { type: String, default: 'View Product' },
  budget: { type: Number, required: true, min: 1 },
  creditsApplied: { type: Number, default: 0 },
  spent: { type: Number, default: 0 },
  costPerImpression: { type: Number, default: 0.25 },
  costPerClick: { type: Number, default: 2.5 },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  status: {
    type: String,
    enum: ['Pending Approval', 'Approved', 'Rejected', 'Paused', 'Expired', 'Budget Exhausted'],
    default: 'Pending Approval'
  },
  metrics: {
    impressions: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    attributedOrders: { type: Number, default: 0 },
    attributedRevenue: { type: Number, default: 0 }
  },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date },
  reviewNote: { type: String, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

adCampaignSchema.index({ status: 1, startDate: 1, endDate: 1 });
adCampaignSchema.index({ pharmacy: 1, status: 1 });

module.exports = mongoose.model('AdCampaign', adCampaignSchema);
