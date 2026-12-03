const mongoose = require('mongoose');

const doctorProfileSchema = new mongoose.Schema({
  queueRevision: { type: Number, default: 0 },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy', required: true },
  name: { type: String, required: true, trim: true },
  specialty: { type: String, required: true, trim: true },
  qualifications: { type: String, required: true, trim: true },
  registrationNumber: { type: String, required: true, trim: true },
  verificationStatus: {
    type: String,
    enum: ['Pending', 'Verified', 'Rejected'],
    default: 'Pending'
  },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  verifiedAt: { type: Date },
  verificationNote: { type: String, default: '' },
  chamberLocation: { type: String, required: true },
  visitingDays: [{
    type: String,
    enum: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  }],
  visitingHours: {
    start: { type: String, default: '17:00' },
    end: { type: String, default: '21:00' }
  },
  slotDurationMinutes: { type: Number, default: 15, min: 5, max: 60 },
  consultationFee: { type: Number, required: true, min: 0 },
  isAvailable: { type: Boolean, default: true },
  bio: { type: String, default: '' },
  phone: { type: String, default: '' }
}, { timestamps: true });

doctorProfileSchema.index({ pharmacy: 1, verificationStatus: 1 });
doctorProfileSchema.index({ specialty: 1, visitingDays: 1 });

module.exports = mongoose.model('DoctorProfile', doctorProfileSchema);
