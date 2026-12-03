const express = require('express');
const router = express.Router();
const adController = require('../controllers/adController');
const { protect, authorize } = require('../middleware/auth');
const { requirePharmacyEntitlement } = require('../middleware/entitlements');

router.use(protect);

// Customer & public viewing/tracking of approved non-Rx sponsored ads
router.get('/active', adController.getActiveSponsoredAds);
router.post('/:id/track', adController.trackAdEvent);

// Pharmacy Owner & Super Admin campaign management
router.get('/', authorize('Pharmacy Owner', 'Super Admin'), adController.getCampaigns);
router.post(
  '/',
  authorize('Pharmacy Owner', 'Super Admin'),
  requirePharmacyEntitlement('advertisingEnabled', 'Pharmacy Advertising & Sponsored Listings'),
  adController.createCampaign
);
router.patch('/:id', authorize('Pharmacy Owner', 'Super Admin'), adController.updateCampaign);
router.patch('/:id/review', authorize('Super Admin'), adController.reviewCampaign);

module.exports = router;
