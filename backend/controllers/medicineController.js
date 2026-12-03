const Medicine = require('../models/Medicine');
const { logAudit } = require('../services/auditService');
const { reconcilePreordersForMedicine } = require('../services/preorderService');
const { syncInventoryAlertsForPharmacy } = require('../services/notificationService');

// Helper: parse a single CSV line supporting quoted fields
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseInventoryCSV(csvText) {
  const lines = String(csvText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { error: 'CSV must include a header row and at least one data row.', rows: [] };
  }

  const rawHeaders = parseCSVLine(lines[0]).map(h => h.toLowerCase().replace(/[\s_-]+/g, ''));
  const headerAliases = {
    name: ['name', 'medicinename', 'productname'],
    genericName: ['genericname', 'generic', 'activeingredient'],
    batchNumber: ['batchnumber', 'batch', 'batchno', 'batch#'],
    stockQuantity: ['stockquantity', 'stock', 'quantity', 'qty'],
    purchasePrice: ['purchaseprice', 'costprice', 'cost'],
    sellPrice: ['sellprice', 'price', 'retailprice', 'mrp'],
    manufacturer: ['manufacturer', 'company'],
    mfgDate: ['mfgdate', 'manufacturingdate'],
    expiryDate: ['expirydate', 'expiry', 'expdate'],
    requiresPrescription: ['requiresprescription', 'rx', 'rxrequired', 'prescription'],
    sku: ['sku'],
    description: ['description', 'desc']
  };

  const colIndex = {};
  for (const [field, aliases] of Object.entries(headerAliases)) {
    const idx = rawHeaders.findIndex(h => aliases.includes(h));
    if (idx !== -1) colIndex[field] = idx;
  }

  const missingCols = ['name', 'batchNumber', 'stockQuantity', 'purchasePrice', 'sellPrice', 'expiryDate'].filter(
    reqCol => colIndex[reqCol] === undefined
  );
  if (missingCols.length > 0) {
    return {
      error: `Missing required CSV columns: ${missingCols.join(', ')}. Expected headers: name, genericName, batchNumber, stockQuantity, purchasePrice, sellPrice, manufacturer, expiryDate, requiresPrescription`,
      rows: []
    };
  }

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);
    const get = (field) => (colIndex[field] !== undefined ? values[colIndex[field]] ?? '' : '');
    const rxRaw = get('requiresPrescription').toLowerCase();
    rows.push({
      rowNumber: i + 1,
      name: get('name'),
      genericName: get('genericName'),
      batchNumber: get('batchNumber'),
      stockQuantity: get('stockQuantity'),
      purchasePrice: get('purchasePrice'),
      sellPrice: get('sellPrice'),
      manufacturer: get('manufacturer'),
      mfgDate: get('mfgDate'),
      expiryDate: get('expiryDate'),
      requiresPrescription: ['true', 'yes', '1', 'rx'].includes(rxRaw),
      sku: get('sku'),
      description: get('description')
    });
  }
  return { error: null, rows };
}

exports.getMedicines = async (req, res) => {
  try {
    let filter = {};
    const staffRoles = ['Pharmacy Owner', 'Pharmacist', 'Store Assistant', 'Doctor'];
    if (req.user && staffRoles.includes(req.user.role)) {
      const rawPharmacy = req.user.assignedPharmacy;
      const pharmacyId = rawPharmacy?._id ? rawPharmacy._id : rawPharmacy;
      if (!pharmacyId) return res.json([]);
      if (pharmacyId) {
        filter.pharmacy = pharmacyId;
      }
    } else if (req.query.pharmacy) {
      filter.pharmacy = req.query.pharmacy;
    }

    let medicines = await Medicine.find(filter).populate('pharmacy', 'name location');

    // Only apply catalog fallback for Customer/Super Admin browsing when no explicit pharmacy was requested
    if (medicines.length === 0 && !req.query.pharmacy && req.user && ['Customer', 'Super Admin'].includes(req.user.role)) {
      medicines = await Medicine.find({}).populate('pharmacy', 'name location');
    }

    res.json(medicines);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get non-sponsored clinical generic substitutes for a medicine
exports.getGenericSubstitutes = async (req, res) => {
  try {
    const med = await Medicine.findById(req.params.id).populate('pharmacy', 'name location');
    if (!med) return res.status(404).json({ message: 'Medicine not found' });
    if (!med.genericName || !med.genericName.trim()) {
      return res.json({ original: med, substitutes: [], note: 'No generic name recorded for substitute lookup.' });
    }

    const escaped = med.genericName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const substitutes = await Medicine.find({
      _id: { $ne: med._id },
      genericName: { $regex: new RegExp(`^${escaped}$`, 'i') },
      stockQuantity: { $gt: 0 }
    })
      .populate('pharmacy', 'name location')
      .sort({ sellPrice: 1 })
      .limit(10);

    res.json({
      original: { _id: med._id, name: med.name, genericName: med.genericName, sellPrice: med.sellPrice },
      substitutes,
      clinicalDisclaimer: 'Generic equivalents share the same active generic name; confirm dosage strength and formulation before switching.'
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Add a new medicine
exports.createMedicine = async (req, res) => {
  try {
    const body = { ...req.body };
    if (req.user && req.user.role !== 'Super Admin') {
      body.pharmacy = req.user.assignedPharmacy?._id || req.user.assignedPharmacy;
    } else if (body.pharmacy && typeof body.pharmacy === 'object') {
      body.pharmacy = body.pharmacy._id || body.pharmacy;
    }
    if (!body.pharmacy) {
      return res.status(400).json({ message: 'Pharmacy assignment is required to add medicine' });
    }

    const medicine = new Medicine(body);
    const savedMedicine = await medicine.save();

    await logAudit({
      req,
      action: 'CREATE',
      resourceType: 'Medicine',
      resourceId: savedMedicine._id,
      resourceLabel: `Added medicine ${savedMedicine.name} (Batch ${savedMedicine.batchNumber}, Qty: ${savedMedicine.stockQuantity})`,
      pharmacy: savedMedicine.pharmacy
    });

    if (savedMedicine.stockQuantity > 0) {
      await reconcilePreordersForMedicine(savedMedicine._id, savedMedicine.pharmacy);
    }
    await syncInventoryAlertsForPharmacy(savedMedicine.pharmacy);

    res.status(201).json(savedMedicine);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Get single medicine
exports.getMedicineById = async (req, res) => {
  try {
    const medicine = await Medicine.findById(req.params.id).populate('pharmacy', 'name location');
    if (!medicine) return res.status(404).json({ message: 'Medicine not found' });
    res.json(medicine);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Update medicine — enforce branch ownership and record detailed audit trail
exports.updateMedicine = async (req, res) => {
  try {
    const existing = await Medicine.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Medicine not found' });

    if (req.user.role !== 'Super Admin') {
      const userPharm = String(req.user.assignedPharmacy?._id || req.user.assignedPharmacy || '');
      if (!userPharm || String(existing.pharmacy) !== userPharm) {
        return res.status(403).json({ message: 'Not authorized to modify medicines belonging to another pharmacy branch' });
      }
    }

    const {
      name, genericName, description, batchNumber, stockQuantity,
      purchasePrice, sellPrice, manufacturer, mfgDate, expiryDate,
      requiresPrescription, sku
    } = req.body;

    const updateFields = {};
    if (name !== undefined) updateFields.name = name;
    if (genericName !== undefined) updateFields.genericName = genericName;
    if (description !== undefined) updateFields.description = description;
    if (batchNumber !== undefined) updateFields.batchNumber = batchNumber;
    if (stockQuantity !== undefined) updateFields.stockQuantity = Math.max(0, Number(stockQuantity));
    if (purchasePrice !== undefined) updateFields.purchasePrice = Number(purchasePrice);
    if (sellPrice !== undefined) updateFields.sellPrice = Number(sellPrice);
    if (manufacturer !== undefined) updateFields.manufacturer = manufacturer;
    if (mfgDate !== undefined) updateFields.mfgDate = mfgDate;
    if (expiryDate !== undefined) updateFields.expiryDate = expiryDate;
    if (requiresPrescription !== undefined) updateFields.requiresPrescription = requiresPrescription;
    if (sku !== undefined) updateFields.sku = sku;

    const updated = await Medicine.db.transaction(async session => {
      if (stockQuantity !== undefined) {
        const held = await require('../services/preorderService').heldQuantity(existing._id, session);
        if (!Number.isSafeInteger(Number(stockQuantity)) || Number(stockQuantity) < held) throw new Error('Stock must cover active reservations.');
      }
      return Medicine.findByIdAndUpdate(req.params.id, { $set: updateFields }, { session, returnDocument: 'after', runValidators: true });
    });

    // Audit price changes and stock adjustments specifically
    if (sellPrice !== undefined && Number(sellPrice) !== existing.sellPrice) {
      await logAudit({
        req,
        action: 'PRICE_CHANGE',
        resourceType: 'Medicine',
        resourceId: updated._id,
        resourceLabel: `Price changed for ${updated.name}: ৳${existing.sellPrice} → ৳${updated.sellPrice}`,
        details: { oldPrice: existing.sellPrice, newPrice: updated.sellPrice },
        pharmacy: updated.pharmacy
      });
    } else if (stockQuantity !== undefined && Number(stockQuantity) !== existing.stockQuantity) {
      await logAudit({
        req,
        action: 'STOCK_ADJUST',
        resourceType: 'Medicine',
        resourceId: updated._id,
        resourceLabel: `Stock adjusted for ${updated.name}: ${existing.stockQuantity} → ${updated.stockQuantity}`,
        details: { oldStock: existing.stockQuantity, newStock: updated.stockQuantity },
        pharmacy: updated.pharmacy
      });
    } else {
      await logAudit({
        req,
        action: 'UPDATE',
        resourceType: 'Medicine',
        resourceId: updated._id,
        resourceLabel: `Updated medicine ${updated.name} (Batch ${updated.batchNumber})`,
        pharmacy: updated.pharmacy
      });
    }

    if (updated.stockQuantity > existing.stockQuantity) {
      await reconcilePreordersForMedicine(updated._id, updated.pharmacy);
    }
    await syncInventoryAlertsForPharmacy(updated.pharmacy);

    res.json(updated);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Delete medicine — enforce branch ownership
exports.deleteMedicine = async (req, res) => {
  try {
    const existing = await Medicine.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Medicine not found' });

    if (req.user.role !== 'Super Admin') {
      const userPharm = String(req.user.assignedPharmacy?._id || req.user.assignedPharmacy || '');
      if (!userPharm || String(existing.pharmacy) !== userPharm) {
        return res.status(403).json({ message: 'Not authorized to delete medicines belonging to another pharmacy branch' });
      }
    }

    await Medicine.db.transaction(async session => {
      if (await require('../models/Preorder').exists({ medicine: existing._id,
        status: { $in: ['Pending Verification', 'Awaiting Stock', 'Stock Arrived - Reserved'] } }).session(session)) {
        throw new Error('Resolve active preorders before deleting this batch.');
      }
      await Medicine.findByIdAndDelete(existing._id, { session });
    });

    await logAudit({
      req,
      action: 'DELETE',
      resourceType: 'Medicine',
      resourceId: existing._id,
      resourceLabel: `Deleted medicine ${existing.name} (Batch ${existing.batchNumber})`,
      pharmacy: existing.pharmacy
    });

    res.json({ message: 'Medicine deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Validate & preview CSV bulk inventory import (no DB writes yet).
 */
exports.validateBulkImport = async (req, res) => {
  try {
    const { csvText, pharmacyId: bodyPharmacyId } = req.body;
    const rawPharmacy = req.user.role === 'Super Admin'
      ? (bodyPharmacyId || req.user.assignedPharmacy)
      : req.user.assignedPharmacy;
    const pharmacyId = rawPharmacy?._id ? rawPharmacy._id : rawPharmacy;

    if (!pharmacyId) {
      return res.status(400).json({ message: 'Target pharmacy branch is required for bulk import' });
    }

    const parsed = parseInventoryCSV(csvText);
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    const existingMeds = await Medicine.find({ pharmacy: pharmacyId }).lean();
    const existingBatchSet = new Set(existingMeds.map(m => `${m.name.toLowerCase()}::${m.batchNumber.toLowerCase()}`));
    const seenInFile = new Set();

    const previewRows = [];
    let validCount = 0;
    let errorCount = 0;
    let duplicateCount = 0;

    for (const row of parsed.rows) {
      const errors = [];
      if (!row.name) errors.push('Name is required');
      if (!row.batchNumber) errors.push('Batch number is required');

      const qty = Number(row.stockQuantity);
      if (row.stockQuantity === '' || !Number.isSafeInteger(qty) || qty < 0) errors.push('Invalid stock quantity (>= 0)');

      const pPrice = Number(row.purchasePrice);
      if (row.purchasePrice === '' || !Number.isFinite(pPrice) || pPrice < 0) errors.push('Invalid purchase price');

      const sPrice = Number(row.sellPrice);
      if (row.sellPrice === '' || !Number.isFinite(sPrice) || sPrice < 0) errors.push('Invalid sell price');

      const expDate = new Date(row.expiryDate);
      if (!row.expiryDate || Number.isNaN(expDate.getTime())) errors.push('Invalid expiryDate (use YYYY-MM-DD)');

      const key = `${row.name.toLowerCase()}::${row.batchNumber.toLowerCase()}`;
      let duplicateStatus = null;
      if (seenInFile.has(key)) {
        duplicateStatus = 'Duplicate in CSV';
        errors.push('Duplicate medicine + batch in CSV file');
      } else if (existingBatchSet.has(key)) {
        duplicateStatus = 'Exists in Branch';
        duplicateCount++;
      }
      seenInFile.add(key);

      if (errors.length > 0) errorCount++;
      else validCount++;

      previewRows.push({
        ...row,
        stockQuantity: !Number.isSafeInteger(qty) ? row.stockQuantity : qty,
        purchasePrice: !Number.isFinite(pPrice) ? row.purchasePrice : pPrice,
        sellPrice: !Number.isFinite(sPrice) ? row.sellPrice : sPrice,
        duplicateStatus,
        errors,
        isValid: errors.length === 0
      });
    }

    res.json({
      pharmacyId,
      totalRows: previewRows.length,
      validCount,
      errorCount,
      duplicateCount,
      rows: previewRows
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Confirm & apply validated CSV bulk import.
 * duplicateAction: 'skip' (default) | 'update'
 */
exports.executeBulkImport = async (req, res) => {
  try {
    const { csvText, pharmacyId: bodyPharmacyId, duplicateAction = 'skip' } = req.body;
    const rawPharmacy = req.user.role === 'Super Admin'
      ? (bodyPharmacyId || req.user.assignedPharmacy)
      : req.user.assignedPharmacy;
    const pharmacyId = rawPharmacy?._id ? rawPharmacy._id : rawPharmacy;

    if (!pharmacyId) {
      return res.status(400).json({ message: 'Target pharmacy branch is required for bulk import' });
    }

    const parsed = parseInventoryCSV(csvText);
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const failedRows = [];
    const seenInFile = new Set();

    for (const row of parsed.rows) {
      const qty = Number(row.stockQuantity);
      const pPrice = Number(row.purchasePrice);
      const sPrice = Number(row.sellPrice);
      const expDate = new Date(row.expiryDate);

      if (!row.name || !row.batchNumber || [row.stockQuantity, row.purchasePrice, row.sellPrice].includes('') || pPrice < 0 || sPrice < 0 || !Number.isSafeInteger(qty) || qty < 0 || !Number.isFinite(pPrice) || !Number.isFinite(sPrice) || Number.isNaN(expDate.getTime())) {
        failedRows.push({ rowNumber: row.rowNumber, name: row.name, reason: 'Validation failed' });
        continue;
      }

      const key = `${row.name.toLowerCase()}::${row.batchNumber.toLowerCase()}`;
      if (seenInFile.has(key)) {
        skippedCount++;
        continue;
      }
      seenInFile.add(key);

      const existing = await Medicine.findOne({
        pharmacy: pharmacyId,
        name: new RegExp(`^${row.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        batchNumber: new RegExp(`^${row.batchNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
      });

      if (existing) {
        if (duplicateAction === 'update') {
          existing.stockQuantity += qty;
          existing.purchasePrice = pPrice;
          existing.sellPrice = sPrice;
          existing.expiryDate = expDate;
          if (row.genericName) existing.genericName = row.genericName;
          if (row.manufacturer) existing.manufacturer = row.manufacturer;
          await existing.save();
          await reconcilePreordersForMedicine(existing._id, pharmacyId);
          updatedCount++;
        } else {
          skippedCount++;
        }
      } else {
        const created = await Medicine.create({
          name: row.name,
          genericName: row.genericName,
          batchNumber: row.batchNumber,
          stockQuantity: qty,
          purchasePrice: pPrice,
          sellPrice: sPrice,
          manufacturer: row.manufacturer,
          mfgDate: row.mfgDate && !Number.isNaN(new Date(row.mfgDate).getTime()) ? new Date(row.mfgDate) : undefined,
          expiryDate: expDate,
          requiresPrescription: row.requiresPrescription,
          sku: row.sku,
          description: row.description,
          pharmacy: pharmacyId
        });
        if (created.stockQuantity > 0) {
          await reconcilePreordersForMedicine(created._id, pharmacyId);
        }
        createdCount++;
      }
    }

    await syncInventoryAlertsForPharmacy(pharmacyId);
    await logAudit({
      req,
      action: 'BULK_IMPORT',
      resourceType: 'Medicine',
      resourceLabel: `Bulk CSV import: ${createdCount} created, ${updatedCount} updated, ${skippedCount} skipped, ${failedRows.length} failed`,
      details: { createdCount, updatedCount, skippedCount, failedCount: failedRows.length },
      pharmacy: pharmacyId
    });

    res.status(201).json({
      message: 'Bulk inventory import completed',
      createdCount,
      updatedCount,
      skippedCount,
      failedRows
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
