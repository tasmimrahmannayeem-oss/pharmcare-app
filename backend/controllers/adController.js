const AdCampaign = require('../models/AdCampaign');
const Medicine = require('../models/Medicine');
const PharmacySubscription = require('../models/PharmacySubscription');
const { notifyPharmacyStaff, notifySuperAdmins } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

// @desc    Get active, approved sponsored listings & banners for customer display (excludes Rx-only meds!)
async function advertisingBranches(now) {
  const plans = await require('../models/SubscriptionPlan').distinct('_id', { 'pharmacyEntitlements.advertisingEnabled': true });
  return PharmacySubscription.distinct('pharmacy', { plan: { $in: plans }, status: 'Active',
    $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }] });
}

exports.getActiveSponsoredAds = async (req, res) => {
  try {
    const now = new Date();
    const filter = {
      status: 'Approved',
      startDate: { $lte: now },
      endDate: { $gte: now },
      $expr: { $lt: ['$spent', '$budget'] }
    };
    const allowed = await advertisingBranches(now);
    filter.pharmacy = { $in: req.query.pharmacyId ? allowed.filter(id => String(id) === req.query.pharmacyId) : allowed };

    const campaigns = await AdCampaign.find(filter)
      .populate('pharmacy', 'name location')
      .populate('medicine', 'name genericName sellPrice stockQuantity requiresPrescription manufacturer pharmacy');

    // Double safeguard: NEVER return prescription-only medicines in sponsored results
    const safeCampaigns = campaigns.filter(c => c.medicine ? !c.medicine.requiresPrescription : c.type === 'banner');

    res.json(safeCampaigns.map(({ _id, title, type, pharmacy, medicine, bannerHeadline, bannerDescription, ctaLabel }) =>
      ({ _id, title, type, pharmacy, medicine, bannerHeadline, bannerDescription, ctaLabel })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Track impression or click on an approved campaign
exports.trackAdEvent = async (req, res) => {
  try {
    const { eventType } = req.body; // 'impression' | 'click'
    if (!['impression', 'click'].includes(eventType)) return res.status(400).json({ message: 'Unknown ad event.' });
    const now = new Date();
    const priceField = eventType === 'click' ? '$costPerClick' : '$costPerImpression';
    const metric = eventType === 'click' ? 'metrics.clicks' : 'metrics.impressions';
    const eligible = await AdCampaign.findOne({ _id: req.params.id, pharmacy: { $in: await advertisingBranches(now) } }).select('medicine');
    if (!eligible || (eligible.medicine && !await Medicine.exists({ _id: eligible.medicine, requiresPrescription: { $ne: true } }))) return res.json({ tracked: false });
    const campaign = await AdCampaign.findOneAndUpdate({
      _id: req.params.id, status: 'Approved', startDate: { $lte: now }, endDate: { $gte: now },
      $expr: { $lte: [{ $add: ['$spent', priceField] }, '$budget'] }
    }, [{ $set: {
      spent: { $round: [{ $add: ['$spent', priceField] }, 2] },
      [metric]: { $add: [{ $ifNull: ['$' + metric, 0] }, 1] }
    } }, { $set: { status: { $cond: [{ $gte: ['$spent', '$budget'] }, 'Budget Exhausted', '$status'] } } }],
    { new: true, updatePipeline: true });
    if (!campaign) return res.json({ tracked: false });
    res.json({ tracked: true, metrics: campaign.metrics, spent: campaign.spent, status: campaign.status });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    List campaigns (Pharmacy Owner sees own; Super Admin sees all)
exports.getCampaigns = async (req, res) => {
  try {
    const filter = {};
    if (req.user.role !== 'Super Admin') {
      const pharmId = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
      if (!pharmId) return res.json([]);
      filter.pharmacy = pharmId;
    } else if (req.query.status && req.query.status !== 'All') {
      filter.status = req.query.status;
    }

    const campaigns = await AdCampaign.find(filter)
      .sort({ createdAt: -1 })
      .populate('pharmacy', 'name location')
      .populate('medicine', 'name genericName sellPrice requiresPrescription')
      .populate('reviewedBy', 'name');

    res.json(campaigns);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create new campaign (requires Super Admin approval before live)
exports.createCampaign = async (req, res) => {
  try {
    const pharmId = req.user.role === 'Super Admin'
      ? (req.body.pharmacy || req.user.assignedPharmacy)
      : (req.user.assignedPharmacy?._id || req.user.assignedPharmacy);

    if (!pharmId) return res.status(400).json({ message: 'Pharmacy branch is required' });

    const { title, type = 'sponsored_listing', medicine, bannerHeadline, bannerDescription, ctaLabel, budget, startDate, endDate } = req.body;
    if (!title || !budget || !startDate || !endDate) {
      return res.status(400).json({ message: 'Title, budget, startDate, and endDate are required' });
    }

    // Clinical & Regulatory Safeguard: Prescription-only medicines CANNOT be promoted
    if (type === 'sponsored_listing' && !medicine) return res.status(400).json({ message: 'Select a non-prescription medicine.' });
    if (medicine) {
      const medDoc = await Medicine.findById(medicine);
      if (!medDoc || String(medDoc.pharmacy) !== String(pharmId)) return res.status(404).json({ message: 'Target medicine not found' });
      if (medDoc.requiresPrescription) {
        return res.status(400).json({
          message: 'Regulatory Safeguard: Prescription-only (Rx) medicines cannot be promoted through advertising campaigns.'
        });
      }
    }

    if (new Date(endDate) <= new Date(startDate)) {
      return res.status(400).json({ message: 'End date must be after start date' });
    }

    const campaign = await AdCampaign.create({
      pharmacy: pharmId,
      title,
      type,
      medicine: medicine || undefined,
      bannerHeadline,
      bannerDescription,
      ctaLabel: ctaLabel || 'View Product',
      budget: Number(budget),
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      status: 'Pending Approval',
      createdBy: req.user._id
    });

    await notifySuperAdmins({
      type: 'AD_APPROVAL',
      title: `Ad Campaign Pending Approval: ${title}`,
      message: `A new ${type.replace('_', ' ')} campaign with budget ৳${budget} requires review.`,
      link: '/superadmin/advertising',
      metadata: { campaignId: String(campaign._id) }
    });

    await logAudit({
      req,
      action: 'CREATE',
      resourceType: 'AdCampaign',
      resourceId: campaign._id,
      resourceLabel: `Created ad campaign "${title}" (Budget ৳${budget}, Pending Approval)`,
      pharmacy: pharmId
    });

    res.status(201).json(campaign);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Edit or Pause own campaign
exports.updateCampaign = async (req, res) => {
  try {
    const campaign = await AdCampaign.findById(req.params.id);
    if (!campaign) return res.status(404).json({ message: 'Campaign not found' });

    const userPharm = String(req.user.assignedPharmacy?._id || req.user.assignedPharmacy || '');
    if (req.user.role !== 'Super Admin' && String(campaign.pharmacy) !== userPharm) {
      return res.status(403).json({ message: 'Not authorized to modify this campaign' });
    }

    const { title, bannerHeadline, bannerDescription, ctaLabel, budget, startDate, endDate, status, medicine } = req.body;
    if (medicine) {
      const medDoc = await Medicine.findById(medicine);
      if (!medDoc || String(medDoc.pharmacy) !== String(campaign.pharmacy) || medDoc.requiresPrescription) {
        return res.status(400).json({ message: 'Prescription-only medicines cannot be promoted.' });
      }
      campaign.medicine = medicine;
    }
    if (title !== undefined) campaign.title = title;
    if (bannerHeadline !== undefined) campaign.bannerHeadline = bannerHeadline;
    if (bannerDescription !== undefined) campaign.bannerDescription = bannerDescription;
    if (ctaLabel !== undefined) campaign.ctaLabel = ctaLabel;
    if (budget !== undefined) campaign.budget = Number(budget);
    if (startDate !== undefined) campaign.startDate = new Date(startDate);
    if (endDate !== undefined) campaign.endDate = new Date(endDate);

    if (!(campaign.endDate > campaign.startDate) || campaign.budget < campaign.spent) {
      return res.status(400).json({ message: 'Check the campaign dates and remaining budget.' });
    }
    // Owners can pause or re-submit for approval; cannot self-approve
    if (status === 'Paused' && campaign.status === 'Approved') {
      campaign.status = 'Paused';
    } else if (status === 'Pending Approval') {
      campaign.status = 'Pending Approval';
    } else if (campaign.isModified()) {
      // Substantive edits require re-approval if previously approved/rejected
      if (req.user.role !== 'Super Admin' && ['Approved', 'Rejected'].includes(campaign.status)) {
        campaign.status = 'Pending Approval';
      }
    }

    await campaign.save();
    await logAudit({
      req,
      action: 'UPDATE',
      resourceType: 'AdCampaign',
      resourceId: campaign._id,
      resourceLabel: `Updated ad campaign "${campaign.title}" (${campaign.status})`,
      pharmacy: campaign.pharmacy
    });

    res.json(campaign);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Super Admin approve or reject campaign
exports.reviewCampaign = async (req, res) => {
  try {
    const { action, reviewNote } = req.body; // 'Approve' | 'Reject'
    if (!['Approve', 'Reject'].includes(action)) return res.status(400).json({ message: 'Unknown review action.' });
    const campaign = await AdCampaign.db.transaction(async session => {
      const campaign = await AdCampaign.findOne({ _id: req.params.id, status: 'Pending Approval' }).session(session);
      if (!campaign) throw new Error('Only pending campaigns can be reviewed.');
      if (action === 'Approve') {
        if (campaign.medicine && !await Medicine.exists({ _id: campaign.medicine, pharmacy: campaign.pharmacy, requiresPrescription: { $ne: true } }).session(session)) {
          throw new Error('Choose an eligible non-prescription medicine in this branch.');
        }
        const sub = await PharmacySubscription.findOne({ pharmacy: campaign.pharmacy }).session(session);
        const plan = sub && await require('../models/SubscriptionPlan').findById(sub.plan).session(session);
        if (!plan?.pharmacyEntitlements?.advertisingEnabled || sub.status !== 'Active' || (sub.expiryDate && sub.expiryDate <= new Date())) throw new Error('An active advertising plan is required.');
        const credit = Math.max(0, campaign.budget - (campaign.creditsApplied || 0));
        if (sub && credit) {
          const used = Math.min(sub.adCreditsRemaining, credit);
          sub.adCreditsRemaining -= used;
          campaign.creditsApplied = (campaign.creditsApplied || 0) + used;
          await sub.save({ session });
        }
      }
      campaign.status = action === 'Approve' ? 'Approved' : 'Rejected';
      campaign.reviewedBy = req.user._id;
      campaign.reviewedAt = new Date();
      campaign.reviewNote = reviewNote || '';
      return campaign.save({ session });
    });

    await notifyPharmacyStaff(campaign.pharmacy, ['Pharmacy Owner'], {
      type: 'AD_APPROVAL',
      severity: action === 'Approve' ? 'info' : 'warning',
      title: `Ad Campaign ${action === 'Approve' ? 'Approved' : 'Rejected'}: ${campaign.title}`,
      message: reviewNote || (action === 'Approve' ? 'Your sponsored campaign is now active.' : 'Your campaign was rejected during compliance review.'),
      link: '/advertising'
    });

    await logAudit({
      req,
      action: 'AD_APPROVAL',
      resourceType: 'AdCampaign',
      resourceId: campaign._id,
      resourceLabel: `Super Admin ${action}d ad campaign "${campaign.title}"`,
      details: { action, reviewNote },
      pharmacy: campaign.pharmacy,
      status: action === 'Approve' ? 'Success' : 'Warning'
    });

    res.json(campaign);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
