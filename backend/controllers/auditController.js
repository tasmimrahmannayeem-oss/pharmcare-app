const AuditLog = require('../models/AuditLog');

exports.getAuditLogs = async (req, res) => {
  try {
    const { status, action, search, date, page = 1, limit = 50 } = req.query;
    const filter = {};

    if (status && status !== 'All') filter.status = status;
    if (action && action !== 'All') filter.action = action;

    if (date) {
      const start = new Date(`${date}T00:00:00.000Z`);
      const end = new Date(`${date}T23:59:59.999Z`);
      if (!Number.isNaN(start.getTime())) {
        filter.createdAt = { $gte: start, $lte: end };
      }
    }

    if (search) {
      filter.$or = [
        { actorName: { $regex: search, $options: 'i' } },
        { actorRole: { $regex: search, $options: 'i' } },
        { action: { $regex: search, $options: 'i' } },
        { resourceType: { $regex: search, $options: 'i' } },
        { resourceLabel: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (Math.max(1, Number(page)) - 1) * Math.min(200, Number(limit));
    const pageSize = Math.min(200, Number(limit));

    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(pageSize)
        .populate('pharmacy', 'name location'),
      AuditLog.countDocuments(filter)
    ]);

    res.json({
      logs,
      total,
      page: Number(page),
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
