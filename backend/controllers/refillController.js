const RefillReminder = require('../models/RefillReminder');
const Order = require('../models/Order');
const Medicine = require('../models/Medicine');
const HealthProfile = require('../models/HealthProfile');
const { withCustomerQuota } = require('../services/subscriptionService');
const { logAudit } = require('../services/auditService');

exports.getRefillReminders = async (req, res) => {
  try {
    const filter = {};
    if (req.user.role === 'Customer') {
      filter.customer = req.user._id;
    } else if (['Pharmacist', 'Pharmacy Owner'].includes(req.user.role)) {
      const pharmId = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
      filter.consentGiven = true;
      if (!pharmId) return res.sendStatus(403);
      filter.pharmacy = pharmId;
    }

    const reminders = await RefillReminder.find(filter)
      .sort({ nextReminderDate: 1 })
      .populate('medicine', 'name genericName sellPrice stockQuantity')
      .populate('pharmacy', 'name location')
      .populate('customer', 'name email phone')
      .populate('validatedBy', 'name role');

    res.json(reminders);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getEligiblePurchases = async (req, res) => {
  try {
    const orders = await Order.find({
      customer: req.user._id,
      ...Order.completedSales()
    })
      .sort({ createdAt: -1 })
      .populate('medicines.medicine', 'name genericName sellPrice stockQuantity')
      .populate('pharmacy', 'name location');

    const seen = new Map();
    for (const order of orders) {
      for (const item of order.medicines || []) {
        const med = item.medicine;
        if (!med) continue;
        const key = String(med._id);
        if (!seen.has(key)) {
          seen.set(key, {
            medicineId: med._id,
            medicineName: med.name,
            genericName: med.genericName || '',
            lastPurchasedAt: order.createdAt,
            quantityPurchased: item.quantity,
            pharmacyId: order.pharmacy?._id || order.pharmacy,
            pharmacyName: order.pharmacy?.name || 'Pharmacy',
            orderId: order._id
          });
        }
      }
    }

    res.json(Array.from(seen.values()));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.createRefillReminder = async (req, res) => {
  try {
    const {
      healthProfileId,
      medicineId,
      sourceOrderId,
      intervalDays,
      dosageInstructions,
      consentGiven
    } = req.body;

    if (consentGiven !== true) {
      return res.status(400).json({ message: 'Explicit customer consent is required to schedule medication refill reminders.' });
    }

    const targetCustomer = req.user._id;

    // Check health profile consent if linked
    if (healthProfileId) {
      const hp = await HealthProfile.findById(healthProfileId);
      if (!hp || String(hp.owner) !== String(targetCustomer) || !hp.consentRefillReminders) {
        return res.status(403).json({ message: 'Refill reminder consent is disabled on this health profile.' });
      }
    }

    if (!Number.isInteger(Number(intervalDays)) || intervalDays < 1 || intervalDays > 365) {
      return res.status(400).json({ message: 'Choose a refill interval between 1 and 365 days.' });
    }
    const purchase = await Order.findOne({ _id: sourceOrderId, customer: targetCustomer, ...Order.completedSales(), 'medicines.medicine': medicineId });
    if (!purchase) return res.status(400).json({ message: 'Choose a medicine from your completed purchases.' });
    const med = await Medicine.findById(medicineId);
    if (!med) return res.status(404).json({ message: 'Medicine unavailable.' });
    const resolvedName = med.name;
    const resolvedGeneric = med.genericName;
    const resolvedPharmacy = purchase.pharmacy;
    const baseDate = purchase.createdAt;
    const nextDate = new Date(baseDate.getTime() + Number(intervalDays) * 24 * 60 * 60 * 1000);


    const filter = { customer: targetCustomer, status: { $in: ['Active', 'Paused'] } };
    const reminder = await withCustomerQuota(targetCustomer, 'maxRefillReminders', RefillReminder, filter, session => new RefillReminder({
      customer: targetCustomer,
      healthProfile: healthProfileId || undefined,
      medicine: medicineId || undefined,
      medicineName: resolvedName,
      genericName: resolvedGeneric,
      pharmacy: resolvedPharmacy || undefined,
      sourceOrder: sourceOrderId || undefined,
      intervalDays: Number(intervalDays),
      dosageInstructions: dosageInstructions || '',
      lastPurchasedAt: baseDate,
      nextReminderDate: nextDate,
      consentGiven: true,
      history: [{
        triggeredAt: new Date(),
        channel: 'In-App',
        status: 'Acknowledged',
        note: `Reminder scheduled every ${intervalDays} day(s)`
      }]
    }).save({ session }));

    await logAudit({
      req,
      action: 'CREATE',
      resourceType: 'RefillReminder',
      resourceId: reminder._id,
      resourceLabel: `Scheduled refill reminder for ${resolvedName} every ${intervalDays} days`,
      pharmacy: resolvedPharmacy
    });

    res.status(201).json(reminder);
  } catch (error) {
    res.status(error.status || 400).json({ message: error.message });
  }
};

exports.updateRefillReminder = async (req, res) => {
  try {
    const reminder = await RefillReminder.findById(req.params.id);
    if (!reminder) return res.status(404).json({ message: 'Refill reminder not found' });

    const isOwner = String(reminder.customer) === String(req.user._id);
    const isStaff = ['Pharmacist', 'Pharmacy Owner', 'Super Admin'].includes(req.user.role);
    const branch = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
    if (!isOwner && !(isStaff && (req.user.role === 'Super Admin' || (branch && String(branch) === String(reminder.pharmacy) && reminder.consentGiven)))) {
      return res.status(403).json({ message: 'Not authorized to modify this reminder' });
    }

    const { intervalDays, dosageInstructions, status, snoozeDays, validateSchedule, validationNote } = req.body;
    if (!isOwner && [intervalDays, dosageInstructions, status, snoozeDays].some(value => value !== undefined)) {
      return res.status(403).json({ message: 'The customer manages this reminder schedule.' });
    }
    const previousStatus = reminder.status;

    if (intervalDays !== undefined) {
      if (!Number.isInteger(Number(intervalDays)) || intervalDays < 1 || intervalDays > 365) return res.status(400).json({ message: 'Invalid interval.' });
      reminder.intervalDays = Number(intervalDays);
      reminder.nextReminderDate = new Date(
        new Date(reminder.lastPurchasedAt || Date.now()).getTime() + reminder.intervalDays * 24 * 60 * 60 * 1000
      );
    }
    if (dosageInstructions !== undefined) reminder.dosageInstructions = dosageInstructions;
    if (status && ['Active', 'Paused', 'Completed', 'Cancelled'].includes(status)) {
      reminder.status = status;
      reminder.history.push({ status: 'Acknowledged', note: `Status updated to ${status}` });
    }
    if (snoozeDays !== undefined) {
      if (!Number.isInteger(Number(snoozeDays)) || snoozeDays < 1 || snoozeDays > 365) return res.status(400).json({ message: 'Invalid snooze duration.' });
      reminder.nextReminderDate = new Date(Date.now() + Number(snoozeDays) * 24 * 60 * 60 * 1000);
      reminder.history.push({ status: 'Snoozed', note: `Snoozed by ${snoozeDays} day(s)` });
    }
    if (validateSchedule && isStaff) {
      reminder.validatedBy = req.user._id;
      reminder.validatedByRole = req.user.role;
      reminder.validationNote = validationNote || 'Schedule validated by pharmacist';
    }

    if (['Completed', 'Cancelled'].includes(previousStatus) && ['Active', 'Paused'].includes(reminder.status)) {
      const filter = { customer: reminder.customer, status: { $in: ['Active', 'Paused'] } };
      reminder.$where = { status: previousStatus };
      await withCustomerQuota(reminder.customer, 'maxRefillReminders', RefillReminder, filter, session => reminder.save({ session }));
    } else {
      await reminder.save();
    }
    res.json(reminder);
  } catch (error) {
    res.status(error.status || 400).json({ message: error.message });
  }
};

exports.processDueRefillReminders = async (req, res) => {
  try {
    const filter = req.user.role === 'Customer' ? { customer: req.user._id } : {};
    if (!['Super Admin', 'Customer'].includes(req.user.role)) {
      const branch = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
      if (!branch) return res.status(403).json({ message: 'Branch assignment required.' });
      filter.pharmacy = branch;
    }
    const sentCount = await require('../services/reminderScheduler').sendRefills(filter);
    res.json({ processedCount: sentCount });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.deleteRefillReminder = async (req, res) => {
  try {
    const reminder = await RefillReminder.findById(req.params.id);
    if (!reminder) return res.status(404).json({ message: 'Refill reminder not found' });
    if (String(reminder.customer) !== String(req.user._id) && req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }
    await RefillReminder.findByIdAndDelete(req.params.id);
    res.json({ message: 'Refill reminder removed' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
