const DoctorProfile = require('../models/DoctorProfile');
const User = require('../models/User');
const Pharmacy = require('../models/Pharmacy');
const { notifySuperAdmins, notifyPharmacyStaff, createNotification } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

// @desc    Browse / Search / Filter Doctor Directory
function directoryScope(user, includeUnverified) {
  if (includeUnverified) {
    if (user.role === 'Super Admin') return {};
    if (user.role === 'Doctor') return { user: user._id };
    if (user.role === 'Pharmacy Owner') return { pharmacy: user.assignedPharmacy?._id || user.assignedPharmacy || null };
  }
  return { verificationStatus: 'Verified' };
}

exports.getDoctors = async (req, res) => {
  try {
    const { specialty, pharmacy, day, search, includeUnverified } = req.query;
    const filter = {};

    Object.assign(filter, directoryScope(req.user, includeUnverified === 'true'));
    if (pharmacy && pharmacy !== 'All' && !filter.pharmacy) filter.pharmacy = pharmacy;

    if (specialty && specialty !== 'All') {
      filter.specialty = { $regex: specialty, $options: 'i' };
    }
    if (day && day !== 'All') {
      filter.visitingDays = day;
    }
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { specialty: { $regex: search, $options: 'i' } },
        { qualifications: { $regex: search, $options: 'i' } },
        { registrationNumber: { $regex: search, $options: 'i' } }
      ];
    }

    const doctors = await DoctorProfile.find(filter)
      .sort({ verificationStatus: -1, name: 1 })
      .populate('pharmacy', 'name location address contactPhone')
      .populate('user', 'name email isApproved');

    res.json(doctors);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getMyDoctorProfile = async (req, res) => {
  try {
    const profile = await DoctorProfile.findOne({ user: req.user._id })
      .populate('pharmacy', 'name location address contactPhone');
    if (!profile) {
      return res.status(404).json({ message: 'No doctor chamber profile linked to this account yet.' });
    }
    res.json(profile);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getDoctorById = async (req, res) => {
  try {
    const doc = await DoctorProfile.findOne({ _id: req.params.id, $or: [directoryScope(req.user, true), { verificationStatus: 'Verified' }] })
      .populate('pharmacy', 'name location address contactPhone')
      .populate('user', 'name email');
    if (!doc) return res.status(404).json({ message: 'Doctor profile not found' });
    res.json(doc);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create Doctor Profile (Pharmacy Owner for own branch, or Super Admin, optionally creating Doctor user account)
exports.createDoctor = async (req, res) => {
  try {
    const {
      userId,
      email,
      password,
      name,
      specialty,
      qualifications,
      registrationNumber,
      chamberLocation,
      visitingDays,
      visitingHours,
      slotDurationMinutes,
      consultationFee,
      bio,
      phone,
      pharmacy: bodyPharmacy
    } = req.body;

    const pharmacyId = req.user.role === 'Super Admin'
      ? (bodyPharmacy || req.user.assignedPharmacy)
      : (req.user.assignedPharmacy?._id || req.user.assignedPharmacy);

    if (!pharmacyId) return res.status(400).json({ message: 'Pharmacy chamber branch is required' });
    if (!name || !specialty || !qualifications || !registrationNumber || consultationFee === undefined) {
      return res.status(400).json({ message: 'Name, specialty, qualifications, registrationNumber, and consultationFee are required' });
    }

    const pharmDoc = await Pharmacy.findById(pharmacyId);
    if (!pharmDoc) return res.status(404).json({ message: 'Branch not found.' });

    let linkedUserId = userId || null;
    if (!linkedUserId && email) {
      let existingUser = await User.findOne({ email });
      if (!existingUser) {
        if (!password || password.length < 8) return res.status(400).json({ message: 'Set an initial password of at least 8 characters for a new doctor account.' });
        existingUser = await User.create({
          name,
          email,
          password,
          role: 'Doctor',
          phone,
          assignedPharmacy: pharmacyId,
          isApproved: true
        });
      }
      linkedUserId = existingUser._id;
    }

    if (linkedUserId && !await User.exists({ _id: linkedUserId, role: 'Doctor', assignedPharmacy: pharmacyId })) return res.status(400).json({ message: 'Select a doctor assigned to this branch.' });
    const profile = await DoctorProfile.create({
      user: linkedUserId || undefined,
      pharmacy: pharmacyId,
      name,
      specialty,
      qualifications,
      registrationNumber,
      chamberLocation: chamberLocation || `${pharmDoc?.name || 'Pharmacy'} Chamber`,
      visitingDays: Array.isArray(visitingDays) && visitingDays.length > 0 ? visitingDays : ['Saturday', 'Monday', 'Wednesday'],
      visitingHours: visitingHours || { start: '17:00', end: '21:00' },
      slotDurationMinutes: Number(slotDurationMinutes) || 15,
      consultationFee: Number(consultationFee),
      bio: bio || '',
      phone: phone || '',
      verificationStatus: req.user.role === 'Super Admin' ? 'Verified' : 'Pending',
      verifiedBy: req.user.role === 'Super Admin' ? req.user._id : undefined,
      verifiedAt: req.user.role === 'Super Admin' ? new Date() : undefined
    });

    if (profile.verificationStatus === 'Pending') {
      await notifySuperAdmins({
        type: 'SYSTEM',
        title: `Doctor Verification Needed: ${name}`,
        message: `Reg #${registrationNumber} (${specialty}) listed at ${pharmDoc?.name || 'pharmacy'} requires verification.`,
        link: '/superadmin/doctors'
      });
    }

    await logAudit({
      req,
      action: 'CREATE',
      resourceType: 'DoctorProfile',
      resourceId: profile._id,
      resourceLabel: `Added chamber doctor ${name} (Reg: ${registrationNumber}, ${specialty})`,
      pharmacy: pharmacyId
    });

    res.status(201).json(profile);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Update Doctor Profile (Own Doctor, Pharmacy Owner of branch, or Super Admin)
exports.updateDoctor = async (req, res) => {
  try {
    const profile = await DoctorProfile.findById(req.params.id);
    if (!profile) return res.status(404).json({ message: 'Doctor profile not found' });

    const isSelfDoctor = req.user.role === 'Doctor' && profile.user && String(profile.user) === String(req.user._id);
    const ownerPharm = String(req.user.assignedPharmacy?._id || req.user.assignedPharmacy || '');
    const isBranchOwner = req.user.role === 'Pharmacy Owner' && ownerPharm === String(profile.pharmacy);
    const isAdmin = req.user.role === 'Super Admin';

    if (!isSelfDoctor && !isBranchOwner && !isAdmin) {
      return res.status(403).json({ message: 'Not authorized to update this doctor profile' });
    }

    const allowedFields = [
      'name', 'specialty', 'qualifications', 'chamberLocation', 'visitingDays',
      'visitingHours', 'slotDurationMinutes', 'consultationFee', 'isAvailable', 'bio', 'phone'
    ];
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) profile[field] = req.body[field];
    }

    // Registration number changes require re-verification unless done by Super Admin
    if (req.body.registrationNumber !== undefined && req.body.registrationNumber !== profile.registrationNumber) {
      profile.registrationNumber = req.body.registrationNumber;
      if (!isAdmin) profile.verificationStatus = 'Pending';
    }

    await profile.save();

    await logAudit({
      req,
      action: 'UPDATE',
      resourceType: 'DoctorProfile',
      resourceId: profile._id,
      resourceLabel: `Updated doctor profile ${profile.name}`,
      pharmacy: profile.pharmacy
    });

    res.json(profile);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Verify or Reject Doctor Registration (Super Admin only)
exports.verifyDoctor = async (req, res) => {
  try {
    const { status, verificationNote } = req.body; // 'Verified' | 'Rejected'
    if (!['Verified', 'Rejected'].includes(status)) {
      return res.status(400).json({ message: 'Status must be Verified or Rejected' });
    }

    const profile = await DoctorProfile.findById(req.params.id);
    if (!profile) return res.status(404).json({ message: 'Doctor profile not found' });

    profile.verificationStatus = status;
    profile.verifiedBy = req.user._id;
    profile.verifiedAt = new Date();
    profile.verificationNote = verificationNote || '';
    await profile.save();

    if (profile.user) {
      await User.findByIdAndUpdate(profile.user, { isApproved: status === 'Verified' });
      await createNotification({
        recipient: profile.user,
        pharmacy: profile.pharmacy,
        type: 'SYSTEM',
        title: `Doctor Registration ${status}`,
        message: verificationNote || `Your chamber registration (#${profile.registrationNumber}) was marked ${status}.`,
        link: '/doctor/dashboard'
      });
    }

    await notifyPharmacyStaff(profile.pharmacy, ['Pharmacy Owner'], {
      type: 'SYSTEM',
      title: `Doctor ${profile.name} ${status}`,
      message: `Registration #${profile.registrationNumber} has been ${status.toLowerCase()} by Super Admin.`,
      link: '/chamber-doctors'
    });

    await logAudit({
      req,
      action: status === 'Verified' ? 'VERIFY' : 'REJECT',
      resourceType: 'DoctorProfile',
      resourceId: profile._id,
      resourceLabel: `${status} doctor ${profile.name} (Reg: ${profile.registrationNumber})`,
      pharmacy: profile.pharmacy,
      status: status === 'Verified' ? 'Success' : 'Warning'
    });

    res.json(profile);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.deleteDoctor = async (req, res) => {
  try {
    const profile = await DoctorProfile.findById(req.params.id);
    if (!profile) return res.status(404).json({ message: 'Doctor profile not found' });

    const ownerPharm = String(req.user.assignedPharmacy?._id || req.user.assignedPharmacy || '');
    if (req.user.role !== 'Super Admin' && ownerPharm !== String(profile.pharmacy)) {
      return res.status(403).json({ message: 'Not authorized to remove doctors from another pharmacy' });
    }

    await DoctorProfile.findByIdAndDelete(req.params.id);
    await logAudit({
      req,
      action: 'DELETE',
      resourceType: 'DoctorProfile',
      resourceId: profile._id,
      resourceLabel: `Removed doctor ${profile.name} from chamber`,
      pharmacy: profile.pharmacy
    });
    res.json({ message: 'Doctor removed from chamber directory' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
