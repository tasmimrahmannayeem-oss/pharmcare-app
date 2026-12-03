const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

router.get('/', notificationController.getNotifications);
router.patch('/read-all', notificationController.markAllAsRead);
router.patch('/:id/read', notificationController.markAsRead);
router.post('/sync', authorize('Pharmacy Owner', 'Pharmacist', 'Store Assistant', 'Super Admin'), notificationController.runAlertSync);

module.exports = router;
