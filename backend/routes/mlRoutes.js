const express = require('express');
const router = express.Router();

console.log('🔧 mlRoutes loaded');

const {
  getSalesForecast,
  getRestockPredictions,
  getSmartInsights
} = require('../controllers/mlController');

const { protect, authorize } = require('../middleware/auth');
const { requirePharmacyEntitlement } = require('../middleware/entitlements');

router.get(
  '/forecast',
  protect,
  authorize('Pharmacy Owner', 'Pharmacist', 'Super Admin'),
  requirePharmacyEntitlement('advancedForecasting', 'Demand Forecasting'),
  getSalesForecast
);

router.get(
  '/restock',
  protect,
  authorize(
    'Pharmacy Owner',
    'Pharmacist',
    'Super Admin',
    'Store Assistant'
  ),
  requirePharmacyEntitlement('advancedForecasting', 'Restock recommendations'),
  getRestockPredictions
);

router.get(
  '/insights',
  protect,
  authorize('Pharmacy Owner', 'Pharmacist', 'Super Admin', 'Store Assistant'),
  requirePharmacyEntitlement('advancedForecasting', 'AI Smart Insights & Forecasting'),
  getSmartInsights
);

module.exports = router;