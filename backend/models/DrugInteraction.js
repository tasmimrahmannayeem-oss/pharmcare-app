const mongoose = require('mongoose');

const drugInteractionSchema = new mongoose.Schema({
  drugA: { type: String, required: true, lowercase: true, trim: true },
  drugB: { type: String, required: true, lowercase: true, trim: true },
  severity: {
    type: String,
    enum: ['Major', 'Moderate', 'Minor'],
    required: true
  },
  mechanism: { type: String, required: true },
  clinicalEffect: { type: String, required: true },
  recommendation: { type: String, required: true },
  source: { type: String, required: true },
  sourceReference: { type: String, default: '' },
  lastReviewed: { type: Date, default: Date.now }
}, { timestamps: true });

drugInteractionSchema.index({ drugA: 1, drugB: 1 }, { unique: true });

module.exports = mongoose.model('DrugInteraction', drugInteractionSchema);
