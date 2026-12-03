const Order = require('../models/Order');

// Points measure lifetime eligible spend. Qualifying members can reuse the coupon.
async function getRewards(customer) {
  const [history] = await Order.aggregate([
    { $match: { customer, status: 'Delivered', paymentStatus: 'Paid', 'returnRequest.status': { $ne: 'Approved' } } },
    { $group: { _id: null, spend: { $sum: '$totalAmount' } } }
  ]);
  const points = Math.floor((history?.spend || 0) / 100);
  return { points, requiredPoints: 10, coupon: points >= 10 ? 'MEMBER5' : null, percent: 5 };
}

async function couponDiscount(code, customer, subtotal) {
  if (!code) return 0;
  const rewards = await getRewards(customer);
  if (!rewards.coupon || String(code).trim().toUpperCase() !== rewards.coupon) {
    throw new Error('This account does not qualify for that coupon.');
  }
  return Number((subtotal * rewards.percent / 100).toFixed(2));
}

module.exports = { getRewards, couponDiscount };
