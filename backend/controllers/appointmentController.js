const Appointment = require('../models/Appointment');
const DoctorProfile = require('../models/DoctorProfile');
const { createNotification } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

function generateTimeSlots(startStr = '17:00', endStr = '21:00', durationMinutes = 15) {
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1) return [];
  const [sh, sm] = startStr.split(':').map(Number);
  const [eh, em] = endStr.split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(eh)) return [];
  let cur = sh * 60 + (sm || 0);
  const end = eh * 60 + (em || 0);
  const slots = [];
  while (cur + durationMinutes <= end) {
    const h = String(Math.floor(cur / 60)).padStart(2, '0');
    const m = String(cur % 60).padStart(2, '0');
    slots.push(`${h}:${m}`);
    cur += durationMinutes;
  }
  return slots;
}

function sameId(left, right) {
  return Boolean(left && right && String(left._id || left) === String(right._id || right));
}

function managesChamber(user, doctor) {
  if (user.role === 'Super Admin') return true;
  if (user.role === 'Doctor') return sameId(user._id, doctor.user);
  return ['Pharmacy Owner', 'Pharmacist', 'Store Assistant'].includes(user.role) && sameId(user.assignedPharmacy, doctor.pharmacy);
}

function validSlot(doctor, date, time, walkIn = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const instant = new Date(date + 'T12:00:00Z');
  if (!Number.isFinite(+instant) || instant.toISOString().slice(0, 10) !== date) return false;
  const today = new Date(Date.now() + 6 * 3600000).toISOString().slice(0, 10);
  const day = instant.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  if (date < today || !doctor.isAvailable || doctor.verificationStatus !== 'Verified' ||
      (doctor.visitingDays?.length && !doctor.visitingDays.includes(day))) return false;
  if (walkIn) return date === today;
  return generateTimeSlots(doctor.visitingHours?.start, doctor.visitingHours?.end, doctor.slotDurationMinutes).includes(time) &&
    new Date(date + 'T' + time + ':00+06:00') > new Date();
}

async function nextQueueNumber(doctor, date, session) {
  await DoctorProfile.updateOne({ _id: doctor }, { $inc: { queueRevision: 1 } }, { session });
  const last = await Appointment.findOne({ doctor, appointmentDate: date }).sort({ queueNumber: -1 }).session(session);
  return (last?.queueNumber || 0) + 1;
}

// @desc    Get available slots for a doctor on a given date (YYYY-MM-DD)
exports.getAvailableSlots = async (req, res) => {
  try {
    const { doctorId, date } = req.query;
    if (!doctorId || !date) {
      return res.status(400).json({ message: 'doctorId and date (YYYY-MM-DD) are required' });
    }

    const doctor = await DoctorProfile.findById(doctorId);
    if (!doctor) return res.status(404).json({ message: 'Doctor not found' });

    const dayName = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    const visitsOnDay = !doctor.visitingDays?.length || doctor.visitingDays.includes(dayName);

    if (!doctor.isAvailable || !visitsOnDay) {
      return res.json({
        doctorId,
        date,
        dayName,
        isAvailable: false,
        reason: !doctor.isAvailable ? 'Doctor is currently marked unavailable' : `Doctor does not practice on ${dayName}`,
        slots: []
      });
    }

    const allSlots = generateTimeSlots(
      doctor.visitingHours?.start || '17:00',
      doctor.visitingHours?.end || '21:00',
      doctor.slotDurationMinutes || 15
    );

    const activeBookings = await Appointment.find({
      doctor: doctorId,
      appointmentDate: date,
      bookingType: 'Online',
      status: { $in: ['Pending', 'Confirmed', 'In Consultation'] }
    }).select('slotTime');

    const bookedSet = new Set(activeBookings.map(b => b.slotTime));

    const slots = allSlots.map(t => ({
      time: t,
      available: !bookedSet.has(t) && validSlot(doctor, date, t)
    }));

    res.json({
      doctorId,
      date,
      dayName,
      isAvailable: true,
      slots
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get appointments (strictly scoped by role for patient privacy!)
exports.getAppointments = async (req, res) => {
  try {
    const filter = {};
    if (req.user.role === 'Customer') {
      filter.customer = req.user._id;
    } else if (req.user.role === 'Doctor') {
      const docProfile = await DoctorProfile.findOne({ user: req.user._id });
      if (!docProfile) return res.json([]);
      filter.doctor = docProfile._id;
    } else if (['Pharmacy Owner', 'Pharmacist', 'Store Assistant'].includes(req.user.role)) {
      const pharmId = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
      if (!pharmId) return res.json([]);
      filter.pharmacy = pharmId;
    }

    if (req.query.date) filter.appointmentDate = req.query.date;
    if (req.query.doctorId && !['Customer', 'Doctor'].includes(req.user.role)) filter.doctor = req.query.doctorId;

    const appointments = await Appointment.find(filter)
      .sort({ appointmentDate: 1, queueNumber: 1 })
      .populate('doctor', 'name specialty qualifications chamberLocation consultationFee')
      .populate('pharmacy', 'name location address')
      .populate('customer', 'name email phone');

    res.json(appointments.map(appointment => {
      const result = appointment.toObject();
      if (req.user.role === 'Store Assistant') delete result.prescription;
      return result;
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Book Online Appointment OR Issue Walk-in Queue Number
exports.bookAppointment = async (req, res) => {
  try {
    const {
      doctorId,
      appointmentDate,
      slotTime,
      reason,
      patientName,
      patientPhone,
      bookingType = 'Online'
    } = req.body;

    if (!doctorId || !appointmentDate) {
      return res.status(400).json({ message: 'doctorId and appointmentDate are required' });
    }

    const doctor = await DoctorProfile.findById(doctorId).populate('pharmacy', 'name');
    if (!doctor) return res.status(404).json({ message: 'Doctor not found' });
    if (doctor.verificationStatus !== 'Verified' && req.user.role === 'Customer') {
      return res.status(400).json({ message: 'Appointments can only be booked with verified chamber doctors' });
    }
    if (!doctor.isAvailable) {
      return res.status(400).json({ message: 'Doctor is currently unavailable for appointments' });
    }

    const isWalkIn = bookingType === 'Walk-in' && ['Pharmacy Owner', 'Store Assistant', 'Pharmacist', 'Doctor', 'Super Admin'].includes(req.user.role);
    if (req.user.role !== 'Customer' && !managesChamber(req.user, doctor)) {
      return res.status(403).json({ message: 'This chamber is outside your assignment.' });
    }
    if ((bookingType === 'Walk-in' && !isWalkIn) || !validSlot(doctor, appointmentDate, slotTime, isWalkIn)) {
      return res.status(400).json({ message: 'Choose an available chamber day and time.' });
    }
    const resolvedSlot = isWalkIn ? 'WALK-IN' : slotTime;

    if (!isWalkIn && !resolvedSlot) {
      return res.status(400).json({ message: 'Please select an available time slot' });
    }

    // Check slot conflict for Online bookings
    if (!isWalkIn) {
      const conflict = await Appointment.findOne({
        doctor: doctorId,
        appointmentDate,
        slotTime: resolvedSlot,
        bookingType: 'Online',
        status: { $in: ['Pending', 'Confirmed', 'In Consultation'] }
      });
      if (conflict) {
        return res.status(409).json({ message: `Slot ${resolvedSlot} on ${appointmentDate} is already booked. Please choose another time.` });
      }
    }

    // Compute sequential queue number for that doctor + date
    const appointment = await Appointment.db.transaction(async session => {
      const queueNumber = await nextQueueNumber(doctorId, appointmentDate, session);
      return new Appointment({
      customer: req.user.role === 'Customer' ? req.user._id : undefined,
      patientName: patientName || req.user.name,
      patientPhone: patientPhone || req.user.phone || '',
      doctor: doctorId,
      pharmacy: doctor.pharmacy._id || doctor.pharmacy,
      appointmentDate,
      slotTime: resolvedSlot,
      queueNumber,
      bookingType: isWalkIn ? 'Walk-in' : 'Online',
      status: 'Confirmed',
      reason: reason || ''
      }).save({ session });
    });
    const queueNumber = appointment.queueNumber;

    if (appointment.customer) {
      await createNotification({
        recipient: appointment.customer,
        pharmacy: appointment.pharmacy,
        type: 'APPOINTMENT',
        title: `Appointment Confirmed: ${doctor.name}`,
        message: `Booked for ${appointmentDate} at ${resolvedSlot} (Queue #${queueNumber}) at ${doctor.pharmacy?.name || 'Pharmacy Chamber'}.`,
        link: '/appointments',
        metadata: { appointmentId: String(appointment._id) }
      });
    }

    if (doctor.user) {
      await createNotification({
        recipient: doctor.user,
        pharmacy: appointment.pharmacy,
        type: 'APPOINTMENT',
        title: `New Appointment (#${queueNumber})`,
        message: `${appointment.patientName} booked ${appointmentDate} (${resolvedSlot}).`,
        link: '/doctor/schedule'
      });
    }

    await logAudit({
      req,
      action: 'APPOINTMENT',
      resourceType: 'Appointment',
      resourceId: appointment._id,
      resourceLabel: `${isWalkIn ? 'Walk-in' : 'Online'} appointment #${queueNumber} with ${doctor.name} on ${appointmentDate} ${resolvedSlot}`,
      pharmacy: appointment.pharmacy
    });

    const populated = await Appointment.findById(appointment._id)
      .populate('doctor', 'name specialty qualifications chamberLocation consultationFee')
      .populate('pharmacy', 'name location address');

    res.status(201).json(populated);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This appointment slot was just booked by another patient. Please pick another slot.' });
    }
    res.status(400).json({ message: error.message });
  }
};

// @desc    Reschedule Appointment (Customer own, Doctor, Pharmacy Owner, Super Admin)
exports.rescheduleAppointment = async (req, res) => {
  try {
    const { appointmentDate, slotTime } = req.body;
    const appt = await Appointment.findById(req.params.id);
    if (!appt) return res.status(404).json({ message: 'Appointment not found' });

    if (req.user.role === 'Customer' && String(appt.customer) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized to reschedule this appointment' });
    }
    const doctor = await DoctorProfile.findById(appt.doctor);
    if (!doctor || (req.user.role !== 'Customer' && !managesChamber(req.user, doctor))) {
      return res.status(403).json({ message: 'This appointment is outside your assignment.' });
    }
    if (appt.bookingType !== 'Online' || !validSlot(doctor, appointmentDate, slotTime)) {
      return res.status(400).json({ message: 'Choose an available online appointment slot.' });
    }
    if (!['Confirmed', 'Pending'].includes(appt.status)) {
      return res.status(400).json({ message: `Cannot reschedule a ${appt.status} appointment` });
    }

    const conflict = await Appointment.findOne({
      _id: { $ne: appt._id },
      doctor: appt.doctor,
      appointmentDate,
      slotTime,
      bookingType: 'Online',
      status: { $in: ['Pending', 'Confirmed', 'In Consultation'] }
    });
    if (conflict) {
      return res.status(409).json({ message: `Slot ${slotTime} on ${appointmentDate} is already booked.` });
    }

    appt.$where = { status: appt.status, appointmentDate: appt.appointmentDate, slotTime: appt.slotTime };
    appt.rescheduledFrom = {
      appointmentDate: appt.appointmentDate,
      slotTime: appt.slotTime,
      rescheduledAt: new Date()
    };
    await Appointment.db.transaction(async session => {
      if (appt.rescheduledFrom.appointmentDate !== appointmentDate) {
        appt.queueNumber = await nextQueueNumber(doctor._id, appointmentDate, session);
      }
      appt.appointmentDate = appointmentDate;
      appt.slotTime = slotTime;
      appt.reminderSent = false;
      appt.status = 'Confirmed';
      await appt.save({ session });
    });

    if (appt.customer) {
      await createNotification({
        recipient: appt.customer,
        pharmacy: appt.pharmacy,
        type: 'APPOINTMENT',
        title: 'Appointment Rescheduled',
        message: `Your appointment has been moved to ${appointmentDate} at ${slotTime}.`,
        link: '/appointments'
      });
    }

    res.json(appt);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'Target slot is already booked.' });
    }
    res.status(400).json({ message: error.message });
  }
};

// @desc    Update Appointment Status or Send Reminder (Doctor, Staff, Customer cancel)
exports.updateAppointmentStatus = async (req, res) => {
  try {
    const { status, notes, sendReminder } = req.body;
    const appt = await Appointment.findById(req.params.id).populate('doctor', 'name user pharmacy');
    if (!appt) return res.status(404).json({ message: 'Appointment not found' });

    const isCustomerOwn = req.user.role === 'Customer' && String(appt.customer) === String(req.user._id);
    const isStaffOrDoc = appt.doctor && managesChamber(req.user, appt.doctor);

    if (isCustomerOwn && status !== 'Cancelled') {
      return res.status(403).json({ message: 'Customers can only cancel their own appointments' });
    }
    if (!isCustomerOwn && !isStaffOrDoc) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    if (sendReminder && isStaffOrDoc && appt.customer) {
      appt.reminderSent = true;
      await appt.save();
      await createNotification({
        recipient: appt.customer,
        pharmacy: appt.pharmacy,
        type: 'APPOINTMENT',
        title: `Appointment Reminder: ${appt.doctor?.name || 'Doctor'}`,
        message: `Reminder for your appointment on ${appt.appointmentDate} at ${appt.slotTime} (Queue #${appt.queueNumber}).`,
        link: '/appointments'
      });
      return res.json(appt);
    }

    const transitions = {
      Pending: ['Confirmed', 'Cancelled'], Confirmed: ['In Consultation', 'Cancelled', 'No-Show'],
      'In Consultation': ['Completed']
    };
    if (!transitions[appt.status]?.includes(status)) return res.status(409).json({ message: 'Invalid appointment transition.' });
    appt.$where = { status: appt.status, appointmentDate: appt.appointmentDate, slotTime: appt.slotTime };
    if (status) appt.status = status;
    if (isStaffOrDoc && notes !== undefined) appt.notes = notes;
    await appt.save();

    if (appt.customer && status) {
      await createNotification({
        recipient: appt.customer,
        pharmacy: appt.pharmacy,
        type: 'APPOINTMENT',
        title: `Appointment ${status}`,
        message: `Your appointment with ${appt.doctor?.name || 'Doctor'} on ${appt.appointmentDate} (${appt.slotTime}) is now ${status}.`,
        link: '/appointments'
      });
    }

    await logAudit({
      req,
      action: 'APPOINTMENT',
      resourceType: 'Appointment',
      resourceId: appt._id,
      resourceLabel: `Appointment #${appt.queueNumber} status → ${appt.status}`,
      pharmacy: appt.pharmacy
    });

    res.json(appt);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.issuePrescription = async (req, res) => {
  try {
    const doctor = await DoctorProfile.findOne({ user: req.user._id, verificationStatus: 'Verified' });
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!doctor || !text || text.length > 4000) return res.status(400).json({ message: 'A verified doctor and prescription text are required.' });
    const appointment = await Appointment.findOneAndUpdate({
      _id: req.params.id, doctor: doctor._id, status: { $in: ['In Consultation', 'Completed'] },
      'prescription.issuedAt': { $exists: false }
    }, { $set: { prescription: { text, issuedBy: req.user._id, issuedAt: new Date() } } }, { new: true });
    if (!appointment) return res.status(409).json({ message: 'This consultation is unavailable or already has a prescription.' });
    await createNotification({ recipient: appointment.customer, pharmacy: appointment.pharmacy, type: 'APPOINTMENT',
      title: 'Prescription available', message: 'Your doctor issued a prescription for your consultation.', link: '/appointments' });
    await logAudit({ req, action: 'CREATE', resourceType: 'Prescription', resourceId: appointment._id, pharmacy: appointment.pharmacy, resourceLabel: 'Issued chamber prescription' });
    res.json(appointment);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
