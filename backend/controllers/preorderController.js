const { uploadedPrescription, withPrivateAttachment } = require('../services/prescriptionAttachment');
const Preorder = require('../models/Preorder');
const Medicine = require('../models/Medicine');
const Order = require('../models/Order');
const { getCustomerEntitlements } = require('../services/subscriptionService');
const {
  reconcilePreordersForMedicine,
  expireStaleReservations
} = require('../services/preorderService');
const { createNotification, notifyPharmacyStaff } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

function scope(user) {
  if (user.role === 'Super Admin') return {};
  if (user.role === 'Customer') return { customer: user._id };
  const pharmacy = user.assignedPharmacy?._id || user.assignedPharmacy;
  if (!pharmacy) throw new Error('A branch assignment is required.');
  return { pharmacy };
}

exports.getPreorders = async (req, res) => {
  try {


    const filter = {};
    if (req.user.role === 'Customer') {
      filter.customer = req.user._id;
    } else if (['Pharmacy Owner', 'Pharmacist', 'Store Assistant'].includes(req.user.role)) {
      const pharmId = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
      if (!pharmId) return res.json([]);
      filter.pharmacy = pharmId;
    } else if (req.query.pharmacy) {
      filter.pharmacy = req.query.pharmacy;
    }

    const preorders = await Preorder.find(filter)
      .sort({ priority: 1, createdAt: -1 })
      .populate('customer', 'name email phone')
      .populate('pharmacy', 'name location')
      .populate('medicine', 'name genericName stockQuantity sellPrice requiresPrescription')
      .populate('linkedRestockOrder', 'status estimatedDeliveryDate');

    res.json(await Promise.all(preorders.map(withPrivateAttachment)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.createPreorder = async (req, res) => {
  try {
    const { medicineId, quantity = 1, fulfillmentPreference = 'Pickup', deliveryAddress = '', notes = '' } = req.body;
    if (!Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1) return res.status(400).json({ message: 'Enter a positive whole quantity.' });
    const med = await Medicine.findById(medicineId);
    if (!med) return res.status(404).json({ message: 'Medicine not found' });

    const prescriptionImage = uploadedPrescription(req);

    if (med.requiresPrescription && !prescriptionImage) {
      return res.status(400).json({
        message: 'This is a prescription-required medicine. Please upload a valid prescription copy to preorder.'
      });
    }

    const entitlements = await getCustomerEntitlements(req.user._id);
    const priority = entitlements.benefits?.priorityPreorder ? 'Priority' : 'Standard';

    const preorder = await Preorder.db.transaction(async session => {
      const preorder = await new Preorder({
        customer: req.user._id,
        pharmacy: med.pharmacy,
        medicine: med._id,
        medicineName: med.name,
        genericName: med.genericName || '',
        quantity: Math.max(1, Number(quantity)),
        unitPrice: med.sellPrice,
        priority,
        fulfillmentPreference,
        deliveryAddress,
        requiresPrescription: med.requiresPrescription,
        prescriptionImage,
        prescriptionStatus: med.requiresPrescription ? 'Pending' : 'Not Required',
        status: med.requiresPrescription ? 'Pending Verification' : 'Awaiting Stock',
        notes
      }).save({ session });

      // Only trigger restock procurement automatically once Rx is not required (or after Pharmacist verifies Rx!)
      if (!med.requiresPrescription) {
        await reconcilePreordersForMedicine(med._id, med.pharmacy, session);
      }
      return preorder;
    });

    await notifyPharmacyStaff(med.pharmacy, ['Pharmacist', 'Pharmacy Owner'], {
      type: 'PREORDER_AVAILABLE',
      severity: med.requiresPrescription ? 'urgent' : 'info',
      title: `New ${priority} Preorder: ${med.name}`,
      message: `${req.user.name} preordered ${preorder.quantity}× ${med.name}${med.requiresPrescription ? ' (Rx verification required)' : ''}.`,
      link: '/preorders'
    });

    await logAudit({
      req,
      action: 'PREORDER',
      resourceType: 'Preorder',
      resourceId: preorder._id,
      resourceLabel: `Created ${priority} preorder for ${med.name} ×${preorder.quantity}`,
      pharmacy: med.pharmacy
    });

    const populated = await Preorder.findById(preorder._id)
      .populate('pharmacy', 'name location')
      .populate('medicine', 'name genericName stockQuantity sellPrice')
      .populate('linkedRestockOrder', 'status estimatedDeliveryDate');

    res.status(201).json(populated);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.verifyPreorderRx = async (req, res) => {
  try {
    const { action, note } = req.body; // 'Approve' | 'Reject'
    if (!['Approve', 'Reject'].includes(action)) return res.status(400).json({ message: 'Choose Approve or Reject.' });
    const preorder = await Preorder.db.transaction(async session => {
      const approved = action === 'Approve';
      const record = await Preorder.findOneAndUpdate({ _id: req.params.id, ...scope(req.user), status: 'Pending Verification' },
        { prescriptionStatus: approved ? 'Verified' : 'Rejected', status: approved ? 'Awaiting Stock' : 'Rejected',
          verifiedBy: req.user._id, verificationNote: note || 'Prescription review: ' + action }, { session, returnDocument: 'after' });
      if (record && approved) await reconcilePreordersForMedicine(record.medicine, record.pharmacy, session);
      return record;
    });
    if (!preorder) return res.status(409).json({ message: 'No pending prescription at this branch.' });

    await createNotification({
      recipient: preorder.customer,
      pharmacy: preorder.pharmacy,
      type: 'PREORDER_AVAILABLE',
      severity: action === 'Approve' ? 'info' : 'urgent',
      title: `Preorder Rx ${action === 'Approve' ? 'Verified' : 'Rejected'}: ${preorder.medicineName}`,
      message: preorder.verificationNote,
      link: '/preorders'
    });

    await logAudit({
      req,
      action: 'VERIFY',
      resourceType: 'Preorder',
      resourceId: preorder._id,
      resourceLabel: `${action}d preorder Rx for ${preorder.medicineName}`,
      pharmacy: preorder.pharmacy
    });

    res.json(preorder);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.convertPreorderToOrder = async (req, res) => {
  try {
    const { preorder, order } = await Order.db.transaction(async session => {
      const preorder = await Preorder.findOne({ _id: req.params.id, ...scope(req.user), status: 'Stock Arrived - Reserved',
        reservedUntil: { $gt: new Date() } }).session(session);
      if (!preorder) throw new Error('No active reservation is available for conversion.');
      const med = await Medicine.findOneAndUpdate({ _id: preorder.medicine, pharmacy: preorder.pharmacy,
        expiryDate: { $gt: new Date() }, stockQuantity: { $gte: preorder.quantity } },
        { $inc: { stockQuantity: -preorder.quantity } }, { session, returnDocument: 'after' });
      if (!med) throw new Error('Reserved batch is unavailable.');
      const subtotal = med.sellPrice * preorder.quantity;
      const delivery = preorder.fulfillmentPreference === 'Delivery';
      const benefits = (await getCustomerEntitlements(preorder.customer)).benefits;
      const { deliveryFee } = require('../services/subscriptionService').calculateCustomerDeliveryFee(subtotal, benefits, delivery ? 60 : 0);
      const clinical = await require('../services/clinicalService').evaluateClinicalSafety({ medicines: [med], customerId: preorder.customer });
      const order = await new Order({ customer: preorder.customer, pharmacy: preorder.pharmacy,
        medicines: [{ medicine: med._id, quantity: preorder.quantity, price: med.sellPrice, costPrice: med.purchasePrice }],
        totalAmount: Number((subtotal * 1.08 + deliveryFee).toFixed(2)), deliveryFee, deliveryMethod: preorder.fulfillmentPreference,
        paymentMethod: delivery ? 'Cash on Delivery' : 'Cash', paymentStatus: 'Pending', allocated: true,
        deliveryAddress: preorder.deliveryAddress, prescriptionImage: preorder.prescriptionImage, preorderRef: preorder._id,
        clinicalCheckSummary: { checkedAt: new Date(), warningCount: clinical.warningCount, highestSeverity: clinical.highestSeverity,
          pharmacistDecision: clinical.requiresPharmacistReview ? 'Pending Review' : 'Not Required' },
        status: 'Confirmed', statusTimeline: [{ status: 'Confirmed', note: 'Converted from reservation.' }]
      }).save({ session });
      preorder.status = 'Converted to Order';
      preorder.convertedOrder = order._id;
      await preorder.save({ session });
      return { preorder, order };
    });
    await logAudit({
      req,
      action: 'PREORDER',
      resourceType: 'Preorder',
      resourceId: preorder._id,
      resourceLabel: `Converted preorder ${preorder.medicineName} ×${preorder.quantity} to Order #${String(order._id).slice(-6).toUpperCase()}`,
      pharmacy: preorder.pharmacy
    });

    res.json({ preorder, order });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.cancelPreorder = async (req, res) => {
  try {
    const preorder = await Preorder.findOne({ _id: req.params.id, ...scope(req.user) });
    if (!preorder) return res.status(404).json({ message: 'Preorder not found' });

    const isOwner = String(preorder.customer) === String(req.user._id);
    const isStaff = ['Pharmacy Owner', 'Pharmacist', 'Store Assistant', 'Super Admin'].includes(req.user.role);
    if (!isOwner && !isStaff) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    if (['Converted to Order', 'Cancelled', 'Expired'].includes(preorder.status)) {
      return res.status(400).json({ message: `Cannot cancel preorder in ${preorder.status} state` });
    }

    preorder.$where = { status: preorder.status };
    preorder.status = 'Cancelled';
    await preorder.save();
    await reconcilePreordersForMedicine(preorder.medicine, preorder.pharmacy);

    await logAudit({
      req,
      action: 'PREORDER',
      resourceType: 'Preorder',
      resourceId: preorder._id,
      resourceLabel: `Cancelled preorder for ${preorder.medicineName}`,
      pharmacy: preorder.pharmacy,
      status: 'Warning'
    });

    res.json(preorder);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
