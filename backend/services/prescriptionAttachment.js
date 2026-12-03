const path = require('node:path');
const fs = require('node:fs/promises');

const uploadRoot = path.resolve(__dirname, '../uploads');
const mimeByExtension = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf' };

function uploadedPrescription(req) {
  if (req.file?.buffer) return 'data:' + req.file.mimetype + ';base64,' + req.file.buffer.toString('base64');
  const image = req.body.prescriptionImage;
  if (!image) return null;
  if (typeof image === 'string' && /^data:(?:image\/(?:jpeg|jpg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/]+=*$/i.test(image)) return image;
  throw Object.assign(new Error('Attach a prescription image or PDF.'), { status: 400 });
}

// Resolve older disk uploads only after the enclosing record has passed its access checks.
async function withPrivateAttachment(document) {
  const image = document.prescriptionImage;
  if (!image || /^(?:data:|https?:\/\/)/i.test(image)) return document;
  const normalized = image.replace(/\\/g, '/').replace(/^(?:backend\/)?uploads\//, '');
  const filename = path.resolve(uploadRoot, normalized);
  const mime = mimeByExtension[path.extname(filename).toLowerCase()];
  const record = document.toObject();
  record.prescriptionImage = null;
  if (mime && path.dirname(filename) === uploadRoot) {
    try {
      record.prescriptionImage = 'data:' + mime + ';base64,' + (await fs.readFile(filename)).toString('base64');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return record;
}

module.exports = { uploadedPrescription, withPrivateAttachment };
