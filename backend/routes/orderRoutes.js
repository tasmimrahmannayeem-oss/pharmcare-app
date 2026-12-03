const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { protect, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');

router.use(protect);

router.get('/rewards', authorize('Customer', 'Super Admin'), orderController.getRewards);
router.get('/deliveries', authorize('Delivery Rider', 'Pharmacy Owner', 'Pharmacist', 'Store Assistant', 'Super Admin'), orderController.deliveryBoard);
router.patch('/:id/rider', authorize('Pharmacy Owner', 'Pharmacist', 'Store Assistant', 'Super Admin'), orderController.assignRider);
router.patch('/:id/deliver', authorize('Delivery Rider'), orderController.completeDelivery);
router.post('/:id/return', authorize('Customer'), orderController.requestReturn);
router.patch('/:id/return', authorize('Pharmacy Owner', 'Pharmacist', 'Super Admin'), orderController.reviewReturn);
router.get('/', orderController.getOrders);
router.post('/', authorize('Customer', 'Super Admin'), upload.single('prescriptionImage'), orderController.createOrder);
router.post('/pos', authorize('Store Assistant', 'Pharmacist', 'Pharmacy Owner', 'Super Admin'), orderController.createPOSOrder);
router.get('/:id', orderController.getOrderById);

// Order Lifecycle
router.patch('/:id/confirm', authorize('Customer', 'Super Admin'), orderController.confirmOrder);
router.patch('/:id/verify', authorize('Pharmacist', 'Pharmacy Owner', 'Super Admin'), orderController.verifyOrder);
router.patch('/:id/status', authorize('Pharmacist', 'Store Assistant', 'Pharmacy Owner', 'Super Admin'), orderController.updateOrderStatus);
router.delete('/:id/cancel', authorize('Customer', 'Super Admin'), orderController.cancelOrder);

module.exports = router;
