const express = require('express');
const router = express.Router();
const medicineController = require('../controllers/medicineController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

router.get('/', medicineController.getMedicines);
router.get('/:id/substitutes', medicineController.getGenericSubstitutes);
router.get('/:id', medicineController.getMedicineById);

// Bulk inventory import (Owner, Pharmacist, Super Admin)
router.post('/bulk-validate', authorize('Pharmacy Owner', 'Pharmacist', 'Super Admin'), medicineController.validateBulkImport);
router.post('/bulk-import', authorize('Pharmacy Owner', 'Pharmacist', 'Super Admin'), medicineController.executeBulkImport);

// Inventory mutations restricted to authorized pharmacy staff/admins
router.post('/', authorize('Pharmacy Owner', 'Pharmacist', 'Super Admin'), medicineController.createMedicine);
router.patch('/:id', authorize('Pharmacy Owner', 'Pharmacist', 'Store Assistant', 'Super Admin'), medicineController.updateMedicine);
router.delete('/:id', authorize('Pharmacy Owner', 'Pharmacist', 'Super Admin'), medicineController.deleteMedicine);

module.exports = router;
