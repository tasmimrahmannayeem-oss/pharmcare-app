const Notification = require('../models/Notification');
const { syncInventoryAlertsForPharmacy, getChannelStatus } = require('../services/notificationService');
const { expireStaleReservations } = require('../services/preorderService');

exports.getNotifications = async (req, res) => {
  try {
    // Run lightweight real-time checks on fetch for staff/customers
    const pharmId = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
    if (pharmId && ['Pharmacy Owner', 'Pharmacist'].includes(req.user.role)) {
      await syncInventoryAlertsForPharmacy(pharmId);
    }
    pharmId || req.user.role === 'Super Admin' ? await expireStaleReservations(pharmId) : 0;

    const filter = { recipient: req.user._id };
    if (req.query.unreadOnly === 'true') filter.isRead = false;
    if (req.query.type && req.query.type !== 'All') filter.type = req.query.type;

    const [notifications, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(60),
      Notification.countDocuments({ recipient: req.user._id, isRead: false })
    ]);

    res.json({
      notifications,
      unreadCount,
      channelCapabilities: getChannelStatus()
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.markAsRead = async (req, res) => {
  try {
    const notif = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user._id },
      { isRead: true, readAt: new Date() },
      { new: true }
    );
    if (!notif) return res.status(404).json({ message: 'Notification not found' });
    res.json(notif);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.markAllAsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { recipient: req.user._id, isRead: false },
      { isRead: true, readAt: new Date() }
    );
    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.runAlertSync = async (req, res) => {
  try {
    const pharmId = req.user.assignedPharmacy?._id || req.user.assignedPharmacy || (req.user.role === 'Super Admin' ? req.body?.pharmacyId : null);
    const invCount = pharmId ? await syncInventoryAlertsForPharmacy(pharmId) : 0;
    const expiredCount = await expireStaleReservations();
    res.json({ message: 'Alerts synchronized', inventoryAlertsCreated: invCount, reservationsExpired: expiredCount });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
