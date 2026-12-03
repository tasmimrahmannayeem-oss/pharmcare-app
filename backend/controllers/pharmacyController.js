const Pharmacy = require('../models/Pharmacy');
const User = require('../models/User');
const { logAudit } = require('../services/auditService');
const { getPharmacyEntitlements } = require('../services/subscriptionService');

// @desc    Get all pharmacies
exports.getPharmacies = async (req, res) => {
  try {
    const pharmacies = await Pharmacy.find().populate('owner', 'name email');
    res.json(pharmacies);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get single pharmacy by ID
exports.getPharmacyById = async (req, res) => {
  try {
    const pharmacy = await Pharmacy.findById(req.params.id).populate('owner', 'name email');
    if (!pharmacy) return res.status(404).json({ message: 'Pharmacy not found' });
    res.json(pharmacy);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

async function withOwnerCapacity(owner, branchId, save) {
  return Pharmacy.db.transaction(async session => {
    const assignedOwner = await User.findOneAndUpdate({ _id: owner, role: 'Pharmacy Owner' }, { $inc: { __v: 1 } }, { session });
    if (!assignedOwner) throw new Error('Select a pharmacy owner account.');
    const branches = await Pharmacy.find({ owner }).sort({ createdAt: 1, _id: 1 }).select('_id').session(session);
    if (branches.length && !branches.some(branch => String(branch._id) === String(branchId))) {
      const plan = await getPharmacyEntitlements(branches[0]._id);
      const limit = plan.entitlements?.maxBranches ?? 1;
      if (branches.length >= limit) throw Object.assign(new Error('This pharmacy plan allows ' + limit + ' branches.'), { status: 403 });
    }
    return save(session);
  });
}

// @desc    Create a pharmacy (Super Admin only)
exports.createPharmacy = async (req, res) => {
  try {
    const pharmacy = req.body.owner
      ? await withOwnerCapacity(req.body.owner, null, session => new Pharmacy(req.body).save({ session }))
      : await Pharmacy.create(req.body);
    await logAudit({
      req,
      action: 'CREATE',
      resourceType: 'Pharmacy',
      resourceId: pharmacy._id,
      resourceLabel: `Created pharmacy branch: ${pharmacy.name} (${pharmacy.location})`,
      pharmacy: pharmacy._id
    });
    res.status(201).json(pharmacy);
  } catch (error) {
    res.status(error.status || 400).json({ message: error.message });
  }
};

// @desc    Update pharmacy settings
exports.updatePharmacy = async (req, res) => {
  try {
    if (req.user.role === 'Pharmacy Owner') {
      const ownerPharm = String(req.user.assignedPharmacy?._id || req.user.assignedPharmacy || '');
      if (!ownerPharm || ownerPharm !== String(req.params.id)) {
        return res.status(403).json({ message: 'Not authorized to modify another pharmacy branch' });
      }
    }
    const allowed = ['name', 'location', 'address', 'contactPhone', 'settings'];
    if (req.user.role === 'Super Admin') allowed.push('owner');
    const changes = Object.fromEntries(allowed.filter(key => req.body[key] !== undefined).map(key => [key, req.body[key]]));
    const update = session => Pharmacy.findByIdAndUpdate(req.params.id, changes, { returnDocument: 'after', runValidators: true, session });
    const pharmacy = changes.owner ? await withOwnerCapacity(changes.owner, req.params.id, update) : await update(null);
    if (!pharmacy) return res.status(404).json({ message: 'Pharmacy not found' });

    await logAudit({
      req,
      action: 'UPDATE',
      resourceType: 'Pharmacy',
      resourceId: pharmacy._id,
      resourceLabel: `Updated pharmacy branch: ${pharmacy.name}`,
      pharmacy: pharmacy._id
    });
    res.json(pharmacy);
  } catch (error) {
    res.status(error.status || 400).json({ message: error.message });
  }
};

// @desc    Delete pharmacy
exports.deletePharmacy = async (req, res) => {
  try {
    const pharmacy = await Pharmacy.findByIdAndDelete(req.params.id);
    if (!pharmacy) return res.status(404).json({ message: 'Pharmacy not found' });

    await logAudit({
      req,
      action: 'DELETE',
      resourceType: 'Pharmacy',
      resourceId: pharmacy._id,
      resourceLabel: `Deleted pharmacy branch: ${pharmacy.name}`,
      pharmacy: pharmacy._id
    });
    res.json({ message: 'Pharmacy deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
