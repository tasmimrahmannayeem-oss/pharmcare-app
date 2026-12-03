const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy', required: true },
  medicines: [{
    medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
    quantity: { type: Number, required: true, min: 1 },
    costPrice: Number,
    price: { type: Number, required: true }
  }],
  totalAmount: { type: Number, required: true },
  couponDiscount: { type: Number, default: 0 },
  allocated: Boolean,
  deliveryAddress: String,
  contactPhone: String,
  deliveryNotes: String,
  rider: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  deliveryProof: { note: String, receivedBy: String, at: Date },
  gateway: { reference: String, initiatedAt: Date, validatedAt: Date, checkoutUrl: String, bankTransaction: String },
  returnRequest: {
    status: { type: String, enum: ['Requested', 'Approved', 'Rejected'] },
    reason: String, reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, reviewedAt: Date,
    restocked: Boolean, refundDue: Number
  },
  saleChannel: { type: String, enum: ['POS', 'Online'], default: 'Online' },
  customerName: { type: String },
  paymentMethod: { type: String },
  deliveryMethod: { type: String, enum: ['Pickup', 'Delivery'], default: 'Delivery' },
  deliveryFee: { type: Number, default: 0 },
  discountAmount: { type: Number, default: 0 },
  prescriptionImage: { type: String }, // Path to uploaded image
  clinicalCheckSummary: {
    checkedAt: Date,
    warningCount: { type: Number, default: 0 },
    highestSeverity: { type: String, enum: ['None', 'Minor', 'Moderate', 'Major', 'Allergy'], default: 'None' },
    pharmacistDecision: { type: String, enum: ['Not Required', 'Pending Review', 'Approved After Review', 'Modified', 'Rejected'], default: 'Not Required' },
    decisionNote: String,
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date
  },
  attributedCampaign: { type: mongoose.Schema.Types.ObjectId, ref: 'AdCampaign' },
  preorderRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Preorder' },
  status: { 
    type: String, 
    enum: [
      'Pending',          // Checkout created
      'Confirmed',        // Payment successful
      'Being Processed',  // Pharmacist reviewing / approved
      'Dispatched',       // Out for delivery
      'Delivered',        // Completed
      'Cancelled',        // Cancelled by user
      'Rejected'          // Prescription rejected by pharmacist
    ],
    default: 'Pending'
  },
  paymentStatus: {
    type: String,
    enum: ['Pending', 'Paid', 'Failed'],
    default: 'Pending'
  },
  statusTimeline: [{
    status: String,
    note: String,
    timestamp: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

// Earlier POS orders recorded their origin only in the first timeline entry.
orderSchema.statics.completedSales = function () {
  return { 'returnRequest.status': { $ne: 'Approved' }, $or: [
    { status: 'Delivered' },
    { status: { $nin: ['Cancelled', 'Rejected'] }, paymentStatus: 'Paid',
      $or: [{ saleChannel: 'POS' }, { 'statusTimeline.0.note': /^POS Sale completed/i }] }
  ] };
};

module.exports = mongoose.model('Order', orderSchema);
