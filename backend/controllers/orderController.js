const { uploadedPrescription, withPrivateAttachment } = require('../services/prescriptionAttachment');
const Order = require('../models/Order');
const User = require('../models/User');
const { getRewards, couponDiscount } = require('../services/rewards');
const { quoteMedicines, adjustOrderStock, orderError } = require('../services/orderInventory');

function orderScope(user) {
  if (user.role === 'Super Admin') return {};
  if (user.role === 'Customer') return { customer: user._id };
  const branch = user.assignedPharmacy?._id || user.assignedPharmacy;
  if (!branch || !['Pharmacy Owner', 'Pharmacist', 'Store Assistant'].includes(user.role)) {
    throw orderError('A pharmacy staff assignment is required.', 403);
  }
  return { pharmacy: branch };
}

function findOrder(req) {
  return Order.findOne({ _id: req.params.id, ...orderScope(req.user) });
}

async function changeOrder(req, mutate) {
  return Order.db.transaction(async session => {
    const order = await findOrder(req).session(session);
    if (!order) throw orderError('Order not found.', 404);
    await mutate(order, session);
    return order.save({ session });
  });
}
const AdCampaign = require('../models/AdCampaign');
const { evaluateClinicalSafety, canReviewCustomer } = require('../services/clinicalService');
const { getCustomerEntitlements, calculateCustomerDeliveryFee } = require('../services/subscriptionService');
const { createNotification, notifyPharmacyStaff, syncInventoryAlertsForPharmacy } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

async function visibleOrders(user) {
  const filter = orderScope(user);
  if (user.role === 'Customer') {
    const { benefits } = await getCustomerEntitlements(user._id);
    const cutoff = new Date();
    cutoff.setUTCMonth(cutoff.getUTCMonth() - benefits.extendedHistoryMonths);
    filter.$or = [{ createdAt: { $gte: cutoff } }, { status: { $nin: ['Delivered', 'Cancelled', 'Rejected'] },
      $nor: [{ saleChannel: 'POS' }, { 'statusTimeline.0.note': /^POS Sale completed/i }] },
      { 'returnRequest.status': 'Requested' }];
  }
  return filter;
}

exports.getOrders = async (req, res) => {
  try {
    const filter = await visibleOrders(req.user);
    if (req.user.role === 'Super Admin' && req.query.pharmacy) filter.pharmacy = req.query.pharmacy;

    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .populate('customer', 'name email phone')
      .populate('pharmacy', 'name location')
      .populate('medicines.medicine', 'name genericName requiresPrescription sellPrice');

    res.json(await Promise.all(orders.map(withPrivateAttachment)));
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

// @desc    Checkout / Place Order (Online)
exports.createOrder = async (req, res) => {
  try {
    const { pharmacy, paymentMethod, deliveryMethod, attributedCampaign } = req.body;
    const { docs: medDocs, medicines, subtotal } = await quoteMedicines(req.body.medicines, pharmacy);

    const medsRequiringRx = medDocs.filter(m => m.requiresPrescription);

    const prescriptionImage = uploadedPrescription(req);

    if (medsRequiringRx.length > 0 && !prescriptionImage) {
      return res.status(400).json({ message: 'Order contains prescription-only medicine. Please upload a prescription copy.' });
    }

    // Evaluate clinical drug interactions & customer consented allergies
    const clinicalResult = await evaluateClinicalSafety({
      medicines: medDocs,
      customerId: req.user._id
    });

    // Apply Customer Subscription delivery fee rules if delivery selected
    const entitlements = await getCustomerEntitlements(req.user._id);
    const baseDelivery = (deliveryMethod === 'Pickup') ? 0 : 60;
    const deliveryCalc = calculateCustomerDeliveryFee(subtotal, entitlements.benefits, baseDelivery);
    const coupon = await couponDiscount(req.body.coupon, req.user._id, subtotal);
    const computedTax = Number(((subtotal - coupon) * 0.08).toFixed(2));
    const computedTotal = Number((subtotal - coupon + computedTax + deliveryCalc.deliveryFee).toFixed(2));

    // Validate optional ad attribution (never for Rx-only orders)
    let validCampaignId = null;
    if (attributedCampaign && medsRequiringRx.length === 0) {
      const camp = await AdCampaign.findOne({ _id: attributedCampaign, status: 'Approved', pharmacy, startDate: { $lte: new Date() }, endDate: { $gte: new Date() }, $expr: { $lt: ['$spent', '$budget'] },
        $or: [{ medicine: null }, { medicine: { $in: medDocs.map(doc => doc._id) } }] });
      if (camp) validCampaignId = camp._id;
    }

    const order = new Order({
      customer: req.user._id,
      customerName: req.user.name,
      pharmacy,
      medicines,
      totalAmount: computedTotal,
      paymentMethod: paymentMethod || 'Cash on Delivery',
      deliveryMethod: deliveryMethod || 'Delivery',
      deliveryFee: deliveryCalc.deliveryFee,
      discountAmount: deliveryCalc.discountApplied,
      couponDiscount: coupon,
      deliveryAddress: req.body.deliveryAddress || req.user.address,
      contactPhone: req.body.contactPhone || req.user.phone,
      deliveryNotes: req.body.deliveryNotes,
      prescriptionImage,
      attributedCampaign: validCampaignId,
      clinicalCheckSummary: {
        checkedAt: new Date(),
        warningCount: clinicalResult.warningCount,
        highestSeverity: clinicalResult.highestSeverity,
        pharmacistDecision: clinicalResult.requiresPharmacistReview ? 'Pending Review' : 'Not Required'
      },
      statusTimeline: [{
        status: 'Pending',
        note: `Order placed by customer via ${paymentMethod || 'Cash on Delivery'}${clinicalResult.warningCount > 0 ? ` (${clinicalResult.warningCount} clinical alert(s) flagged for pharmacist review)` : ''}`
      }]
    });

    const savedOrder = await order.save();

    if (validCampaignId) {
      await AdCampaign.findByIdAndUpdate(validCampaignId, {
        $inc: { 'metrics.attributedOrders': 1, 'metrics.attributedRevenue': savedOrder.totalAmount }
      });
    }

    await notifyPharmacyStaff(pharmacy, ['Pharmacist', 'Pharmacy Owner'], {
      type: clinicalResult.requiresPharmacistReview ? 'CLINICAL_ALERT' : 'ORDER_UPDATE',
      severity: clinicalResult.requiresPharmacistReview ? 'urgent' : 'info',
      title: clinicalResult.requiresPharmacistReview
        ? `Clinical Alert on Order #${String(savedOrder._id).slice(-6).toUpperCase()}`
        : `New Online Order #${String(savedOrder._id).slice(-6).toUpperCase()}`,
      message: clinicalResult.requiresPharmacistReview
        ? `Order contains ${clinicalResult.warningCount} drug interaction/allergy alert(s) (${clinicalResult.highestSeverity}). Pharmacist verification required.`
        : `New order placed by ${req.user.name} for ৳${savedOrder.totalAmount.toFixed(2)}.`,
      link: '/prescriptions',
      metadata: { orderId: String(savedOrder._id) }
    });

    await logAudit({
      req,
      action: 'CREATE',
      resourceType: 'Order',
      resourceId: savedOrder._id,
      resourceLabel: `Online order #${String(savedOrder._id).slice(-6).toUpperCase()} placed (৳${savedOrder.totalAmount.toFixed(2)})`,
      pharmacy
    });

    res.status(201).json({ ...savedOrder.toObject(), clinicalSafety: clinicalResult });
  } catch (error) {
    res.status(error.status || 400).json({ message: error.message });
  }
};

// @desc    POS Sale (Staff Walk-in) with Clinical Interaction & Allergy Warning integration
exports.createPOSOrder = async (req, res) => {
  try {
    const { pharmacy, paymentMethod, customerName, customerId, declaredAllergies, pharmacistDecision, decisionNote } = req.body;
    const resolvedPharmacy = req.user.role === 'Super Admin'
      ? (pharmacy?._id || pharmacy)
      : orderScope(req.user).pharmacy;
    const { docs: medDocs, medicines, subtotal } = await quoteMedicines(req.body.medicines, resolvedPharmacy);
    const totalAmount = Number((subtotal * 1.08).toFixed(2));

    if (customerId && !await canReviewCustomer(req.user, customerId)) {
      return res.status(403).json({ message: 'Customer profile unavailable at this pharmacy.' });
    }

    // Clinical safety check (never bypassed by ads or promotions)
    const clinicalResult = await evaluateClinicalSafety({
      medicines: medDocs,
      customerId: customerId || null,
      adHocAllergies: Array.isArray(declaredAllergies) ? declaredAllergies : (declaredAllergies ? [declaredAllergies] : [])
    });

    const isPharmacistOrOwner = ['Pharmacist', 'Pharmacy Owner', 'Super Admin'].includes(req.user.role);
    if (clinicalResult.requiresPharmacistReview) {
      if (!['Approved After Review', 'Modified'].includes(pharmacistDecision)) {
        return res.status(409).json({
          code: 'CLINICAL_WARNING_CONFIRMATION_REQUIRED',
          message: 'Clinical drug interaction or allergy warning detected. Pharmacist review and recorded decision are required before completing sale.',
          clinicalSafety: clinicalResult
        });
      }
      if (!isPharmacistOrOwner) {
        return res.status(403).json({
          code: 'PHARMACIST_OVERSIGHT_REQUIRED',
          message: 'An authorized pharmacist or pharmacy owner must complete this review.',
          clinicalSafety: clinicalResult
        });
      }
    }

    const order = new Order({
      saleChannel: 'POS',
      customer: customerId || req.user._id,
      customerName: customerName || 'Walk-in Customer',
      pharmacy: resolvedPharmacy,
      medicines,
      totalAmount,
      paymentMethod: paymentMethod || 'Cash',
      deliveryMethod: 'Pickup',
      status: 'Confirmed',
      paymentStatus: 'Paid',
      allocated: true,
      clinicalCheckSummary: {
        checkedAt: new Date(),
        warningCount: clinicalResult.warningCount,
        highestSeverity: clinicalResult.highestSeverity,
        pharmacistDecision: clinicalResult.requiresPharmacistReview
          ? (pharmacistDecision || 'Approved After Review')
          : 'Not Required',
        decisionNote: decisionNote || '',
        reviewedBy: clinicalResult.requiresPharmacistReview ? req.user._id : undefined,
        reviewedAt: clinicalResult.requiresPharmacistReview ? new Date() : undefined
      },
      statusTimeline: [{
        status: 'Confirmed',
        note: `POS Sale completed via ${paymentMethod || 'Cash'}${clinicalResult.warningCount > 0 ? ` | Clinical decision: ${pharmacistDecision}` : ''}`
      }]
    });

    const savedOrder = await Order.db.transaction(async session => {
      await adjustOrderStock(order, -1, session);
      return order.save({ session });
    });

    if (clinicalResult.warningCount > 0) {
      await logAudit({
        req,
        action: 'CLINICAL_REVIEW',
        resourceType: 'Order',
        resourceId: savedOrder._id,
        resourceLabel: `POS clinical warning (${clinicalResult.highestSeverity}) reviewed: ${pharmacistDecision}`,
        details: { warnings: clinicalResult.warnings, decisionNote },
        pharmacy: resolvedPharmacy,
        status: 'Warning'
      });
    }

    await logAudit({
      req,
      action: 'CREATE',
      resourceType: 'Order',
      resourceId: savedOrder._id,
      resourceLabel: `POS Sale #${String(savedOrder._id).slice(-6).toUpperCase()} (৳${savedOrder.totalAmount})`,
      pharmacy: resolvedPharmacy
    });

    await syncInventoryAlertsForPharmacy(resolvedPharmacy);

    res.status(201).json({ ...savedOrder.toObject(), clinicalSafety: clinicalResult });
  } catch (error) {
    res.status(error.status || 400).json({ message: error.message });
  }
};

// @desc    Simulate Payment & Confirm Order
exports.confirmOrder = async (req, res) => {
  try {
    const order = await changeOrder(req, async (record, session) => {
      if (record.status !== 'Pending') throw orderError('Only pending orders can be confirmed.', 409);
      if (!['Cash on Delivery', 'Cash'].includes(record.paymentMethod)) throw orderError('Use online payment for this order.', 409);
      if (!record.allocated) await adjustOrderStock(record, -1, session);
      record.status = 'Confirmed';
      record.allocated = true;
      record.paymentStatus = record.paymentMethod === 'Cash on Delivery' ? 'Pending' : 'Paid';
      record.statusTimeline.push({ status: 'Confirmed', note: 'Order confirmed. Stock allocated.' });
    });
    await syncInventoryAlertsForPharmacy(order.pharmacy);
    await createNotification({
      recipient: order.customer,
      pharmacy: order.pharmacy,
      type: 'ORDER_UPDATE',
      title: `Order Confirmed #${String(order._id).slice(-6).toUpperCase()}`,
      message: 'Your payment has been confirmed and your order is queued for pharmacy review.',
      link: '/orders'
    });
    await logAudit({
      req,
      action: 'STATUS_CHANGE',
      resourceType: 'Order',
      resourceId: order._id,
      resourceLabel: `Confirmed order #${String(order._id).slice(-6).toUpperCase()}`,
      pharmacy: order.pharmacy
    });

    res.json({ message: 'Payment confirmed and stock updated', order });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

// @desc    Pharmacist Verification (Approve / Reject) with Clinical Decision Logging
exports.verifyOrder = async (req, res) => {
  try {
    const { action, note, clinicalDecision, clinicalNote } = req.body;
    if (!['Approve', 'Reject'].includes(action)) throw orderError('Choose Approve or Reject.');
    if (action === 'Approve' && clinicalDecision && !['Approved After Review', 'Modified'].includes(clinicalDecision)) {
      throw orderError('An approved review decision is required.');
    }
    const order = await changeOrder(req, async (record, session) => {
      if (record.status !== 'Confirmed' && !(action === 'Reject' && record.status === 'Pending')) {
        throw orderError('Only confirmed orders can be approved. Pending orders can also be rejected.', 409);
      }
      if (action === 'Reject' && (record.allocated ?? record.status === 'Confirmed')) {
        await adjustOrderStock(record, 1, session);
        record.allocated = false;
      }
      record.status = action === 'Approve' ? 'Being Processed' : 'Rejected';
      record.statusTimeline.push({ status: record.status, note: note || 'Prescription review: ' + action });
      record.clinicalCheckSummary.pharmacistDecision = action === 'Reject' ? 'Rejected' : clinicalDecision || 'Approved After Review';
      record.clinicalCheckSummary.decisionNote = clinicalNote || note || '';
      record.clinicalCheckSummary.reviewedBy = req.user._id;
      record.clinicalCheckSummary.reviewedAt = new Date();
    });

    await createNotification({
      recipient: order.customer,
      pharmacy: order.pharmacy,
      type: 'ORDER_UPDATE',
      severity: action === 'Approve' ? 'info' : 'urgent',
      title: `Prescription ${action === 'Approve' ? 'Approved' : 'Rejected'} (#${String(order._id).slice(-6).toUpperCase()})`,
      message: note || (action === 'Approve' ? 'Your prescription has been verified and is being prepared.' : 'Your prescription could not be verified by the pharmacist.'),
      link: '/orders'
    });

    await logAudit({
      req,
      action: 'VERIFY',
      resourceType: 'Order',
      resourceId: order._id,
      resourceLabel: `Pharmacist ${action}d order #${String(order._id).slice(-6).toUpperCase()}`,
      details: { action, note, clinicalDecision },
      pharmacy: order.pharmacy,
      status: action === 'Approve' ? 'Success' : 'Warning'
    });

    res.json(await withPrivateAttachment(order));
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

// @desc    Update Status (Internal Staff)
exports.updateOrderStatus = async (req, res) => {
  try {
    const { status, note } = req.body;
    let oldStatus;
    const order = await changeOrder(req, async record => {
      const next = { Confirmed: 'Being Processed', 'Being Processed': 'Dispatched', Dispatched: 'Delivered' };
      oldStatus = record.status;
      if (record.deliveryMethod === 'Delivery' && ['Dispatched', 'Delivered'].includes(status)) throw orderError('Use the rider delivery workflow.', 409);
      if (next[oldStatus] !== status) throw orderError('Invalid fulfillment transition.', 409);
      if (oldStatus === 'Confirmed' && (record.prescriptionImage || record.clinicalCheckSummary?.pharmacistDecision === 'Pending Review')) {
        throw orderError('Complete the pharmacist review before fulfillment.', 409);
      }
      if (status === 'Delivered' && ['Cash', 'Cash on Delivery'].includes(record.paymentMethod)) record.paymentStatus = 'Paid';
      record.status = status;
      record.statusTimeline.push({ status, note: note || 'Status updated to ' + status });
    });

    await createNotification({
      recipient: order.customer,
      pharmacy: order.pharmacy,
      type: 'ORDER_UPDATE',
      title: `Order #${String(order._id).slice(-6).toUpperCase()}: ${status}`,
      message: note || `Your order status changed from ${oldStatus} to ${status}.`,
      link: '/orders'
    });

    await logAudit({
      req,
      action: 'STATUS_CHANGE',
      resourceType: 'Order',
      resourceId: order._id,
      resourceLabel: `Order #${String(order._id).slice(-6).toUpperCase()} status: ${oldStatus} → ${status}`,
      pharmacy: order.pharmacy
    });

    res.json(order);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

// @desc    Get order by ID
exports.getOrderById = async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.params.id, ...await visibleOrders(req.user) })
      .populate('customer', 'name email phone createdAt')
      .populate('pharmacy', 'name location address contactPhone')
      .populate('medicines.medicine', 'name genericName requiresPrescription sellPrice');
    if (!order) return res.status(404).json({ message: 'Order not found' });

    res.json(await withPrivateAttachment(order));
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

// @desc    Cancel Order (Customer)
exports.cancelOrder = async (req, res) => {
  try {
    const order = await changeOrder(req, async (record, session) => {
      if (!['Pending', 'Confirmed', 'Being Processed'].includes(record.status)) {
        throw orderError('This order can no longer be cancelled.', 409);
      }
      if (record.gateway?.initiatedAt && !record.gateway?.validatedAt) throw orderError('An online payment is in progress.', 409);
      if (record.allocated ?? record.paymentStatus === 'Paid') {
        await adjustOrderStock(record, 1, session);
        record.allocated = false;
      }
      record.status = 'Cancelled';
      record.statusTimeline.push({ status: 'Cancelled', note: 'Order cancelled by customer' });
    });
    await logAudit({
      req,
      action: 'STATUS_CHANGE',
      resourceType: 'Order',
      resourceId: order._id,
      resourceLabel: `Cancelled order #${String(order._id).slice(-6).toUpperCase()}`,
      pharmacy: order.pharmacy,
      status: 'Warning'
    });

    res.json({ message: 'Order cancelled and stock restored if applicable', order });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

exports.getRewards = async (req, res) => res.json(await getRewards(req.user._id));

exports.requestReturn = async (req, res) => {
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  if (!reason || reason.length > 500) return res.status(400).json({ message: 'Enter a return reason of up to 500 characters.' });
  const order = await Order.findOneAndUpdate({ _id: req.params.id, customer: req.user._id, status: 'Delivered',
    'returnRequest.status': { $exists: false } }, { $set: { returnRequest: { status: 'Requested', reason } } }, { new: true });
  if (!order) return res.status(409).json({ message: 'Only a delivered order without an existing return can be requested.' });
  await notifyPharmacyStaff(order.pharmacy, ['Pharmacy Owner', 'Pharmacist'], { type: 'ORDER_UPDATE', title: 'Return requested', message: 'Review the returned order.', link: '/fulfillment' });
  res.json(order);
};

exports.reviewReturn = async (req, res) => {
  try {
    if (!['Approved', 'Rejected'].includes(req.body.status)) throw orderError('Choose a return decision.');
    const order = await changeOrder(req, async (record, session) => {
      if (record.returnRequest?.status !== 'Requested') throw orderError('No pending return.', 409);
      const approved = req.body.status === 'Approved';
      const restock = approved && req.body.restock === true;
      if (restock) await adjustOrderStock(record, 1, session);
      Object.assign(record.returnRequest, { status: req.body.status, restocked: restock, reviewedAt: new Date(), reviewedBy: req.user._id,
        refundDue: approved && record.paymentStatus === 'Paid' ? record.totalAmount : 0 });
    });
    await logAudit({ req, action: 'STATUS_CHANGE', resourceType: 'Return', resourceId: order._id, resourceLabel: 'Return ' + req.body.status, pharmacy: order.pharmacy });
    await createNotification({ recipient: order.customer, type: 'ORDER_UPDATE', title: 'Return ' + req.body.status, message: 'See your order for the decision and refund due.', link: '/orders' });
    res.json(order);
  } catch (error) { res.status(error.status || 400).json({ message: error.message }); }
};

exports.deliveryBoard = async (req, res) => {
  const rider = req.user.role === 'Delivery Rider';
  const filter = rider ? { rider: req.user._id } : orderScope(req.user);
  const orders = await Order.find({ ...filter, deliveryMethod: 'Delivery', status: { $in: ['Being Processed', 'Dispatched', 'Delivered'] } })
    .select('customerName deliveryAddress contactPhone deliveryNotes deliveryProof rider status paymentMethod totalAmount pharmacy').sort({ updatedAt: -1 }).limit(250);
  const riders = rider ? [] : await User.find({ ... (filter.pharmacy ? { assignedPharmacy: filter.pharmacy } : {}), role: 'Delivery Rider', isApproved: true }).select('name assignedPharmacy');
  res.json({ orders, riders });
};

exports.assignRider = async (req, res) => {
  try {
    const order = await findOrder(req);
    if (!order) throw orderError('Order unavailable.', 404);
    const rider = await User.exists({ _id: req.body.rider, role: 'Delivery Rider', assignedPharmacy: order.pharmacy, isApproved: true });
    if (!rider) throw orderError('Select an approved rider from this branch.');
    const updated = await Order.findOneAndUpdate({ _id: order._id, status: 'Being Processed', deliveryMethod: 'Delivery' },
      { $set: { rider: rider._id, status: 'Dispatched' }, $push: { statusTimeline: { status: 'Dispatched', note: 'Assigned to delivery rider.' } } }, { new: true });
    if (!updated) throw orderError('Only packed delivery orders can be assigned.', 409);
    await createNotification({ recipient: rider._id, type: 'ORDER_UPDATE', title: 'Delivery assigned', message: 'Check your delivery queue.', link: '/deliveries' });
    res.json({ status: updated.status });
  } catch (error) { res.status(error.status || 400).json({ message: error.message }); }
};

exports.completeDelivery = async (req, res) => {
  const receivedBy = typeof req.body.receivedBy === 'string' ? req.body.receivedBy.trim() : '';
  if (!receivedBy || receivedBy.length > 120) return res.status(400).json({ message: 'Enter the recipient name.' });
  const order = await Order.findOne({ _id: req.params.id, rider: req.user._id, status: 'Dispatched' });
  if (!order) return res.status(409).json({ message: 'No assigned delivery awaiting confirmation.' });
  const update = { status: 'Delivered', deliveryProof: { receivedBy, at: new Date() } };
  if (order.paymentMethod === 'Cash on Delivery') update.paymentStatus = 'Paid';
  const result = await Order.updateOne({ _id: order._id, rider: req.user._id, status: 'Dispatched' }, {
    $set: update, $push: { statusTimeline: { status: 'Delivered', note: 'Delivery confirmed by rider.' } } });
  if (!result.modifiedCount) return res.status(409).json({ message: 'Delivery already completed.' });
  await createNotification({ recipient: order.customer, type: 'ORDER_UPDATE', title: 'Order delivered', message: 'Your delivery has been confirmed.', link: '/orders' });
  res.json({ status: 'Delivered' });
};
