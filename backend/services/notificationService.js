const Notification = require('../models/Notification');
const User = require('../models/User');
const Medicine = require('../models/Medicine');

// Only the in-app delivery adapter is implemented.
function getChannelStatus() {
  return {
    inApp: true,
    email: 'not_configured',
    sms: 'not_configured',
    push: 'not_configured'
  };
}

async function createNotification({
  recipient,
  pharmacy = null,
  type = 'SYSTEM',
  severity = 'info',
  title,
  message,
  link = '',
  metadata = null
}) {
  if (!recipient) return null;
  try {
    return await Notification.create({
      recipient,
      pharmacy,
      type,
      severity,
      title,
      message,
      link,
      metadata,
      channels: getChannelStatus()
    });
  } catch (err) {
    console.error('[NOTIFICATION ERROR]', err.message);
    return null;
  }
}

async function notifyPharmacyStaff(pharmacyId, roles, payload) {
  if (!pharmacyId) return [];
  try {
    const query = {
      assignedPharmacy: pharmacyId,
      role: { $in: roles }
    };
    const staff = await User.find(query).select('_id');
    const created = [];
    for (const member of staff) {
      const n = await createNotification({
        ...payload,
        recipient: member._id,
        pharmacy: pharmacyId
      });
      if (n) created.push(n);
    }
    return created;
  } catch (err) {
    console.error('[NOTIFY STAFF ERROR]', err.message);
    return [];
  }
}

async function notifySuperAdmins(payload) {
  try {
    const admins = await User.find({ role: 'Super Admin' }).select('_id');
    const created = [];
    for (const admin of admins) {
      const n = await createNotification({ ...payload, recipient: admin._id });
      if (n) created.push(n);
    }
    return created;
  } catch (err) {
    console.error('[NOTIFY ADMIN ERROR]', err.message);
    return [];
  }
}

/**
 * Generate real low-stock & expiry alerts for a pharmacy if not already alerted recently (24h).
 */
async function syncInventoryAlertsForPharmacy(pharmacyId) {
  if (!pharmacyId) return 0;
  try {
    const now = new Date();
    const branch = await require('../models/Pharmacy').findById(pharmacyId).select('settings').lean();
    if (!branch) return 0;
    const expiryCutoff = new Date(+now + (branch.settings?.expiryAlertThresholdDays ?? 30) * 86400000);
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const lowStockMeds = await Medicine.find({
      pharmacy: pharmacyId,
      stockQuantity: { $lte: branch.settings?.lowStockThreshold ?? 10 }
    }).select('name batchNumber stockQuantity expiryDate').lean();

    const expiringMeds = await Medicine.find({
      pharmacy: pharmacyId,
      expiryDate: { $lte: expiryCutoff }, stockQuantity: { $gt: 0 }
    }).select('name batchNumber stockQuantity expiryDate').lean();

    let count = 0;
    for (const med of lowStockMeds) {
      const existing = await Notification.findOne({
        pharmacy: pharmacyId,
        type: 'LOW_STOCK',
        'metadata.medicineId': String(med._id),
        createdAt: { $gte: yesterday }
      });
      if (!existing) {
        await notifyPharmacyStaff(pharmacyId, ['Pharmacy Owner', 'Pharmacist'], {
          type: 'LOW_STOCK',
          severity: med.stockQuantity === 0 ? 'urgent' : 'warning',
          title: med.stockQuantity === 0 ? `Out of Stock: ${med.name}` : `Low Stock: ${med.name}`,
          message: `${med.name} (${med.batchNumber}) has ${med.stockQuantity} units remaining.`,
          link: '/inventory',
          metadata: { medicineId: String(med._id), stockQuantity: med.stockQuantity }
        });
        count++;
      }
    }

    for (const med of expiringMeds) {
      const existing = await Notification.findOne({
        pharmacy: pharmacyId,
        type: 'EXPIRY_ALERT',
        'metadata.medicineId': String(med._id),
        createdAt: { $gte: yesterday }
      });
      if (!existing) {
        const daysLeft = Math.ceil((new Date(med.expiryDate) - now) / 86400000);
        await notifyPharmacyStaff(pharmacyId, ['Pharmacy Owner', 'Pharmacist'], {
          type: 'EXPIRY_ALERT',
          severity: daysLeft <= 7 ? 'urgent' : 'warning',
          title: `Expiry Alert: ${med.name}`,
          message: daysLeft <= 0 ? `Check expired or expiring batch ${med.batchNumber} immediately.` : `Batch ${med.batchNumber} expires in ${daysLeft} days.`,
          link: '/inventory',
          metadata: { medicineId: String(med._id), daysLeft }
        });
        count++;
      }
    }
    return count;
  } catch (err) {
    console.error('[SYNC INVENTORY ALERTS ERROR]', err.message);
    return 0;
  }
}

module.exports = {
  getChannelStatus,
  createNotification,
  notifyPharmacyStaff,
  notifySuperAdmins,
  syncInventoryAlertsForPharmacy
};
