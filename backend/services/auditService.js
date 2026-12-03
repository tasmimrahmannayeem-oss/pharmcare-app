const AuditLog = require('../models/AuditLog');

/**
 * Persistently record an immutable audit event in MongoDB.
 * Failures are logged to stderr so audit failure never silently corrupts primary responses,
 * while keeping a true server-side audit trail.
 */
async function logAudit({
  req = null,
  actor = null,
  actorName = null,
  actorRole = null,
  action,
  resourceType,
  resourceId = null,
  resourceLabel,
  details = null,
  pharmacy = null,
  status = 'Success'
}) {
  try {
    const resolvedActor = actor || req?.user?._id || null;
    const resolvedName = actorName || req?.user?.name || 'System';
    const resolvedRole = actorRole || req?.user?.role || 'System';
    const resolvedPharmacy =
      pharmacy ||
      req?.user?.assignedPharmacy?._id ||
      req?.user?.assignedPharmacy ||
      null;

    const ipAddress =
      req?.headers?.['x-forwarded-for']?.split(',')[0]?.trim() ||
      req?.ip ||
      req?.socket?.remoteAddress ||
      'internal';

    return await AuditLog.create({
      actor: resolvedActor,
      actorName: resolvedName,
      actorRole: resolvedRole,
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : undefined,
      resourceLabel: resourceLabel || resourceType,
      details,
      pharmacy: resolvedPharmacy,
      ipAddress,
      status
    });
  } catch (err) {
    console.error('[AUDIT LOG ERROR]', err.message);
    return null;
  }
}

module.exports = { logAudit };
