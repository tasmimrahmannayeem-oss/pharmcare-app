const mongoose = require('mongoose');
const Order = require('../models/Order');
const Medicine = require('../models/Medicine');
const {
  generateSalesForecast,
  generateRestockPredictions,
  detectSeasonalTrends,
  getTopPredictedProducts
} = require('../services/forecastService');

exports.getSalesForecast = async (req, res) => {
  try {
    let pharmacyId = req.query.pharmacyId;
    if (req.user && req.user.assignedPharmacy) {
      pharmacyId = req.user.assignedPharmacy._id || req.user.assignedPharmacy;
    }
    const days = Math.min(30, Math.max(1, parseInt(req.query.days) || 7));
    const medicineId = req.query.medicineId || null;

    const query = Order.completedSales();
    if (pharmacyId) {
      query.pharmacy = pharmacyId;
    }

    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    query.createdAt = { $gte: ninetyDaysAgo };

    const orders = await Order.find(query).populate('medicines.medicine').sort({ createdAt: 1 });

    const forecastData = generateSalesForecast(orders, days, medicineId);
    const seasonalTrends = detectSeasonalTrends(orders);
    const topPredictedProducts = getTopPredictedProducts(orders);

    res.json({
      success: true,
      data: {
        ...forecastData,
        medicineId,
        seasonalTrends,
        topPredictedProducts
      }
    });

  } catch (error) {
    console.error('Error generating sales forecast:', error);
    res.status(500).json({ success: false, message: 'Failed to generate forecast' });
  }
};

exports.getRestockPredictions = async (req, res) => {
  try {
    let pharmacyId = req.query.pharmacyId;
    if (req.user && req.user.assignedPharmacy) {
      pharmacyId = req.user.assignedPharmacy;
    }

    const medicineQuery = {};
    const orderQuery = Order.completedSales();
    if (pharmacyId) {
      medicineQuery.pharmacy = pharmacyId;
      orderQuery.pharmacy = pharmacyId;
    }

    const sixtyDaysAgo = new Date();
    sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
    orderQuery.createdAt = { $gte: sixtyDaysAgo };

    const medicines = await Medicine.find(medicineQuery);
    const orders = await Order.find(orderQuery).sort({ createdAt: 1 });

    const predictions = generateRestockPredictions(medicines, orders);

    res.json({
      success: true,
      data: predictions
    });

  } catch (error) {
    console.error('Error generating restock predictions:', error);
    res.status(500).json({ success: false, message: 'Failed to generate restock predictions' });
  }
};

exports.getSmartInsights = async (req, res) => {
  try {
    let pharmacyId = null;
    // Prefer assignedPharmacy from the authenticated user
    if (req.user && req.user.assignedPharmacy) {
      pharmacyId = req.user.assignedPharmacy;
    } else if (req.query.pharmacyId) {
      // Fall back to query param (Super Admin selecting a branch)
      pharmacyId = mongoose.Types.ObjectId.isValid(req.query.pharmacyId)
        ? new mongoose.Types.ObjectId(req.query.pharmacyId)
        : null;
    }

    const medicineQuery = {};
    const orderQuery = Order.completedSales();
    if (pharmacyId) {
      medicineQuery.pharmacy = pharmacyId;
      orderQuery.pharmacy = pharmacyId;
    }

    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    orderQuery.createdAt = { $gte: ninetyDaysAgo };

    const medicines = await Medicine.find(medicineQuery);
    const orders = await Order.find(orderQuery).populate('medicines.medicine').sort({ createdAt: 1 });

    const forecastData = generateSalesForecast(orders, 7);
    const predictions = generateRestockPredictions(medicines, orders);
    const seasonalTrends = detectSeasonalTrends(orders);
    const topPredictedProducts = getTopPredictedProducts(orders);

    const itemsNeedingRestock = predictions.filter(p => p.urgency !== 'healthy').length;
    const criticalAlertsCount = predictions.filter(p => p.urgency === 'critical').length;
    const overstockCount = predictions.filter(p => p.overstockRisk).length;
    const expiryRiskCount = predictions.filter(p => p.expiryAlert).length;

    // Optional medicine-specific forecast if medicineId provided
    const medicineId = req.query.medicineId || null;
    const medicineForecast = medicineId ? generateSalesForecast(orders, 7, medicineId) : null;

    res.json({
      success: true,
      data: {
        forecast: forecastData,
        medicineForecast,
        restock: predictions,
        seasonalTrends,
        topPredictedProducts,
        summaryStats: {
          totalPredictedRevenueWeekly: forecastData.predictedRevenue.weekly,
          totalPredictedRevenueMonthly: forecastData.predictedRevenue.monthly,
          itemsNeedingRestock,
          criticalAlertsCount,
          overstockCount,
          expiryRiskCount
        }
      }
    });

  } catch (error) {
    console.error('Error generating smart insights:', error);
    res.status(500).json({ success: false, message: 'Failed to generate smart insights' });
  }
};
