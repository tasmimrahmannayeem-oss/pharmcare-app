const express = require('express');
const router = express.Router();
const {
  getSupplierDashboard,
  getRestockOrders,
  getPharmacyRestockOrders,
  updateRestockStatus,
  requestRestock
} = require('../controllers/supplierController');
const { protect, authorize } = require('../middleware/auth');
const { requirePharmacyEntitlement } = require('../middleware/entitlements');

router.use(protect);

router.get('/dashboard', authorize('Supplier', 'Super Admin'), getSupplierDashboard);
router.get('/orders', authorize('Supplier', 'Super Admin'), getRestockOrders);
router.patch('/orders/:id', authorize('Supplier', 'Super Admin'), updateRestockStatus);
router.get('/pharmacy-orders', authorize('Pharmacy Owner', 'Super Admin'), requirePharmacyEntitlement('supplierPortal', 'Supplier Portal Coordination'), getPharmacyRestockOrders);
router.post('/request', authorize('Pharmacy Owner', 'Super Admin'), requirePharmacyEntitlement('supplierPortal', 'Supplier Portal Coordination'), requestRestock);

module.exports = router;
