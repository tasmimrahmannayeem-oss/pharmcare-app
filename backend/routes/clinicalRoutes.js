const express = require('express');
const router = express.Router();
const clinicalController = require('../controllers/clinicalController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

router.post('/check-interactions', clinicalController.checkInteractions);
router.get('/interactions', clinicalController.getInteractionsLibrary);
router.post('/interactions', authorize('Pharmacist', 'Pharmacy Owner', 'Super Admin'), clinicalController.addInteractionRule);

router.get('/health-profiles', clinicalController.getHealthProfiles);
router.post('/health-profiles', authorize('Customer', 'Super Admin'), clinicalController.createHealthProfile);
router.patch('/health-profiles/:id', clinicalController.updateHealthProfile);
router.delete('/health-profiles/:id', authorize('Customer', 'Super Admin'), clinicalController.deleteHealthProfile);

module.exports = router;
