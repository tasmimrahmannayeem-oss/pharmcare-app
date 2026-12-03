export default function PrescriptionAttachment({ source }) {
  if (!source) return null
  if (/^data:application\/pdf;base64,/i.test(source)) {
    return <a className="btn btn-secondary btn-sm" href={source} download="prescription.pdf">Download prescription PDF</a>
  }
  if (/^https?:\/\//i.test(source)) {
    return <a className="btn btn-secondary btn-sm" href={source} target="_blank" rel="noopener noreferrer">Open prescription attachment</a>
  }
  if (/^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(source)) {
    return <img src={source} alt="Uploaded prescription" style={{ width: '100%', maxHeight: 380, objectFit: 'contain' }} />
  }
  return <p>Prescription attachment unavailable.</p>
}
