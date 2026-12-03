const express = require('express');
const router = express.Router();
const { register, login, forgotPassword, resetPassword } = require('../controllers/authController');

const { protect } = require('../middleware/auth');

router.post('/register', (req, res, next) =>
  req.headers.authorization ? protect(req, res, next) : next(), register);
router.post('/login', login);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);

module.exports = router;
