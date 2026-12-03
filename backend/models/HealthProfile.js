const mongoose = require('mongoose');

const allergyEntrySchema = new mongoose.Schema({
  allergen: { type: String, required: true, trim: true },
  reaction: { type: String, default: '' },
  severity: { type: String, enum: ['Mild', 'Moderate', 'Severe'], default: 'Moderate' },
  verifiedByPharmacist: { type: Boolean, default: false },
  notes: { type: String, default: '' }
}, { _id: true });

const regularMedicineSchema = new mongoose.Schema({
  medicineName: { type: String, required: true },
  genericName: { type: String, default: '' },
  dosage: { type: String, default: '' }
}, { _id: true });

const healthProfileSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  memberName: { type: String, required: true },
  relationship: {
    type: String,
    enum: ['Self', 'Spouse', 'Child', 'Parent', 'Sibling', 'Other'],
    default: 'Self'
  },
  isPrimary: { type: Boolean, default: false },
  dateOfBirth: { type: Date },
  bloodGroup: { type: String, default: '' },
  allergies: [allergyEntrySchema],
  chronicConditions: [{ type: String }],
  regularMedicines: [regularMedicineSchema],
  consentClinicalCheck: { type: Boolean, default: false },
  consentRefillReminders: { type: Boolean, default: false },
  consentUpdatedAt: { type: Date }
}, { timestamps: true });

healthProfileSchema.index({ owner: 1, isPrimary: -1 });

module.exports = mongoose.model('HealthProfile', healthProfileSchema);
