const SubscriptionPlan = require('../models/SubscriptionPlan');
const CustomerSubscription = require('../models/CustomerSubscription');
const PharmacySubscription = require('../models/PharmacySubscription');
const Pharmacy = require('../models/Pharmacy');

const DEFAULT_PLANS = [
  {
    code: 'CUSTOMER_FREE',
    targetType: 'Customer',
    name: 'Customer Free',
    tier: 'Free',
    monthlyPrice: 0,
    yearlyPrice: 0,
    description: 'Essential pharmacy access with standard delivery and up to 3 refill reminders.',
    customerBenefits: {
      priorityPreorder: false,
      deliveryDiscountPct: 0,
      freeDeliveryThreshold: 0,
      maxFamilyProfiles: 1,
      maxRefillReminders: 3,
      extendedHistoryMonths: 3
    }
  },
  {
    code: 'CUSTOMER_PREMIUM',
    targetType: 'Customer',
    name: 'Customer Premium',
    tier: 'Premium',
    monthlyPrice: 199,
    yearlyPrice: 1990,
    description: 'Priority preorder allocation, free/discounted delivery, up to 6 family health profiles, extended refill reminders, and full prescription history.',
    customerBenefits: {
      priorityPreorder: true,
      deliveryDiscountPct: 100,
      freeDeliveryThreshold: 0,
      maxFamilyProfiles: 6,
      maxRefillReminders: 50,
      extendedHistoryMonths: 60
    }
  },
  {
    code: 'PHARMACY_BASIC',
    targetType: 'Pharmacy',
    name: 'Pharmacy Basic',
    tier: 'Basic',
    monthlyPrice: 1500,
    yearlyPrice: 15000,
    description: 'Core POS billing, inventory tracking, expiry alerts, and prescription verification for 1 branch.',
    pharmacyEntitlements: {
      maxBranches: 1,
      advancedForecasting: false,
      advancedAnalytics: false,
      supplierPortal: false,
      doctorChambers: false,
      advertisingEnabled: false,
      monthlyAdCredits: 0
    }
  },
  {
    code: 'PHARMACY_STANDARD',
    targetType: 'Pharmacy',
    name: 'Pharmacy Standard',
    tier: 'Standard',
    monthlyPrice: 3500,
    yearlyPrice: 35000,
    description: 'Unlocks demand forecasting, advanced analytics, supplier portal integration, and up to 3 branches.',
    pharmacyEntitlements: {
      maxBranches: 3,
      advancedForecasting: true,
      advancedAnalytics: true,
      supplierPortal: true,
      doctorChambers: false,
      advertisingEnabled: false,
      monthlyAdCredits: 0
    }
  },
  {
    code: 'PHARMACY_PREMIUM',
    targetType: 'Pharmacy',
    name: 'Pharmacy Premium',
    tier: 'Premium',
    monthlyPrice: 6500,
    yearlyPrice: 65000,
    description: 'Full suite: unlimited forecasting, analytics, supplier portal, doctor chamber listings, advertising credits, and up to 10 branches.',
    pharmacyEntitlements: {
      maxBranches: 10,
      advancedForecasting: true,
      advancedAnalytics: true,
      supplierPortal: true,
      doctorChambers: true,
      advertisingEnabled: true,
      monthlyAdCredits: 2000
    }
  }
];

async function ensureDefaultPlans() {
  for (const planData of DEFAULT_PLANS) {
    await SubscriptionPlan.findOneAndUpdate(
      { code: planData.code },
      { $setOnInsert: planData },
      { upsert: true, returnDocument: 'after' }
    );
  }
}

async function getCustomerEntitlements(customerId) {
  await ensureDefaultPlans();
  const freePlan = await SubscriptionPlan.findOne({ code: 'CUSTOMER_FREE' });
  if (!customerId) {
    return {
      tier: 'Free',
      status: 'Active',
      plan: freePlan,
      benefits: freePlan.customerBenefits,
      isPremium: false
    };
  }

  let sub = await CustomerSubscription.findOne({ customer: customerId }).populate('plan');
  if (!sub) {
    sub = await CustomerSubscription.findOneAndUpdate({ customer: customerId }, { $setOnInsert: {
      customer: customerId,
      plan: freePlan._id,
      tier: 'Free',
      status: 'Active',
      billingCycle: 'Free',
      startDate: new Date(),
      history: [{ action: 'INIT', toTier: 'Free', amount: 0, note: 'Default Free plan assigned' }]
    } }, { upsert: true, returnDocument: 'after' });
    sub = await CustomerSubscription.findById(sub._id).populate('plan');
  }

  // Check expiry for paid plans
  const now = new Date();
  if (sub.tier === 'Premium' && sub.expiryDate && new Date(sub.expiryDate) < now && sub.status === 'Active') {
    await expireSubscription(sub, freePlan);
    sub = await CustomerSubscription.findById(sub._id).populate('plan');
  }

  const activePlan = sub.status === 'Active' && sub.plan ? sub.plan : freePlan;
  return {
    subscription: sub,
    tier: sub.status === 'Active' ? sub.tier : 'Free',
    status: sub.status,
    plan: activePlan,
    benefits: activePlan.customerBenefits || freePlan.customerBenefits,
    isPremium: sub.status === 'Active' && sub.tier === 'Premium'
  };
}

async function withCustomerQuota(customer, benefit, model, filter, save) {
  await getCustomerEntitlements(customer);
  return CustomerSubscription.db.transaction(async session => {
    const subscription = await CustomerSubscription.findOneAndUpdate({ customer }, { $inc: { __v: 1 } },
      { session, returnDocument: 'after' }).populate('plan');
    const active = subscription.status === 'Active' && (!subscription.expiryDate || subscription.expiryDate > new Date());
    const plan = active && subscription.plan ? subscription.plan : await SubscriptionPlan.findOne({ code: 'CUSTOMER_FREE' }).session(session);
    const count = await model.countDocuments(filter).session(session);
    const limit = plan.customerBenefits[benefit];
    if (count >= limit) throw Object.assign(new Error(plan.name + ' allows up to ' + limit + ' ' +
      (benefit === 'maxFamilyProfiles' ? 'health profiles.' : 'active or paused refill reminders.')), { status: 403 });
    return save(session, count);
  });
}

async function getPharmacyEntitlements(pharmacyId) {
  await ensureDefaultPlans();
  const basicPlan = await SubscriptionPlan.findOne({ code: 'PHARMACY_BASIC' });
  const premiumPlan = await SubscriptionPlan.findOne({ code: 'PHARMACY_PREMIUM' });

  if (!pharmacyId) {
    return {
      tier: 'Basic',
      status: 'Active',
      plan: basicPlan,
      entitlements: basicPlan.pharmacyEntitlements
    };
  }

  let sub = await PharmacySubscription.findOne({ pharmacy: pharmacyId }).populate('plan');
  if (!sub) {
    // Existing branches without an explicit subscription get a 30-day Premium pilot trial
    // so existing dashboards/features work out of the box while remaining configurable by Super Admin.
    const expiryDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    sub = await PharmacySubscription.findOneAndUpdate({ pharmacy: pharmacyId }, { $setOnInsert: {
      pharmacy: pharmacyId,
      plan: premiumPlan._id,
      tier: 'Premium',
      status: 'Active',
      billingCycle: 'Monthly',
      startDate: new Date(),
      expiryDate,
      adCreditsRemaining: premiumPlan.pharmacyEntitlements.monthlyAdCredits ?? 0,
      notes: 'Default 30-day pilot tier assigned automatically'
    } }, { upsert: true, returnDocument: 'after' });
    sub = await PharmacySubscription.findById(sub._id).populate('plan');
  }

  const now = new Date();
  if (sub.expiryDate && new Date(sub.expiryDate) < now && sub.status === 'Active') {
    await expireSubscription(sub);
    sub = await PharmacySubscription.findById(sub._id).populate('plan');
  }

  const activePlan = sub.status === 'Active' && sub.plan ? sub.plan : basicPlan;
  return {
    subscription: sub,
    tier: sub.status === 'Active' ? sub.tier : 'Expired',
    status: sub.status,
    plan: activePlan,
    entitlements: sub.status === 'Active'
      ? (activePlan.pharmacyEntitlements || basicPlan.pharmacyEntitlements)
      : basicPlan.pharmacyEntitlements
  };
}

async function expireSubscription(sub, freePlan) {
  const Model = sub.constructor;
  await Model.db.transaction(async session => {
    const update = { $set: { status: 'Expired' } };
    if (freePlan) {
      Object.assign(update.$set, { tier: 'Free', plan: freePlan._id, autoRenew: false });
      update.$push = { history: { action: 'EXPIRED', fromTier: 'Premium', toTier: 'Free', date: new Date() } };
    }
    const changed = await Model.updateOne({ _id: sub._id, status: 'Active', expiryDate: sub.expiryDate }, update, { session });
    if (!changed.modifiedCount) return;
    const recipients = freePlan ? [sub.customer] : await require('../models/User').distinct('_id',
      { assignedPharmacy: sub.pharmacy, role: 'Pharmacy Owner' }).session(session);
    for (const recipient of recipients) await new (require('../models/Notification'))({ recipient, pharmacy: sub.pharmacy,
      type: 'SUBSCRIPTION_EXPIRY', title: 'Subscription expired', message: 'Your ' + sub.tier + ' subscription period has ended.',
      link: freePlan ? '/subscription' : '/pharmacy-subscription' }).save({ session });
  });
}

async function expireSubscriptions() {
  const due = { status: 'Active', expiryDate: { $ne: null, $lte: new Date() } };
  for (const sub of await CustomerSubscription.find({ ...due, tier: 'Premium' }).select('customer'))
    await getCustomerEntitlements(sub.customer);
  for (const sub of await PharmacySubscription.find(due).select('pharmacy'))
    await getPharmacyEntitlements(sub.pharmacy);
}

function calculateCustomerDeliveryFee(subtotal, customerBenefits, baseDeliveryFee = 60) {
  if (!customerBenefits) return { deliveryFee: baseDeliveryFee, discountApplied: 0, reason: 'Standard delivery' };
  const pct = Number(customerBenefits.deliveryDiscountPct || 0);
  const threshold = Number(customerBenefits.freeDeliveryThreshold || 0);

  if (threshold > 0 && subtotal >= threshold) {
    return { deliveryFee: 0, discountApplied: baseDeliveryFee, reason: `Free delivery on orders ≥ ৳${threshold}` };
  }
  if (pct >= 100) {
    return { deliveryFee: 0, discountApplied: baseDeliveryFee, reason: 'Premium 100% free delivery benefit' };
  }
  if (pct > 0) {
    const discounted = Math.max(0, Number((baseDeliveryFee * (1 - pct / 100)).toFixed(2)));
    return { deliveryFee: discounted, discountApplied: Number((baseDeliveryFee - discounted).toFixed(2)), reason: `Premium ${pct}% delivery discount` };
  }
  return { deliveryFee: baseDeliveryFee, discountApplied: 0, reason: 'Standard delivery fee' };
}

module.exports = {
  withCustomerQuota,
  expireSubscriptions,
  DEFAULT_PLANS,
  ensureDefaultPlans,
  getCustomerEntitlements,
  getPharmacyEntitlements,
  calculateCustomerDeliveryFee
};
