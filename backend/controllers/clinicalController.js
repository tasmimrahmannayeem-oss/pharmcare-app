const Medicine = require('../models/Medicine');
const DrugInteraction = require('../models/DrugInteraction');
const HealthProfile = require('../models/HealthProfile');
const { canReviewCustomer, evaluateClinicalSafety, ensureSeededInteractions } = require('../services/clinicalService');
const { withCustomerQuota } = require('../services/subscriptionService');
const { logAudit } = require('../services/auditService');

exports.checkInteractions = async (req, res) => {
  try {
    const { medicineIds = [], medicines = [], customerId = null, adHocAllergies = [], includeExternalApi = false } = req.body;

    let medDocs = [];
    if (Array.isArray(medicineIds) && medicineIds.length > 0) {
      medDocs = await Medicine.find({ _id: { $in: medicineIds } }).lean();
    }
    if (Array.isArray(medicines) && medicines.length > 0) {
      // Merge inline objects if passed without IDs
      const extraIds = medicines.map(m => m._id || m.medicine).filter(Boolean);
      if (extraIds.length > 0 && medDocs.length === 0) {
        medDocs = await Medicine.find({ _id: { $in: extraIds } }).lean();
      }
      if (medDocs.length === 0) {
        medDocs = medicines;
      }
    }

    // Customers can only check against their own ID; staff can pass customerId
    const targetCustomerId = req.user.role === 'Customer' ? req.user._id : (customerId || null);

    if (targetCustomerId && String(targetCustomerId) !== String(req.user._id) && !await canReviewCustomer(req.user, targetCustomerId)) return res.sendStatus(403);
    const result = await evaluateClinicalSafety({
      medicines: medDocs,
      customerId: targetCustomerId,
      adHocAllergies,
      includeExternalApi: Boolean(includeExternalApi)
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getInteractionsLibrary = async (req, res) => {
  try {
    await ensureSeededInteractions();
    const { search = '' } = req.query;
    const filter = search
      ? {
          $or: [
            { drugA: { $regex: search, $options: 'i' } },
            { drugB: { $regex: search, $options: 'i' } },
            { clinicalEffect: { $regex: search, $options: 'i' } }
          ]
        }
      : {};
    const rules = await DrugInteraction.find(filter).sort({ severity: 1, drugA: 1 });
    res.json({
      rules,
      dataSource: 'SPMIS Structured Clinical Interaction Dataset (BNF / FDA Label references)',
      limitations: 'Curated common drug interactions only; not an exhaustive pharmacological database.'
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.addInteractionRule = async (req, res) => {
  try {
    const { drugA, drugB, severity, mechanism, clinicalEffect, recommendation, source, sourceReference } = req.body;
    if (!drugA || !drugB || !severity || !mechanism || !clinicalEffect || !recommendation || !source) {
      return res.status(400).json({ message: 'All clinical fields including verifiable source citation are required' });
    }
    const [a, b] = [drugA.trim().toLowerCase(), drugB.trim().toLowerCase()].sort();
    const rule = await DrugInteraction.findOneAndUpdate(
      { drugA: a, drugB: b },
      { drugA: a, drugB: b, severity, mechanism, clinicalEffect, recommendation, source, sourceReference, lastReviewed: new Date() },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );

    await logAudit({
      req,
      action: 'CREATE',
      resourceType: 'DrugInteraction',
      resourceId: rule._id,
      resourceLabel: `Clinical rule added: ${a} + ${b} (${severity})`
    });

    res.status(201).json(rule);
  } catch (error) {
    res.status(error.status || 400).json({ message: error.message });
  }
};

exports.getHealthProfiles = async (req, res) => {
  try {
    let targetOwner = req.user._id;
    if (['Pharmacist', 'Pharmacy Owner', 'Super Admin'].includes(req.user.role) && req.query.customerId) {
      targetOwner = req.query.customerId;
    }

    if (String(targetOwner) !== String(req.user._id) && !await canReviewCustomer(req.user, targetOwner)) return res.sendStatus(403);
    let profiles = await HealthProfile.find({ owner: targetOwner }).sort({ isPrimary: -1, createdAt: 1 });

    // For staff querying a customer, strictly respect clinical consent
    if (req.user.role !== 'Customer' && String(targetOwner) !== String(req.user._id)) {
      profiles = profiles.filter(p => p.consentClinicalCheck);
    }

    // Auto-create primary profile for customer if none exists
    if (profiles.length === 0 && req.user.role === 'Customer') {
      const primary = await HealthProfile.findOneAndUpdate({ owner: req.user._id, isPrimary: true }, { $setOnInsert: {
        _id: req.user._id,
        owner: req.user._id,
        memberName: req.user.name || 'Self',
        relationship: 'Self',
        isPrimary: true,
        consentClinicalCheck: false,
        consentRefillReminders: false,
        consentUpdatedAt: new Date()
      } }, { upsert: true, returnDocument: 'after' });
      profiles = [primary];
    }

    res.json(profiles);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.createHealthProfile = async (req, res) => {
  try {
    const ownerId = req.user._id;
    const { memberName, relationship, dateOfBirth, bloodGroup, allergies, chronicConditions, regularMedicines, consentClinicalCheck, consentRefillReminders } = req.body;
    const profile = await withCustomerQuota(ownerId, 'maxFamilyProfiles', HealthProfile, { owner: ownerId }, (session, existingCount) => new HealthProfile({
      ...(existingCount === 0 ? { _id: ownerId } : {}),
      owner: ownerId,
      memberName: memberName || req.user.name,
      relationship: existingCount === 0 ? 'Self' : (relationship || 'Other'),
      isPrimary: existingCount === 0,
      dateOfBirth,
      bloodGroup,
      allergies: Array.isArray(allergies) ? allergies : [],
      chronicConditions: Array.isArray(chronicConditions) ? chronicConditions : [],
      regularMedicines: Array.isArray(regularMedicines) ? regularMedicines : [],
      consentClinicalCheck: consentClinicalCheck === true,
      consentRefillReminders: consentRefillReminders === true,
      consentUpdatedAt: new Date()
    }).save({ session }));

    res.status(201).json(profile);
  } catch (error) {
    res.status(error.status || 400).json({ message: error.message });
  }
};

exports.updateHealthProfile = async (req, res) => {
  try {
    const profile = await HealthProfile.findById(req.params.id);
    if (!profile) return res.status(404).json({ message: 'Health profile not found' });

    const isOwner = String(profile.owner) === String(req.user._id);
    const isPharmacist = ['Pharmacist', 'Pharmacy Owner', 'Super Admin'].includes(req.user.role);
    if (!isOwner && !(isPharmacist && profile.consentClinicalCheck && await canReviewCustomer(req.user, profile.owner))) {
      return res.status(403).json({ message: 'Not authorized to update this health profile' });
    }

    const { memberName, relationship, dateOfBirth, bloodGroup, allergies, chronicConditions, regularMedicines, consentClinicalCheck, consentRefillReminders } = req.body;
    if (isOwner) {
      if (memberName !== undefined) profile.memberName = memberName;
      if (relationship !== undefined && !profile.isPrimary) profile.relationship = relationship;
      if (dateOfBirth !== undefined) profile.dateOfBirth = dateOfBirth;
      if (bloodGroup !== undefined) profile.bloodGroup = bloodGroup;
      if (Array.isArray(allergies)) profile.allergies = allergies;
      if (Array.isArray(chronicConditions)) profile.chronicConditions = chronicConditions;
      if (Array.isArray(regularMedicines)) profile.regularMedicines = regularMedicines;
      if (consentClinicalCheck !== undefined) {
        profile.consentClinicalCheck = consentClinicalCheck === true;
        profile.consentUpdatedAt = new Date();
      }
      if (consentRefillReminders !== undefined) {
        profile.consentRefillReminders = consentRefillReminders === true;
        profile.consentUpdatedAt = new Date();
      }
    } else if (isPharmacist && Array.isArray(allergies)) {
      profile.allergies = allergies.map(a => ({ ...a, verifiedByPharmacist: true }));
    }

    await profile.save();
    res.json(profile);
  } catch (error) {
    res.status(error.status || 400).json({ message: error.message });
  }
};

exports.deleteHealthProfile = async (req, res) => {
  try {
    const profile = await HealthProfile.findById(req.params.id);
    if (!profile) return res.status(404).json({ message: 'Health profile not found' });
    if (String(profile.owner) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    if (profile.isPrimary) {
      return res.status(400).json({ message: 'Cannot delete primary health profile' });
    }
    await HealthProfile.findByIdAndDelete(req.params.id);
    res.json({ message: 'Family health profile deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
