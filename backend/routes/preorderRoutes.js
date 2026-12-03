const express = require('express');
const router = express.Router();
const preorderController = require('../controllers/preorderController');
const { protect, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');

router.use(protect, authorize('Customer', 'Pharmacist', 'Pharmacy Owner', 'Store Assistant', 'Super Admin'));

router.get('/', preorderController.getPreorders);
router.post('/', authorize('Customer', 'Super Admin'), upload.single('prescriptionImage'), preorderController.createPreorder);
router.patch('/:id/verify', authorize('Pharmacist', 'Pharmacy Owner', 'Super Admin'), preorderController.verifyPreorderRx);
router.post('/:id/convert', preorderController.convertPreorderToOrder);
router.delete('/:id', preorderController.cancelPreorder);

module.exports = router;
