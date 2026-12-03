const mongoose = require('mongoose');

const appointmentSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  patientName: { type: String, required: true },
  patientPhone: { type: String, default: '' },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'DoctorProfile', required: true },
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy', required: true },
  appointmentDate: { type: String, required: true }, // YYYY-MM-DD
  slotTime: { type: String, required: true }, // HH:mm or 'WALK-IN'
  queueNumber: { type: Number, required: true },
  bookingType: { type: String, enum: ['Online', 'Walk-in'], default: 'Online' },
  status: {
    type: String,
    enum: ['Pending', 'Confirmed', 'In Consultation', 'Completed', 'Cancelled', 'No-Show'],
    default: 'Confirmed'
  },
  prescription: {
    text: { type: String, maxlength: 4000 },
    issuedAt: Date,
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  reason: { type: String, default: '' },
  notes: { type: String, default: '' },
  reminderSent: { type: Boolean, default: false },
  rescheduledFrom: {
    appointmentDate: String,
    slotTime: String,
    rescheduledAt: Date
  }
}, { timestamps: true });

// Prevent duplicate online slot bookings for the same doctor, date, and slotTime when active
appointmentSchema.index(
  { doctor: 1, appointmentDate: 1, slotTime: 1 },
  {
    unique: true,
    partialFilterExpression: {
      bookingType: 'Online',
      status: { $in: ['Pending', 'Confirmed', 'In Consultation'] }
    }
  }
);

appointmentSchema.index({ customer: 1, appointmentDate: -1 });
appointmentSchema.index({ pharmacy: 1, appointmentDate: 1 });

module.exports = mongoose.model('Appointment', appointmentSchema);
