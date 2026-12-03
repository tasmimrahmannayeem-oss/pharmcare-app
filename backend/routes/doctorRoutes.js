const express = require('express');
const router = express.Router();
const doctorController = require('../controllers/doctorController');
const { protect, authorize } = require('../middleware/auth');
const { requirePharmacyEntitlement } = require('../middleware/entitlements');

router.use(protect);

router.get('/', doctorController.getDoctors);
router.get('/me', authorize('Doctor'), doctorController.getMyDoctorProfile);
router.get('/:id', doctorController.getDoctorById);

router.post(
  '/',
  authorize('Pharmacy Owner', 'Super Admin'),
  requirePharmacyEntitlement('doctorChambers', 'Doctor Chamber Listings'),
  doctorController.createDoctor
);
router.patch('/:id', authorize('Doctor', 'Pharmacy Owner', 'Super Admin'), doctorController.updateDoctor);
router.patch('/:id/verify', authorize('Super Admin'), doctorController.verifyDoctor);
router.delete('/:id', authorize('Pharmacy Owner', 'Super Admin'), doctorController.deleteDoctor);

module.exports = router;
