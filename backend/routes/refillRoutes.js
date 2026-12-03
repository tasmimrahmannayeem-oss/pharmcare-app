const express = require('express');
const router = express.Router();
const refillController = require('../controllers/refillController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect, authorize('Customer', 'Pharmacist', 'Pharmacy Owner', 'Super Admin'));

router.get('/', refillController.getRefillReminders);
router.get('/eligible-purchases', authorize('Customer', 'Super Admin'), refillController.getEligiblePurchases);
router.post('/', authorize('Customer'), refillController.createRefillReminder);
router.post('/process-due', refillController.processDueRefillReminders);
router.patch('/:id', refillController.updateRefillReminder);
router.delete('/:id', refillController.deleteRefillReminder);

module.exports = router;
