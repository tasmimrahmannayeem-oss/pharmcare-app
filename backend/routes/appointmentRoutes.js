const express = require('express');
const router = express.Router();
const appointmentController = require('../controllers/appointmentController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect, authorize('Customer', 'Doctor', 'Pharmacy Owner', 'Pharmacist', 'Store Assistant', 'Super Admin'));
router.post('/:id/prescription', authorize('Doctor'), appointmentController.issuePrescription);

router.get('/slots', appointmentController.getAvailableSlots);
router.get('/', appointmentController.getAppointments);
router.post('/', appointmentController.bookAppointment);
router.patch('/:id/reschedule', appointmentController.rescheduleAppointment);
router.patch('/:id/status', appointmentController.updateAppointmentStatus);

module.exports = router;
