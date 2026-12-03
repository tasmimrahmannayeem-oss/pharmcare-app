const RestockOrder = require('../models/RestockOrder');
const Medicine = require('../models/Medicine');
const { reconcilePreordersForMedicine } = require('../services/preorderService');
const { createNotification, notifyPharmacyStaff } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

// @desc    Supplier Dashboard KPIs & Alerts (previously missing endpoint)
exports.getSupplierDashboard = async (req, res) => {
  try {
    const supplierFilter = req.user.role === 'Super Admin' ? {} : { supplier: req.user._id };
    const orders = await RestockOrder.find(supplierFilter)
      .sort({ createdAt: -1 })
      .populate('pharmacy', 'name location')
      .populate('items.medicine', 'name genericName purchasePrice stockQuantity');

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const clientSet = new Set(orders.filter(o => o.pharmacy).map(o => String(o.pharmacy._id)));
    const activeOrdersCount = orders.filter(o => ['Requested', 'Accepted'].includes(o.status)).length;
    const orderValue = order => order.items.reduce((sum, item) => sum + (item.purchasePrice ?? item.medicine?.purchasePrice ?? 0) * item.quantity, 0);
    const delivered = orders.filter(o => o.status === 'Delivered');
    const revenueMTD = delivered.reduce((sum, o) => sum + ((o.receivedAt || o.updatedAt) >= monthStart ? orderValue(o) : 0), 0);
    const timed = delivered.filter(o => o.receivedAt && o.receivedAt >= o.createdAt);
    const averageDeliveryDays = timed.length ? timed.reduce((sum, o) => sum + (o.receivedAt - o.createdAt) / 86400000, 0) / timed.length : null;
    const monthlyRevenue = Array(12).fill(0);
    for (const o of delivered) {
      const date = o.receivedAt || o.updatedAt;
      if (date.getFullYear() === now.getFullYear()) monthlyRevenue[date.getMonth()] += orderValue(o);
    }
    const recentOrders = orders.slice(0, 6).map(o => ({
      id: 'PO-' + String(o._id).slice(-6).toUpperCase(), _id: o._id,
      items: o.items.map(i => (i.medicine?.name || 'Medicine') + ' x' + i.quantity).join(', '),
      value: orderValue(o), status: o.status, date: o.createdAt.toLocaleDateString()
    }));

    // Client low-stock alerts for medicines supplied by this supplier (or across linked client pharmacies)
    const lowStockQuery = {
      stockQuantity: { $lte: 15 }
    };
    if (req.user.role !== 'Super Admin') {
      if (clientSet.size > 0) {
        lowStockQuery.$or = [
          { supplier: req.user._id },
          { pharmacy: { $in: Array.from(clientSet) } }
        ];
      } else {
        lowStockQuery.supplier = req.user._id;
      }
    }

    const lowStockMeds = await Medicine.find(lowStockQuery)
      .populate('pharmacy', 'name location settings')
      .limit(10);

    const stockAlerts = lowStockMeds.map(m => ({
      medicineId: m._id,
      name: m.name,
      client: m.pharmacy?.name || 'Pharmacy Branch',
      pharmacyId: m.pharmacy?._id,
      stock: m.stockQuantity,
      threshold: m.pharmacy?.settings?.lowStockThreshold || 10
    }));

    res.json({
      revenueMTD,
      activeOrdersCount, averageDeliveryDays, monthlyRevenue,
      clientCount: clientSet.size,
      recentOrders,
      stockAlerts
    });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

// @desc    Get all restock requests for a supplier (or Super Admin)
exports.getRestockOrders = async (req, res) => {
  try {
    const filter = req.user.role === 'Super Admin' ? {} : { supplier: req.user._id };
    const orders = await RestockOrder.find(filter)
      .sort({ createdAt: -1 })
      .populate('pharmacy', 'name location')
      .populate('items.medicine', 'name genericName purchasePrice');
    res.json(orders);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

// @desc    Get outgoing restock requests for a Pharmacy Owner
exports.getPharmacyRestockOrders = async (req, res) => {
  try {
    const pharmacyId = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
    const filter = req.user.role === 'Super Admin' ? {} : { pharmacy: pharmacyId };
    const orders = await RestockOrder.find(filter)
      .sort({ createdAt: -1 })
      .populate('supplier', 'name email phone')
      .populate('pharmacy', 'name location')
      .populate('items.medicine', 'name genericName purchasePrice stockQuantity');
    res.json(orders);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

// @desc    Supplier Accept/Reject/Deliver Restock
exports.updateRestockStatus = async (req, res) => {
  try {
    const { status, estimatedDeliveryDate, notes } = req.body;
    const result = await RestockOrder.db.transaction(async session => {
      const filter = { _id: req.params.id };
      if (req.user.role !== 'Super Admin') filter.supplier = req.user._id;
      const order = await RestockOrder.findOne(filter).session(session);
      if (!order) throw Object.assign(new Error('Restock order unavailable.'), { status: 404 });
      const oldStatus = order.status;
      if (oldStatus === status) return { order, oldStatus };
      if (!['Requested', 'Accepted'].includes(oldStatus) || !['Accepted', 'Rejected', 'Delivered'].includes(status)) {
        throw Object.assign(new Error('Invalid restock status transition.'), { status: 409 });
      }
      if (status === 'Delivered' && !order.stockApplied) {
        for (const item of order.items) {
          if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) throw new Error('Invalid restock quantity.');
          const applied = await Medicine.updateOne({ _id: item.medicine, pharmacy: order.pharmacy },
            { $inc: { stockQuantity: item.quantity } }, { session });
          if (!applied.matchedCount) throw new Error('Medicine batch unavailable at this branch.');
        }
        order.stockApplied = true;
        order.receivedAt = new Date();
      }
      order.status = status;
      if (estimatedDeliveryDate) {
        order.estimatedDeliveryDate = estimatedDeliveryDate;
        await require('../models/Preorder').updateMany({ linkedRestockOrder: order._id, status: 'Awaiting Stock' },
          { expectedAvailabilityDate: estimatedDeliveryDate }, { session });
      }
      if (notes) order.notes = notes;
      await order.save({ session });
      return { order, oldStatus };
    });
    const { order, oldStatus } = result;
    if (status === 'Delivered') {
      for (const item of order.items) await reconcilePreordersForMedicine(item.medicine, order.pharmacy);
    }
    if (oldStatus === status) return res.json(order);


    await notifyPharmacyStaff(order.pharmacy, ['Pharmacy Owner', 'Pharmacist'], {
      type: 'LOW_STOCK',
      severity: status === 'Rejected' ? 'urgent' : 'info',
      title: `Restock PO #${String(order._id).slice(-6).toUpperCase()} ${status}`,
      message: status === 'Delivered'
        ? 'Restock shipment delivered. Inventory stock and waiting customer preorders have been updated.'
        : `Supplier updated restock order status from ${oldStatus} to ${status}.`,
      link: '/suppliers'
    });

    await logAudit({
      req,
      action: 'STATUS_CHANGE',
      resourceType: 'RestockOrder',
      resourceId: order._id,
      resourceLabel: `Restock PO #${String(order._id).slice(-6).toUpperCase()} ${oldStatus} → ${status}`,
      pharmacy: order.pharmacy
    });

    res.json(order);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

// @desc    Request restock (Pharmacy Owner) — merges with existing open 'Requested' PO for same supplier to avoid duplicates
exports.requestRestock = async (req, res) => {
  try {
    const { supplier, items, notes } = req.body;
    const pharmacyId = req.user.assignedPharmacy?._id || req.user.assignedPharmacy || req.body.pharmacy;
    if (!pharmacyId) return res.status(400).json({ message: 'Pharmacy branch is required' });
    if (!supplier || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Supplier and items are required' });
    }

    if (!await require('../models/User').exists({ _id: supplier, role: 'Supplier', isApproved: true })) return res.status(400).json({ message: 'Choose an approved supplier.' });
    const medicineIds = [...new Set(items.map(item => String(item.medicine)))];
    if (items.some(item => !Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) < 1) ||
        await Medicine.countDocuments({ _id: { $in: medicineIds }, pharmacy: pharmacyId }) !== medicineIds.length) {
      return res.status(400).json({ message: 'Use positive whole quantities and medicines from this branch.' });
    }
    let order = await RestockOrder.findOne({
      pharmacy: pharmacyId,
      supplier,
      status: 'Requested'
    });

    if (order) {
      for (const newItem of items) {
        const existing = order.items.find(i => String(i.medicine) === String(newItem.medicine));
        if (existing) existing.quantity += Number(newItem.quantity || 0);
        else order.items.push(newItem);
      }
      if (notes) order.notes = order.notes ? `${order.notes}; ${notes}` : notes;
      await order.save();
    } else {
      order = await RestockOrder.create({
        pharmacy: pharmacyId,
        supplier,
        items,
        notes
      });
    }

    await createNotification({
      recipient: supplier,
      pharmacy: pharmacyId,
      type: 'LOW_STOCK',
      title: `New Restock Request #${String(order._id).slice(-6).toUpperCase()}`,
      message: `Pharmacy branch requested restock for ${items.length} medicine line(s).`,
      link: '/supplier/orders'
    });

    await logAudit({
      req,
      action: 'CREATE',
      resourceType: 'RestockOrder',
      resourceId: order._id,
      resourceLabel: `Requested restock PO #${String(order._id).slice(-6).toUpperCase()} (${items.length} item(s))`,
      pharmacy: pharmacyId
    });

    res.status(201).json(order);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
