const User = require('../models/User');
const { logAudit } = require('../services/auditService');

// Get all users (Super Admin sees all; Pharmacy Owner sees only their pharmacy's staff)
exports.getUsers = async (req, res) => {
  try {
    let filter = {};
    if (req.user.role === 'Pharmacy Owner') {
      const pharmId = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
      filter.assignedPharmacy = pharmId;
    }
    const users = await User.find(filter).select('-password').populate('assignedPharmacy', 'name location address');
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Approve/Reject User Registration
exports.approveUser = async (req, res) => {
  try {
    const { status } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (req.user.role === 'Pharmacy Owner') {
      const ownerPharm = String(req.user.assignedPharmacy?._id || req.user.assignedPharmacy || '');
      if (String(user.assignedPharmacy || '') !== ownerPharm) {
        return res.status(403).json({ message: 'Not authorized to approve users outside your branch' });
      }
    }

    user.isApproved = Boolean(status);
    await user.save();

    await logAudit({
      req,
      action: status ? 'APPROVE' : 'REJECT',
      resourceType: 'User',
      resourceId: user._id,
      resourceLabel: `${status ? 'Approved' : 'Rejected'} user ${user.name} (${user.role})`,
      pharmacy: user.assignedPharmacy
    });

    res.json({ message: `User ${user.name} has been ${status ? 'Approved' : 'Rejected/Pending'}` });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get pending registrations
exports.getPendingUsers = async (req, res) => {
  try {
    let filter = { isApproved: false };
    if (req.user.role === 'Pharmacy Owner') {
      filter.assignedPharmacy = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
    }
    const users = await User.find(filter).select('-password');
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get a single user by ID (self, Super Admin, or Pharmacy Owner for branch staff)
exports.getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password').populate('assignedPharmacy', 'name location address');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const isSelf = String(req.user._id) === String(user._id);
    const isAdmin = req.user.role === 'Super Admin';
    const isBranchOwner =
      req.user.role === 'Pharmacy Owner' &&
      String(user.assignedPharmacy?._id || user.assignedPharmacy || '') ===
        String(req.user.assignedPharmacy?._id || req.user.assignedPharmacy || '');

    if (!isSelf && !isAdmin && !isBranchOwner) {
      return res.status(403).json({ message: 'Not authorized to view this user profile' });
    }

    res.json(user);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Update user (self profile fields only, or Super Admin / Pharmacy Owner for branch staff)
exports.updateUser = async (req, res) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found' });

    const isSelf = String(req.user._id) === String(target._id);
    const isAdmin = req.user.role === 'Super Admin';
    const ownerPharm = String(req.user.assignedPharmacy?._id || req.user.assignedPharmacy || '');
    const isBranchOwner =
      req.user.role === 'Pharmacy Owner' &&
      String(target.assignedPharmacy || '') === ownerPharm;

    if (!isSelf && !isAdmin && !isBranchOwner) {
      return res.status(403).json({ message: 'Not authorized to update this user' });
    }

    // Prevent privilege escalation by non-Super Admin users
    const updateData = {};
    const { name, email, phone, address, role, assignedPharmacy, isApproved, password } = req.body;
    if (name !== undefined) updateData.name = name;
    if (email !== undefined) updateData.email = email;
    if (phone !== undefined) updateData.phone = phone;
    if (address !== undefined) updateData.address = address;

    if (isAdmin) {
      if (role !== undefined) updateData.role = role;
      if (assignedPharmacy !== undefined) updateData.assignedPharmacy = assignedPharmacy || null;
      if (isApproved !== undefined) updateData.isApproved = isApproved;
    } else if (isBranchOwner) {
      if (role !== undefined && ['Pharmacist', 'Store Assistant', 'Doctor'].includes(role)) {
        updateData.role = role;
      }
      if (isApproved !== undefined) updateData.isApproved = isApproved;
    }

    Object.assign(target, updateData);
    if (password && isSelf && password.length >= 6) {
      target.password = password;
    }
    await target.save();

    const clean = await User.findById(target._id).select('-password').populate('assignedPharmacy', 'name location address');

    await logAudit({
      req,
      action: 'UPDATE',
      resourceType: 'User',
      resourceId: target._id,
      resourceLabel: `Updated user ${target.name} (${target.role})`,
      pharmacy: target.assignedPharmacy
    });

    res.json(clean);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Reset user password (Super Admin only)
exports.resetUserPassword = async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.password = newPassword;
    await user.save();

    await logAudit({
      req,
      action: 'PASSWORD_RESET',
      resourceType: 'User',
      resourceId: user._id,
      resourceLabel: `Admin reset password for ${user.email}`,
      pharmacy: user.assignedPharmacy
    });

    res.json({ message: 'Password reset successful.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found' });

    const isAdmin = req.user.role === 'Super Admin';
    const ownerPharm = String(req.user.assignedPharmacy?._id || req.user.assignedPharmacy || '');
    const isBranchOwner =
      req.user.role === 'Pharmacy Owner' &&
      String(target.assignedPharmacy || '') === ownerPharm &&
      target.role !== 'Super Admin';

    if (!isAdmin && !isBranchOwner) {
      return res.status(403).json({ message: 'Not authorized to delete this user' });
    }

    await User.findByIdAndDelete(req.params.id);

    await logAudit({
      req,
      action: 'DELETE',
      resourceType: 'User',
      resourceId: target._id,
      resourceLabel: `Deleted user ${target.name} (${target.role})`,
      pharmacy: target.assignedPharmacy
    });

    res.json({ message: 'User deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
