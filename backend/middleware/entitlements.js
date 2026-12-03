const { getPharmacyEntitlements } = require('../services/subscriptionService');

/**
 * Middleware factory for checking pharmacy subscription entitlements dynamically.
 * Super Admin always passes. For pharmacy staff/owners, verifies their branch subscription
 * grants the requested capability (e.g., 'advancedForecasting', 'doctorChambers', 'advertisingEnabled', 'supplierPortal').
 */
exports.requirePharmacyEntitlement = (featureKey, featureLabel = 'this feature') => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ message: 'Authentication required' });
      }
      if (req.user.role === 'Super Admin') {
        return next();
      }

      const rawPharmacy = req.user.assignedPharmacy;
      const pharmacyId = rawPharmacy?._id ? rawPharmacy._id : rawPharmacy;

      if (!pharmacyId) {
        return res.status(403).json({ message: 'Branch assignment required.' });
      }

      const info = await getPharmacyEntitlements(pharmacyId);
      if (info.status !== 'Active') {
        return res.status(403).json({
          message: `Your pharmacy subscription is ${info.status}. Please renew your plan to access ${featureLabel}.`,
          code: 'SUBSCRIPTION_INACTIVE',
          currentTier: info.tier
        });
      }

      if (featureKey && !info.entitlements?.[featureKey]) {
        return res.status(403).json({
          message: `Your current ${info.tier} pharmacy plan does not include ${featureLabel}. Upgrade your subscription to unlock it.`,
          code: 'FEATURE_NOT_ENTITLED',
          requiredFeature: featureKey,
          currentTier: info.tier
        });
      }

      req.pharmacyEntitlements = info;
      next();
    } catch (err) {
      console.error('[ENTITLEMENT CHECK ERROR]', err.message);
      return res.status(503).json({ message: 'Subscription verification unavailable.' });
    }
  };
};
