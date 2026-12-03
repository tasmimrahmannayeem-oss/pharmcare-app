const express = require('express');
const router = express.Router();
const subscriptionController = require('../controllers/subscriptionController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.patch('/billing/:id/settle', authorize('Super Admin'), subscriptionController.recordSettlement);

// Plan catalog
router.get('/plans', subscriptionController.getPlans);
router.post('/plans', authorize('Super Admin'), subscriptionController.upsertPlan);

// Customer subscription
router.get('/customer/me', authorize('Customer', 'Super Admin'), subscriptionController.getMyCustomerSubscription);
router.get('/customer/delivery-preview', authorize('Customer', 'Super Admin'), subscriptionController.previewDeliveryFee);
router.post('/customer/change', authorize('Customer', 'Super Admin'), subscriptionController.changeCustomerSubscription);

// Pharmacy subscription
router.get('/pharmacy/me', authorize('Pharmacy Owner', 'Pharmacist', 'Super Admin'), subscriptionController.getMyPharmacySubscription);
router.get('/pharmacy/all', authorize('Super Admin'), subscriptionController.getAllPharmacySubscriptions);
router.post('/pharmacy/assign', authorize('Super Admin'), subscriptionController.assignOrRenewPharmacySubscription);

module.exports = router;
