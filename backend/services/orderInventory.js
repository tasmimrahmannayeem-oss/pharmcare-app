const Medicine = require('../models/Medicine');

function orderError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

async function quoteMedicines(input, pharmacy) {
  const lines = typeof input === 'string' ? JSON.parse(input) : input;
  if (!pharmacy || !Array.isArray(lines) || !lines.length) {
    throw orderError('Select a pharmacy and at least one medicine.');
  }
  const quantities = new Map();
  for (const line of lines) {
    const id = String(line?.medicine || '');
    const quantity = line?.quantity;
    if (!/^[a-f\d]{24}$/i.test(id) || !Number.isSafeInteger(quantity) || quantity < 1) {
      throw orderError('Each medicine needs a valid ID and a positive whole quantity.');
    }
    const combined = (quantities.get(id.toLowerCase()) || 0) + quantity;
    if (!Number.isSafeInteger(combined)) throw orderError('Quantity exceeds the supported range.');
    quantities.set(id.toLowerCase(), combined);
  }
  const docs = await Medicine.find({ _id: { $in: [...quantities.keys()] }, pharmacy });
  if (docs.length !== quantities.size) throw orderError('All medicines must belong to the selected branch.');
  const medicines = docs.map(doc => {
    const quantity = quantities.get(String(doc._id));
    if (doc.expiryDate <= new Date() || doc.stockQuantity < quantity) {
      throw orderError('Insufficient unexpired stock for ' + doc.name, 409);
    }
    if (!Number.isFinite(doc.sellPrice) || doc.sellPrice < 0) throw orderError('Invalid catalogue price.');
    return { medicine: doc._id, quantity, price: doc.sellPrice, costPrice: doc.purchasePrice };
  });
  const subtotal = medicines.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return { docs, medicines, subtotal };
}

async function adjustOrderStock(order, direction, session) {
  for (const item of order.medicines) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) throw orderError('Invalid order quantity.');
    const filter = { _id: item.medicine, pharmacy: order.pharmacy };
    if (direction < 0) {
      const held = await require('./preorderService').heldQuantity(item.medicine, session);
      filter.stockQuantity = { $gte: item.quantity + held };
      filter.expiryDate = { $gt: new Date() };
    }
    const result = await Medicine.updateOne(filter, { $inc: { stockQuantity: direction * item.quantity } }, { session });
    if (!result.matchedCount) throw orderError('The batch is unavailable. Inventory and order changes were rolled back.', 409);
  }
}

module.exports = { quoteMedicines, adjustOrderStock, orderError };
