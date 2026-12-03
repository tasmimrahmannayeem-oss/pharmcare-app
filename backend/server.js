console.log('RUNNING SERVER:', __filename);
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  require('dotenv').config();
}

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// MongoDB Connection (skip auto-connect when imported by test runner)
if (require.main === module) {
  const MONGO_URI = process.env.MONGO_URI;

  if (!MONGO_URI || MONGO_URI.includes('YOUR')) {
    console.error('\n############################################################');
    console.error('ERROR: VALID MONGO_URI NOT FOUND IN .ENV');
    console.error('Please update backend/.env with your MongoDB Atlas or Local URI');
    console.error('############################################################\n');
  } else {
    mongoose
      .connect(MONGO_URI)
      .then(() => { console.log('MongoDB connected'); require('./services/reminderScheduler').startScheduler(); })
      .catch(err => {
        console.error('❌ MongoDB connection error:', err.message);
      });
  }
}

// Routes
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const medicineRoutes = require('./routes/medicineRoutes');
const orderRoutes = require('./routes/orderRoutes');
const pharmacyRoutes = require('./routes/pharmacyRoutes');
const supplierRoutes = require('./routes/supplierRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const mlRoutes = require('./routes/mlRoutes');
const clinicalRoutes = require('./routes/clinicalRoutes');
const auditRoutes = require('./routes/auditRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const refillRoutes = require('./routes/refillRoutes');
const subscriptionRoutes = require('./routes/subscriptionRoutes');
const adRoutes = require('./routes/adRoutes');
const doctorRoutes = require('./routes/doctorRoutes');
const appointmentRoutes = require('./routes/appointmentRoutes');
const preorderRoutes = require('./routes/preorderRoutes');

// Status Route
app.get('/api/status', (req, res) => {
  res.json({
    status: 'API is running',
    dbState: mongoose.connection.readyState,
    dbName: mongoose.connection.name
  });
});

// API Routes
app.use('/api/accounts', require('./routes/accountsRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/medicines', medicineRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/pharmacies', pharmacyRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/ml', mlRoutes);
app.use('/api/clinical', clinicalRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/refills', refillRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/ads', adRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/preorders', preorderRoutes);

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
