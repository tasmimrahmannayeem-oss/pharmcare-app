const express = require('express');
const router = express.Router();
const { getPharmacyOwnerAnalytics, getSystemWideAnalytics } = require('../controllers/analyticsController');
const { protect, authorize } = require('../middleware/auth');
const { requirePharmacyEntitlement } = require('../middleware/entitlements');

router.use(protect);

router.get('/owner', authorize('Pharmacy Owner', 'Super Admin'), requirePharmacyEntitlement('advancedAnalytics', 'Advanced Analytics'), getPharmacyOwnerAnalytics);
router.get('/system', authorize('Super Admin'), getSystemWideAnalytics);

module.exports = router;
