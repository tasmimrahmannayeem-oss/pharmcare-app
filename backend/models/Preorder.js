const mongoose = require('mongoose');

const preorderSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy', required: true },
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  medicineName: { type: String, required: true },
  genericName: { type: String, default: '' },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, default: 0 },
  priority: { type: String, enum: ['Priority', 'Standard'], default: 'Standard' },
  fulfillmentPreference: { type: String, enum: ['Pickup', 'Delivery'], default: 'Pickup' },
  deliveryAddress: { type: String, default: '' },
  requiresPrescription: { type: Boolean, default: false },
  prescriptionImage: { type: String },
  prescriptionStatus: {
    type: String,
    enum: ['Not Required', 'Pending', 'Verified', 'Rejected'],
    default: 'Not Required'
  },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  verificationNote: { type: String, default: '' },
  status: {
    type: String,
    enum: [
      'Pending Verification',
      'Awaiting Stock',
      'Stock Arrived - Reserved',
      'Converted to Order',
      'Expired',
      'Cancelled',
      'Rejected'
    ],
    default: 'Awaiting Stock'
  },
  linkedRestockOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'RestockOrder' },
  expectedAvailabilityDate: { type: Date },
  reservedUntil: { type: Date },
  notifiedAt: { type: Date },
  convertedOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  notes: { type: String, default: '' }
}, { timestamps: true });

preorderSchema.index({ customer: 1, createdAt: -1 });
preorderSchema.index({ pharmacy: 1, medicine: 1, status: 1 });

module.exports = mongoose.model('Preorder', preorderSchema);
