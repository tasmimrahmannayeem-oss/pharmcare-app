const User = require('../models/User');
const jwt = require('jsonwebtoken');
const { logAudit } = require('../services/auditService');

// Generate JWT Token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '30d' });
};

// @desc    Register user
// @route   POST /api/auth/register
exports.register = async (req, res) => {
  try {
    const { name, email, password, role, phone, address, assignedPharmacy } = req.body;

    const userExists = await User.findOne({ email });
    if (userExists) return res.status(400).json({ message: 'User already exists' });

    const requestedRole = role || 'Customer';
    const caller = req.user;
    const branchRoles = ['Pharmacist', 'Store Assistant', 'Doctor', 'Delivery Rider'];
    let branch = assignedPharmacy;
    let isApproved = requestedRole === 'Customer';
    if (caller?.role === 'Super Admin') {
      isApproved = req.body.isApproved ?? requestedRole !== 'Supplier';
    } else if (caller?.role === 'Pharmacy Owner') {
      branch = caller.assignedPharmacy?._id || caller.assignedPharmacy;
      if (!branch || !branchRoles.includes(requestedRole) || (assignedPharmacy && String(assignedPharmacy._id || assignedPharmacy) !== String(branch))) {
        return res.status(403).json({ message: 'Owners can create staff accounts only in their own branch.' });
      }
      isApproved = req.body.isApproved ?? true;
    } else if (caller || !['Customer', 'Supplier', 'Pharmacist', 'Doctor'].includes(requestedRole)) {
      return res.status(403).json({ message: 'This role requires an administrator.' });
    }
    if (typeof password !== 'string' || password.length < 6 || typeof isApproved !== 'boolean') {
      return res.status(400).json({ message: 'A password of at least six characters and a valid approval status are required.' });
    }

    const userData = {
      name,
      email,
      password,
      role: requestedRole,
      phone,
      address,
      isApproved
    };
    if (branch && requestedRole !== 'Customer') userData.assignedPharmacy = branch;

    const user = await User.create(userData);

    await logAudit({
      req,
      actor: user._id,
      actorName: user.name,
      actorRole: user.role,
      action: 'CREATE',
      resourceType: 'User',
      resourceId: user._id,
      resourceLabel: `Registered ${user.role}: ${user.email}`,
      pharmacy: user.assignedPharmacy,
      status: 'Success'
    });

    if (!isApproved) {
      return res.status(201).json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isApproved: user.isApproved,
        message: 'Registration successful. Please wait for an admin to approve your account.'
      });
    }

    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      assignedPharmacy: user.assignedPharmacy,
      isApproved: user.isApproved,
      ...(caller ? {} : { token: generateToken(user._id) })
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Login user
// @route   POST /api/auth/login
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).populate('assignedPharmacy');

    if (user && (await user.comparePassword(password))) {
      if (!user.isApproved) {
        await logAudit({
          req,
          actor: user._id,
          actorName: user.name,
          actorRole: user.role,
          action: 'LOGIN_FAILED',
          resourceType: 'Auth',
          resourceId: user._id,
          resourceLabel: `Blocked unapproved login: ${email}`,
          status: 'Warning'
        });
        return res.status(403).json({ message: 'Your account is pending approval.' });
      }

      await logAudit({
        req,
        actor: user._id,
        actorName: user.name,
        actorRole: user.role,
        action: 'LOGIN_SUCCESS',
        resourceType: 'Auth',
        resourceId: user._id,
        resourceLabel: `User login: ${user.email} (${user.role})`,
        pharmacy: user.assignedPharmacy?._id || user.assignedPharmacy,
        status: 'Success'
      });

      res.json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        address: user.address,
        isApproved: user.isApproved,
        assignedPharmacy: user.assignedPharmacy,
        token: generateToken(user._id)
      });
    } else {
      await logAudit({
        req,
        actorName: email || 'Unknown',
        actorRole: 'Anonymous',
        action: 'LOGIN_FAILED',
        resourceType: 'Auth',
        resourceLabel: `Failed login attempt for ${email || 'unknown email'}`,
        status: 'Failed'
      });
      res.status(401).json({ message: 'Invalid email or password' });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Forgot Password (OTP simulation)
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ message: 'No user with that email' });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    user.otpCode = otp;
    user.otpExpire = Date.now() + 10 * 60 * 1000; // 10 minutes
    await user.save();

    console.log(`[SIMULATION] Verification OTP for ${email}: ${otp}`);
    await logAudit({
      req,
      actor: user._id,
      actorName: user.name,
      actorRole: user.role,
      action: 'PASSWORD_RESET',
      resourceType: 'Auth',
      resourceId: user._id,
      resourceLabel: `OTP requested for ${email} (console simulation)`,
      status: 'Success'
    });

    res.json({ message: 'OTP generated in server logs (email delivery service not configured)' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Reset Password with OTP
exports.resetPassword = async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;

    const user = await User.findOne({
      email,
      otpCode: otp,
      otpExpire: { $gt: Date.now() }
    });

    if (!user) {
      return res.status(400).json({ message: 'Invalid or expired OTP' });
    }

    user.password = newPassword;
    user.otpCode = undefined;
    user.otpExpire = undefined;
    await user.save();

    await logAudit({
      req,
      actor: user._id,
      actorName: user.name,
      actorRole: user.role,
      action: 'PASSWORD_RESET',
      resourceType: 'Auth',
      resourceId: user._id,
      resourceLabel: `Password reset via OTP for ${email}`,
      status: 'Success'
    });

    res.json({ message: 'Password reset successful. You can now log in.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
