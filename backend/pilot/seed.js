const mongoose = require('mongoose');
const User = require('../models/User');
const Pharmacy = require('../models/Pharmacy');
const Medicine = require('../models/Medicine');
const Order = require('../models/Order');

module.exports = async function seedPilot() {
  const db = mongoose.connection;
  if (db.name !== 'spmis_local_pilot' || db.host !== '127.0.0.1') throw new Error('A local pilot database is required.');
  const marker = db.collection('pilotsetup');
  if (await marker.findOne({ _id: 'two-branch-demo' })) return;
  await db.transaction(async session => {
    const [north, south] = await Pharmacy.create([
      { name: 'Pilot North', location: 'Sample district A' },
      { name: 'Pilot South', location: 'Sample district B' }
    ], { session, ordered: true });
    const accounts = {};
    for (const [login, role, branch] of [
      ['customer', 'Customer'], ['pharmacist', 'Pharmacist', north], ['south', 'Pharmacist', south],
      ['rider', 'Delivery Rider', north], ['supplier', 'Supplier', north], ['owner', 'Pharmacy Owner', north],
      ['admin', 'Super Admin']
    ]) {
      accounts[login] = await new User({ name: 'Pilot ' + login, role, email: login + '@pilot.test',
        password: 'Local-Pilot-495', assignedPharmacy: branch?._id, isApproved: true }).save({ session });
    }
    north.owner = accounts.owner._id;
    await north.save({ session });
    const defaults = { purchasePrice: 50, sellPrice: 100, supplier: accounts.supplier._id,
      expiryDate: new Date(Date.now() + 365 * 86400000) };
    const [rx] = await Medicine.create([
      { ...defaults, name: 'Demo Rx item', pharmacy: north._id, batchNumber: 'N-RX', stockQuantity: 8, requiresPrescription: true },
      { ...defaults, name: 'Demo preorder item', pharmacy: north._id, batchNumber: 'N-PO', stockQuantity: 0 },
      { ...defaults, name: 'Demo preorder item', pharmacy: south._id, batchNumber: 'S-PO', stockQuantity: 12 }
    ], { session, ordered: true });
    await new Order({ customer: accounts.customer._id, pharmacy: north._id, status: 'Delivered', allocated: true,
      saleChannel: 'Online', medicines: [{ medicine: rx._id, quantity: 1, price: 100 }], totalAmount: 100,
      prescriptionImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/azsAAAAASUVORK5CYII=',
      paymentMethod: 'Cash', paymentStatus: 'Paid', deliveryMethod: 'Pickup',
      statusTimeline: [{ status: 'Delivered', note: 'Synthetic purchase for the local refill demonstration.' }]
    }).save({ session });
    await marker.insertOne({ _id: 'two-branch-demo', createdAt: new Date() }, { session });
  });
};
