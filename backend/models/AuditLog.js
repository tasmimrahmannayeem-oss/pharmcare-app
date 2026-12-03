const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  actorName: { type: String, required: true },
  actorRole: { type: String, required: true },
  action: {
    type: String,
    required: true,
    enum: [
      'CREATE',
      'UPDATE',
      'DELETE',
      'VERIFY',
      'APPROVE',
      'REJECT',
      'PRICE_CHANGE',
      'STOCK_ADJUST',
      'BULK_IMPORT',
      'STATUS_CHANGE',
      'SUBSCRIPTION_CHANGE',
      'AD_APPROVAL',
      'CLINICAL_REVIEW',
      'LOGIN_SUCCESS',
      'LOGIN_FAILED',
      'ACCESS_DENIED',
      'PASSWORD_RESET',
      'PREORDER',
      'APPOINTMENT'
    ]
  },
  resourceType: { type: String, required: true },
  resourceId: { type: String },
  resourceLabel: { type: String, required: true },
  details: { type: mongoose.Schema.Types.Mixed },
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy' },
  ipAddress: { type: String, default: 'unknown' },
  status: {
    type: String,
    enum: ['Success', 'Warning', 'Failed'],
    default: 'Success'
  }
}, { timestamps: true });

// Immutability guards: prevent accidental updates/deletes on AuditLog
auditLogSchema.pre('findOneAndUpdate', function () {
  throw new Error('Audit logs are immutable and cannot be modified');
});
auditLogSchema.pre('updateOne', function () {
  throw new Error('Audit logs are immutable and cannot be modified');
});
auditLogSchema.pre('deleteOne', function () {
  throw new Error('Audit logs are immutable and cannot be deleted');
});

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ action: 1, status: 1 });
auditLogSchema.index({ pharmacy: 1, createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
