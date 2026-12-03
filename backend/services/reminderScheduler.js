const { recoverUnpublishedPayments } = require('./paymentRecovery');
const Appointment = require('../models/Appointment');
const Reminder = require('../models/RefillReminder');
const HealthProfile = require('../models/HealthProfile');
const Notification = require('../models/Notification');
const Pharmacy = require('../models/Pharmacy');
const { expireStaleReservations } = require('./preorderService');
const { syncInventoryAlertsForPharmacy } = require('./notificationService');

async function sendRefills(filter = {}, now = new Date()) {
  const due = await Reminder.find({ ...filter, status: 'Active', consentGiven: true, nextReminderDate: { $lte: now } }).select('_id');
  let count = 0;
  for (const item of due) {
    const sent = await Reminder.db.transaction(async session => {
      const r = await Reminder.findOne({ _id: item._id, status: 'Active', consentGiven: true, nextReminderDate: { $lte: now } }).session(session);
      if (!r) return false;
      if (r.healthProfile && !await HealthProfile.exists({ _id: r.healthProfile, owner: r.customer, consentRefillReminders: true }).session(session)) {
        r.status = 'Paused';
        await r.save({ session });
        return false;
      }
      await new Notification({ recipient: r.customer, pharmacy: r.pharmacy, type: 'REFILL_REMINDER', title: 'Refill due',
        message: 'Your refill reminder for ' + r.medicineName + ' is due.', link: '/refills', metadata: { reminderId: String(r._id) } }).save({ session });
      r.nextReminderDate = new Date(+now + r.intervalDays * 86400000);
      r.history.push({ status: 'Sent', triggeredAt: now, note: 'In-app reminder delivered' });
      await r.save({ session });
      return true;
    });
    if (sent) count++;
  }
  return count;
}

async function sendAppointments(now) {
  const day = new Date(+now + 6 * 3600000).toISOString().slice(0, 10);
  const tomorrow = new Date(+now + 30 * 3600000).toISOString().slice(0, 10);
  const due = await Appointment.find({ appointmentDate: { $in: [day, tomorrow] }, status: 'Confirmed',
    bookingType: 'Online', customer: { $ne: null }, reminderSent: { $ne: true } });
  for (const a of due) {
    const until = new Date(a.appointmentDate + 'T' + a.slotTime + ':00+06:00') - now;
    if (until <= 0 || until > 86400000) continue;
    await Appointment.db.transaction(async session => {
      const updated = await Appointment.updateOne({ _id: a._id, status: 'Confirmed', appointmentDate: a.appointmentDate,
        slotTime: a.slotTime, reminderSent: { $ne: true } }, { $set: { reminderSent: true } }, { session });
      if (updated.modifiedCount) await new Notification({ recipient: a.customer, pharmacy: a.pharmacy, type: 'APPOINTMENT',
        title: 'Upcoming chamber appointment', message: a.appointmentDate + ' at ' + a.slotTime, link: '/appointments' }).save({ session });
    });
  }
}

function startScheduler() {
  let running = false;
  let lastInventory = 0;
  async function tick() {
    if (running) return;
    running = true;
    try {
      await recoverUnpublishedPayments();
      await sendRefills();
      await sendAppointments(new Date());
      await expireStaleReservations();
      await require('./subscriptionService').expireSubscriptions();
      if (Date.now() - lastInventory >= 3600000) {
        for (const branch of await Pharmacy.find().select('_id')) await syncInventoryAlertsForPharmacy(branch._id);
        lastInventory = Date.now();
      }
    } catch (error) { console.error('Reminder processing failed:', error.message); }
    finally { running = false; }
  }
  void tick();
  const timer = setInterval(tick, 60000);
  timer.unref();
  return timer;
}

module.exports = { sendRefills, startScheduler };
