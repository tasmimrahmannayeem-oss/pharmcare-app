const SubscriptionPlan = require('../models/SubscriptionPlan');
const CustomerSubscription = require('../models/CustomerSubscription');
const PharmacySubscription = require('../models/PharmacySubscription');
const BillingRecord = require('../models/BillingRecord');
const Pharmacy = require('../models/Pharmacy');
const {
  ensureDefaultPlans,
  getCustomerEntitlements,
  getPharmacyEntitlements,
  calculateCustomerDeliveryFee
} = require('../services/subscriptionService');
const { createNotification, notifyPharmacyStaff } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

function nextInvoiceNumber(prefix) {
  return prefix + '-' + require('node:crypto').randomUUID();
}

// ── Plans (Public to logged-in users; editable by Super Admin) ─────────────
exports.getPlans = async (req, res) => {
  try {
    await ensureDefaultPlans();
    const filter = { isActive: true };
    if (req.query.targetType) filter.targetType = req.query.targetType;
    const plans = await SubscriptionPlan.find(filter).sort({ monthlyPrice: 1 });
    res.json(plans);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.upsertPlan = async (req, res) => {
  try {
    await ensureDefaultPlans();
    const { _id, code, ...rest } = req.body;
    let plan;
    if (_id) {
      plan = await SubscriptionPlan.findByIdAndUpdate(_id, rest, { new: true, runValidators: true });
    } else if (code) {
      plan = await SubscriptionPlan.findOneAndUpdate(
        { code },
        { code, ...rest },
        { upsert: true, new: true, runValidators: true }
      );
    } else {
      return res.status(400).json({ message: 'Plan _id or code is required' });
    }

    await logAudit({
      req,
      action: 'SUBSCRIPTION_CHANGE',
      resourceType: 'SubscriptionPlan',
      resourceId: plan._id,
      resourceLabel: `Configured plan ${plan.name} (${plan.targetType} / ${plan.tier})`
    });

    res.json(plan);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// ── Customer Subscription Endpoints ────────────────────────────────────────
exports.getMyCustomerSubscription = async (req, res) => {
  try {
    const info = await getCustomerEntitlements(req.user._id);
    const billingHistory = await BillingRecord.find({
      entityType: 'Customer',
      customer: req.user._id
    }).sort({ createdAt: -1 });
    res.json({ ...info, billingHistory });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.previewDeliveryFee = async (req, res) => {
  try {
    const subtotal = Number(req.query.subtotal || 0);
    const deliveryMethod = req.query.deliveryMethod || 'Delivery';
    const baseDelivery = deliveryMethod === 'Pickup' ? 0 : 60;
    const info = await getCustomerEntitlements(req.user._id);
    const calc = calculateCustomerDeliveryFee(subtotal, info.benefits, baseDelivery);
    res.json({ ...calc, tier: info.tier, isPremium: info.isPremium });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.changeCustomerSubscription = async (req, res) => {
  try {
    await ensureDefaultPlans();
    const { targetTier, billingCycle = 'Monthly', paymentMethod = 'Manual / Platform Billing' } = req.body;
    if (!['Free', 'Premium'].includes(targetTier)) {
      return res.status(400).json({ message: 'Invalid customer tier. Choose Free or Premium.' });
    }

    const planCode = targetTier === 'Premium' ? 'CUSTOMER_PREMIUM' : 'CUSTOMER_FREE';
    const plan = await SubscriptionPlan.findOne({ code: planCode, isActive: true });
    if (!plan) return res.status(404).json({ message: 'Target plan not found' });

    const currentInfo = await getCustomerEntitlements(req.user._id);


    if (!['Monthly', 'Yearly'].includes(billingCycle)) return res.status(400).json({ message: 'Invalid billing cycle.' });
    const now = new Date();
    const durationDays = billingCycle === 'Yearly' ? 365 : 30;
    const amount = targetTier === 'Free' ? 0 : (billingCycle === 'Yearly' ? plan.yearlyPrice : plan.monthlyPrice);

    const { sub, oldTier } = await CustomerSubscription.db.transaction(async session => {
      const sub = await CustomerSubscription.findById(currentInfo.subscription._id).session(session);
      const oldTier = sub.tier;
      sub.plan = plan._id;
      sub.tier = targetTier;
      sub.status = 'Active';
      sub.billingCycle = targetTier === 'Free' ? 'Free' : billingCycle;
      sub.startDate = now;
      sub.expiryDate = targetTier === 'Free' ? null : new Date(Math.max(+now, oldTier === 'Premium' ? +sub.expiryDate : 0) + durationDays * 86400000);
      sub.autoRenew = false;
      sub.history.push({
        action: targetTier === 'Premium' ? (oldTier === 'Premium' ? 'RENEW' : 'UPGRADE') : 'DOWNGRADE',
        fromTier: oldTier,
        toTier: targetTier,
        amount,
        note: `Switched from ${oldTier} to ${targetTier} (${sub.billingCycle})`
      });
      await sub.save({ session });

      if (amount > 0) {
        await new BillingRecord({
          entityType: 'Customer',
          customer: req.user._id,
          planName: plan.name,
          tier: targetTier,
          billingCycle,
          amount,
          paymentMethod,
          invoiceNumber: nextInvoiceNumber('CUST-INV'),
          status: 'Pending',
          periodStart: now,
          periodEnd: sub.expiryDate,
          notes: `Customer ${oldTier === 'Premium' ? 'renewal' : 'upgrade'} to Premium`,
          recordedBy: req.user._id
        }).save({ session });
      }
      return { sub, oldTier };
    });

    await createNotification({
      recipient: req.user._id,
      type: 'SUBSCRIPTION_EXPIRY',
      title: `Subscription Updated: ${targetTier} Plan`,
      message: targetTier === 'Premium'
        ? `You are now on Customer Premium (${billingCycle}) until ${sub.expiryDate.toLocaleDateString()}.`
        : 'Your account has switched to the Free Customer plan.',
      link: '/subscription'
    });

    await logAudit({
      req,
      action: 'SUBSCRIPTION_CHANGE',
      resourceType: 'CustomerSubscription',
      resourceId: sub._id,
      resourceLabel: `Customer ${req.user.name} switched subscription: ${oldTier} → ${targetTier}`
    });

    const updated = await getCustomerEntitlements(req.user._id);
    res.json(updated);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// ── Pharmacy Subscription Endpoints ────────────────────────────────────────
exports.getMyPharmacySubscription = async (req, res) => {
  try {
    const assigned = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
    if (req.user.role !== 'Super Admin' && (!assigned || (req.query.pharmacyId && req.query.pharmacyId !== String(assigned)))) {
      return res.status(403).json({ message: 'You can view billing for your assigned branch.' });
    }
    const rawPharm = req.query.pharmacyId || assigned;
    const pharmacyId = rawPharm?._id ? rawPharm._id : rawPharm;
    if (!pharmacyId) return res.status(400).json({ message: 'Pharmacy ID is required' });

    const info = await getPharmacyEntitlements(pharmacyId);
    const billingRecords = await BillingRecord.find({
      entityType: 'Pharmacy',
      pharmacy: pharmacyId
    }).sort({ createdAt: -1 });

    res.json({ ...info, billingRecords });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getAllPharmacySubscriptions = async (req, res) => {
  try {
    await ensureDefaultPlans();
    const pharmacies = await Pharmacy.find().populate('owner', 'name email');
    const results = [];
    for (const p of pharmacies) {
      const info = await getPharmacyEntitlements(p._id);
      results.push({
        pharmacy: p,
        ...info
      });
    }
    const billingRecords = await BillingRecord.find()
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('pharmacy', 'name location')
      .populate('customer', 'name');
    res.json({ subscriptions: results, billingRecords });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.recordSettlement = async (req, res) => {
  const reference = typeof req.body.reference === 'string' && req.body.reference.trim();
  if (!reference || reference.length > 120) return res.status(400).json({ message: 'Enter a receipt or payment reference (up to 120 characters).' });
  const record = await BillingRecord.findOneAndUpdate({ _id: req.params.id, status: 'Pending' },
    { status: 'Paid', settlementReference: reference, settledAt: new Date(), settledBy: req.user._id }, { returnDocument: 'after' });
  if (!record) return res.status(409).json({ message: 'No pending invoice found.' });
  await logAudit({ req, action: 'SUBSCRIPTION_CHANGE', resourceType: 'BillingRecord', resourceId: record._id,
    resourceLabel: 'Recorded manual payment for invoice ' + record.invoiceNumber, pharmacy: record.pharmacy });
  res.json(record);
};

exports.assignOrRenewPharmacySubscription = async (req, res) => {
  try {
    await ensureDefaultPlans();
    const { pharmacyId, tier, billingCycle = 'Monthly', status = 'Active', paymentMethod = 'Manual / Bank Transfer', notes } = req.body;
    if (!pharmacyId || !['Basic', 'Standard', 'Premium'].includes(tier)) {
      return res.status(400).json({ message: 'Valid pharmacyId and tier (Basic, Standard, Premium) are required' });
    }

    const plan = await SubscriptionPlan.findOne({ targetType: 'Pharmacy', tier, isActive: true });
    if (!plan) return res.status(404).json({ message: 'Pharmacy plan not found' });

    const now = new Date();
    const durationDays = billingCycle === 'Yearly' ? 365 : 30;
    if (!await Pharmacy.exists({ _id: pharmacyId })) return res.status(404).json({ message: 'Branch not found.' });
    const { sub, oldTier, billing, expiryDate } = await PharmacySubscription.db.transaction(async session => {
      let sub = await PharmacySubscription.findOne({ pharmacy: pharmacyId }).session(session);
      if (status !== 'Active') {
        if (!sub || !['Suspended', 'Expired'].includes(status)) throw new Error('Choose an existing branch subscription to suspend or expire.');
        sub.status = status;
        if (status === 'Expired') sub.expiryDate = now;
        sub.assignedBy = req.user._id;
        if (notes) sub.notes = notes;
        await sub.save({ session });
        return { sub, oldTier: sub.tier, billing: null, expiryDate: sub.expiryDate };
      }
      const periodStart = new Date(Math.max(+now, sub?.status === 'Active' && sub.tier === tier ? +sub.expiryDate : 0));
      const expiryDate = new Date(+periodStart + durationDays * 86400000);
      const amount = billingCycle === 'Yearly' ? plan.yearlyPrice : plan.monthlyPrice;

      const oldTier = sub?.tier || 'None';

      if (sub) {
        sub.plan = plan._id;
        sub.tier = tier;
        sub.status = status;
        sub.billingCycle = billingCycle;
        sub.startDate = now;
        sub.expiryDate = expiryDate;
        sub.adCreditsRemaining = plan.pharmacyEntitlements?.monthlyAdCredits || 0;
        sub.assignedBy = req.user._id;
        if (notes) sub.notes = notes;
        await sub.save({ session });
      } else {
        sub = await new PharmacySubscription({
          pharmacy: pharmacyId,
          plan: plan._id,
          tier,
          status,
          billingCycle,
          startDate: now,
          expiryDate,
          adCreditsRemaining: plan.pharmacyEntitlements?.monthlyAdCredits || 0,
          assignedBy: req.user._id,
          notes: notes || ''
        }).save({ session });
      }

      const billing = await new BillingRecord({
        entityType: 'Pharmacy',
        pharmacy: pharmacyId,
        planName: plan.name,
        tier,
        billingCycle,
        amount,
        paymentMethod,
        invoiceNumber: nextInvoiceNumber('PHARM-INV'),
        status: 'Pending',
        periodStart,
        periodEnd: expiryDate,
        notes: notes || `Assigned ${tier} (${billingCycle}) plan`,
        recordedBy: req.user._id
      }).save({ session });
      return { sub, oldTier, billing, expiryDate };
    });

    await notifyPharmacyStaff(pharmacyId, ['Pharmacy Owner'], {
      type: 'SUBSCRIPTION_EXPIRY',
      title: `Pharmacy Plan Updated: ${sub.tier}`,
      message: status === 'Active' ? `Your ${sub.tier} subscription runs until ${expiryDate.toLocaleDateString()}.` : `Your ${sub.tier} subscription is ${status}.`,
      link: '/pharmacy-subscription'
    });

    await logAudit({
      req,
      action: 'SUBSCRIPTION_CHANGE',
      resourceType: 'PharmacySubscription',
      resourceId: sub._id,
      resourceLabel: `Pharmacy subscription ${oldTier} → ${tier} (${billingCycle})`,
      pharmacy: pharmacyId
    });

    const full = await getPharmacyEntitlements(pharmacyId);
    res.json({ ...full, latestBilling: billing });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
