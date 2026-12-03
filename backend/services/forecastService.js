const calculateEMA = (data, period) => {
  if (!data || data.length === 0) return [];
  if (data.length === 1) return [data[0]];

  const k = 2 / (period + 1);
  const ema = [data[0]];

  for (let i = 1; i < data.length; i++) {
    const currentEma = (data[i] - ema[i - 1]) * k + ema[i - 1];
    ema.push(currentEma);
  }
  return ema;
};

const linearRegression = (data) => {
  if (!data || data.length === 0) return { slope: 0, intercept: 0, trend: 'stable' };
  if (data.length === 1) return { slope: 0, intercept: data[0], trend: 'stable' };

  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  const n = data.length;

  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += data[i];
    sumXY += (i * data[i]);
    sumXX += (i * i);
  }

  const denom = n * sumXX - sumX * sumX;
  const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const intercept = (sumY - slope * sumX) / n;

  let trend = 'stable';
  if (slope > 0.05) trend = 'up';
  else if (slope < -0.05) trend = 'down';

  return { slope, intercept, trend };
};

/**
 * Assess whether historical sales data is sufficient for reliable ML forecasting.
 */
function assessDataSufficiency(orders, revenueValues) {
  const orderCount = (orders || []).filter(o => !['Cancelled', 'Rejected'].includes(o.status)).length;
  const daysWithSales = (revenueValues || []).filter(v => v > 0).length;

  if (orderCount === 0 || daysWithSales === 0) {
    return {
      level: 'insufficient',
      hasSufficientData: false,
      orderCount,
      daysWithSales,
      message: 'No completed sales history found in the selected window. Predictions are paused (showing 0) until actual sales are recorded.'
    };
  }
  if (orderCount < 5 || daysWithSales < 3) {
    return {
      level: 'limited',
      hasSufficientData: false,
      orderCount,
      daysWithSales,
      message: `Limited historical data (${orderCount} order(s) across ${daysWithSales} day(s)). Forecast confidence is low and will improve as more sales occur.`
    };
  }
  return {
    level: 'sufficient',
    hasSufficientData: true,
    orderCount,
    daysWithSales,
    message: `Forecast derived from ${orderCount} valid orders across ${daysWithSales} active sales days using 7-day EMA + Ordinary Least Squares Linear Regression.`
  };
}

const generateSalesForecast = (orders, days = 7, medicineId = null) => {
  const validOrders = (orders || []).filter(o => !['Cancelled', 'Rejected'].includes(o.status));

  const dailyRevenue = {};
  const dailyUnits = {};
  const today = new Date();

  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().split('T')[0];
    dailyRevenue[key] = 0;
    dailyUnits[key] = 0;
  }

  validOrders.forEach(order => {
    const d = new Date(order.createdAt).toISOString().split('T')[0];
    if (dailyRevenue[d] === undefined) return;

    if (medicineId) {
      const matchingItems = (order.medicines || []).filter(m => {
        const id = m.medicine?._id ? String(m.medicine._id) : String(m.medicine);
        return id === String(medicineId);
      });
      matchingItems.forEach(item => {
        dailyRevenue[d] += (item.price || 0) * (item.quantity || 0);
        dailyUnits[d] += item.quantity || 0;
      });
    } else {
      dailyRevenue[d] += order.totalAmount || 0;
      (order.medicines || []).forEach(item => {
        dailyUnits[d] += item.quantity || 0;
      });
    }
  });

  const revenueValues = Object.values(dailyRevenue);
  const unitValues = Object.values(dailyUnits);
  const observedOrders = validOrders.filter(order => {
    const day = new Date(order.createdAt).toISOString().slice(0, 10);
    return dailyUnits[day] !== undefined && (!medicineId || order.medicines?.some(item =>
      String(item.medicine?._id || item.medicine) === String(medicineId)));
  });
  const dataSufficiency = assessDataSufficiency(observedOrders, revenueValues);

  if (!validOrders.length || dataSufficiency.level === 'insufficient') {
    const forecast = [];
    for (let i = 0; i < days; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i + 1);
      forecast.push({
        date: d.toISOString().split('T')[0],
        revenue: 0,
        predictedUnits: 0,
        isPrediction: true
      });
    }
    return {
      historicalData: Object.keys(dailyRevenue).map(date => ({
        date,
        revenue: 0,
        units: 0,
        ema: 0,
        isActual: true
      })),
      forecast,
      trendDirection: 'stable',
      growthPercentage: 0,
      predictedRevenue: { weekly: 0, monthly: 0 },
      predictedUnits: { weekly: 0, monthly: 0 },
      historicalDays: 30,
      dataSufficiency,
      methodology: '7-period Exponential Moving Average (EMA) + Linear Regression (least-squares)'
    };
  }

  const emaValues = calculateEMA(revenueValues, 7);
  const unitEmaValues = calculateEMA(unitValues, 7);
  const regression = linearRegression(emaValues);
  const unitRegression = linearRegression(unitEmaValues);

  const historicalData = Object.keys(dailyRevenue).map((date, index) => ({
    date,
    revenue: parseFloat(dailyRevenue[date].toFixed(2)),
    units: dailyUnits[date],
    ema: parseFloat(emaValues[index].toFixed(2)),
    isActual: true
  }));

  const forecast = [];
  const n = revenueValues.length;
  const totalRev = revenueValues.reduce((a, b) => a + b, 0);
  const avgActiveDailyRev = totalRev / Math.max(1, dataSufficiency.daysWithSales);

  let weeklyPrediction = 0;
  let monthlyPrediction = 0;
  let weeklyUnitPrediction = 0;
  let monthlyUnitPrediction = 0;

  for (let i = 0; i < 30; i++) {
    let predictedValue = Math.max(0, regression.intercept + regression.slope * (n + i));
    // Clamp negative/zero regression artifact ONLY when actual historical revenue exists
    if (predictedValue === 0 && totalRev > 0 && dataSufficiency.hasSufficientData) {
      predictedValue = Math.max(0, emaValues[emaValues.length - 1] || avgActiveDailyRev * 0.5);
    }

    const predictedUnitVal = Math.max(0, Math.round(unitRegression.intercept + unitRegression.slope * (n + i)));

    if (i < days) {
      const d = new Date();
      d.setDate(d.getDate() + i + 1);
      forecast.push({
        date: d.toISOString().split('T')[0],
        revenue: Math.round(predictedValue),
        predictedUnits: predictedUnitVal,
        isPrediction: true
      });
    }

    if (i < 7) {
      weeklyPrediction += predictedValue;
      weeklyUnitPrediction += predictedUnitVal;
    }
    monthlyPrediction += predictedValue;
    monthlyUnitPrediction += predictedUnitVal;
  }

  const avgRevenue = totalRev / (n || 1);
  const growthPercentage = avgRevenue > 0 ? (regression.slope * 7 / avgRevenue) * 100 : 0;

  return {
    historicalData,
    forecast,
    trendDirection: regression.trend,
    growthPercentage: parseFloat((Number.isFinite(growthPercentage) ? growthPercentage : 0).toFixed(2)),
    predictedRevenue: {
      weekly: parseFloat(weeklyPrediction.toFixed(2)),
      monthly: parseFloat(monthlyPrediction.toFixed(2))
    },
    predictedUnits: {
      weekly: Math.round(weeklyUnitPrediction),
      monthly: Math.round(monthlyUnitPrediction)
    },
    historicalDays: 30,
    dataSufficiency,
    methodology: '7-period Exponential Moving Average (EMA) smoothing followed by Ordinary Least Squares (OLS) Linear Regression on 30-day window.'
  };
};

const generateRestockPredictions = (medicines, orders) => {
  if (!medicines || medicines.length === 0) return [];

  const windowStart = Date.now() - 60 * 86400000;
  const validOrders = (orders || []).filter(o => !['Pending', 'Cancelled', 'Rejected'].includes(o.status) && o.returnRequest?.status !== 'Approved' && new Date(o.createdAt).getTime() >= windowStart);
  const medicineConsumption = {};
  const medicineOrderCount = {};
  let earliestOrderDate = new Date();

  validOrders.forEach(order => {
    const orderDate = new Date(order.createdAt);
    if (orderDate < earliestOrderDate) earliestOrderDate = orderDate;

    (order.medicines || []).forEach(m => {
      const id = m.medicine ? (typeof m.medicine === 'object' ? String(m.medicine._id) : String(m.medicine)) : null;
      if (id) {
        medicineConsumption[id] = (medicineConsumption[id] || 0) + (m.quantity || 0);
        medicineOrderCount[id] = (medicineOrderCount[id] || 0) + 1;
      }
    });
  });

  const now = new Date();
  let daysPassed = validOrders.length > 0
    ? Math.max(1, Math.ceil((now - earliestOrderDate) / (1000 * 60 * 60 * 24)))
    : 30;
  if (daysPassed > 60) daysPassed = 60;

  return medicines.map(med => {
    const medId = String(med._id);
    const consumption = medicineConsumption[medId] || 0;
    const orderHits = medicineOrderCount[medId] || 0;
    const dailyConsumption = consumption / daysPassed;
    const currentStock = med.stockQuantity || 0;
    const hasEnoughHistory = orderHits >= 2 && consumption > 0;

    let daysUntilStockout = 999;
    if (dailyConsumption > 0) {
      daysUntilStockout = Math.floor(currentStock / dailyConsumption);
    } else if (currentStock === 0) {
      daysUntilStockout = 0;
    }

    // Reorder point (14-day cycle) + safety stock (1.5x daily * 3-day lead time)
    const leadTimeDays = 3;
    const safetyStock = dailyConsumption * 1.5 * leadTimeDays;
    const reorderPoint = Math.ceil(dailyConsumption * leadTimeDays + safetyStock);
    let recommendedReorder = Math.max(0, Math.ceil((dailyConsumption * 14) + safetyStock - currentStock));

    let stockoutRisk = 'low';
    if (currentStock === 0 || daysUntilStockout < 7) stockoutRisk = 'high';
    else if (daysUntilStockout <= 14) stockoutRisk = 'medium';

    // Overstock detection (> 60 days of supply or >= 80 units with 0 sales over window)
    let overstockRisk = false;
    let overstockNote = null;
    if (dailyConsumption > 0 && currentStock > dailyConsumption * 60) {
      overstockRisk = true;
      overstockNote = `Estimated ${daysUntilStockout} days of stock on hand (>60d target). Pause reordering.`;
    } else if (dailyConsumption === 0 && currentStock >= 80 && validOrders.length >= 3) {
      overstockRisk = true;
      overstockNote = `${currentStock} units with zero recorded sales in the last ${daysPassed} days.`;
    }

    // Expiry-aware analysis
    let expiryAlert = false;
    let daysToExpiry = null;
    let expiryRiskUnits = 0;
    let expiryRecommendation = null;

    if (med.expiryDate) {
      const expiry = new Date(med.expiryDate);
      daysToExpiry = Math.ceil((expiry - now) / (1000 * 60 * 60 * 24));
      if (daysToExpiry <= 0) {
        expiryAlert = true;
        expiryRiskUnits = currentStock;
        expiryRecommendation = 'Batch expired — quarantine & do not dispense; replace with fresh batch.';
      } else if (daysToExpiry < 45) {
        expiryAlert = true;
        const sellableBeforeExpiry = Math.floor(dailyConsumption * daysToExpiry);
        expiryRiskUnits = Math.max(0, currentStock - sellableBeforeExpiry);
        if (expiryRiskUnits > 0 && dailyConsumption > 0) {
          expiryRecommendation = `~${expiryRiskUnits} unit(s) may expire in ${daysToExpiry}d at current velocity. Prioritize FEFO clearance before adding bulk stock.`;
          // Cap reorder so we don't compound overstock before clearing expiring units
          recommendedReorder = Math.min(recommendedReorder, Math.max(0, Math.ceil(dailyConsumption * 14)));
        } else {
          expiryRecommendation = `Expires in ${daysToExpiry} day(s). Monitor FEFO dispensing.`;
        }
      }
    }

    let urgency = 'healthy';
    if (stockoutRisk === 'high') urgency = 'critical';
    else if (stockoutRisk === 'medium' || expiryAlert) urgency = 'warning';

    return {
      medicineId: med._id,
      name: med.name,
      genericName: med.genericName || '',
      pharmacyId: med.pharmacy?._id || med.pharmacy,
      supplierId: med.supplier?._id || med.supplier || null,
      currentStock,
      totalSoldInWindow: consumption,
      orderCountInWindow: orderHits,
      daysAnalyzed: daysPassed,
      hasEnoughHistory,
      dailyConsumption: parseFloat(dailyConsumption.toFixed(2)),
      predicted7DayDemand: Math.ceil(dailyConsumption * 7),
      predicted30DayDemand: Math.ceil(dailyConsumption * 30),
      safetyStock: Math.ceil(safetyStock),
      reorderPoint,
      daysUntilStockout,
      recommendedReorder: hasEnoughHistory ? recommendedReorder : 0,
      stockoutRisk,
      overstockRisk,
      overstockNote,
      urgency,
      expiryAlert,
      daysToExpiry,
      expiryRiskUnits,
      expiryRecommendation,
      expiryDate: med.expiryDate
    };
  }).sort((a, b) => {
    const rank = { critical: 1, warning: 2, healthy: 3 };
    return rank[a.urgency] - rank[b.urgency] || a.daysUntilStockout - b.daysUntilStockout;
  });
};

const detectSeasonalTrends = (orders) => {
  const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayCounts = { Sunday: 0, Monday: 0, Tuesday: 0, Wednesday: 0, Thursday: 0, Friday: 0, Saturday: 0 };
  const dayRevenue = { Sunday: 0, Monday: 0, Tuesday: 0, Wednesday: 0, Thursday: 0, Friday: 0, Saturday: 0 };

  (orders || [])
    .filter(o => !['Cancelled', 'Rejected'].includes(o.status))
    .forEach(order => {
      const d = new Date(order.createdAt);
      const day = daysOfWeek[d.getDay()];
      if (day) {
        dayCounts[day] = (dayCounts[day] || 0) + 1;
        dayRevenue[day] = (dayRevenue[day] || 0) + (order.totalAmount || 0);
      }
    });

  return { dayCounts, dayRevenue };
};

const getTopPredictedProducts = (orders, limit = 5) => {
  const validOrders = (orders || []).filter(o => !['Cancelled', 'Rejected'].includes(o.status));
  if (validOrders.length === 0) return [];

  const productStats = {};

  validOrders.forEach(order => {
    (order.medicines || []).forEach(m => {
      let id = null;
      let name = null;
      if (m.medicine && typeof m.medicine === 'object' && m.medicine._id) {
        id = m.medicine._id.toString();
        name = m.medicine.name;
      } else if (m.medicine) {
        id = m.medicine.toString();
        name = m.name || `Medicine (${id.slice(-6)})`;
      }

      if (id) {
        if (!productStats[id]) {
          productStats[id] = { id, name: name || 'Medicine Item', quantity: 0, revenue: 0 };
        }
        productStats[id].quantity += m.quantity;
        productStats[id].revenue += ((m.price || 0) * m.quantity);
      }
    });
  });

  return Object.values(productStats)
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, limit);
};

module.exports = {
  calculateEMA,
  linearRegression,
  generateSalesForecast,
  generateRestockPredictions,
  detectSeasonalTrends,
  getTopPredictedProducts
};
