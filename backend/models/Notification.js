const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy' },
  type: {
    type: String,
    required: true,
    enum: [
      'LOW_STOCK',
      'EXPIRY_ALERT',
      'ORDER_UPDATE',
      'APPOINTMENT',
      'REFILL_REMINDER',
      'PREORDER_AVAILABLE',
      'SUBSCRIPTION_EXPIRY',
      'AD_APPROVAL',
      'CLINICAL_ALERT',
      'SYSTEM'
    ]
  },
  severity: {
    type: String,
    enum: ['info', 'warning', 'urgent'],
    default: 'info'
  },
  title: { type: String, required: true },
  message: { type: String, required: true },
  link: { type: String },
  metadata: { type: mongoose.Schema.Types.Mixed },
  channels: {
    inApp: { type: Boolean, default: true },
    email: { type: String, enum: ['not_configured', 'queued', 'sent', 'failed'], default: 'not_configured' },
    sms: { type: String, enum: ['not_configured', 'queued', 'sent', 'failed'], default: 'not_configured' },
    push: { type: String, enum: ['not_configured', 'queued', 'sent', 'failed'], default: 'not_configured' }
  },
  isRead: { type: Boolean, default: false },
  readAt: { type: Date }
}, { timestamps: true });

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
