import { createContext, useContext } from 'react'

export const RoleContext = createContext(null)

export const roles = {
  superadmin: {
    label: 'Super Admin',
    icon: 'supervisor_account',
    name: 'System Admin',
    color: '#00288e',
  },
  owner: {
    label: 'Pharmacy Owner',
    icon: 'admin_panel_settings',
    name: 'Dr. Sarah Chen',
    color: '#872d00',
  },
  pharmacist: {
    label: 'Pharmacist',
    icon: 'medical_services',
    name: 'Dr. Alex Smith',
    color: '#006c49',
  },
  assistant: {
    label: 'Store Assistant',
    icon: 'storefront',
    name: 'Anna Kwak',
    color: '#005b8e',
  },
  customer: {
    label: 'Customer',
    icon: 'person',
    name: 'John Doe',
    color: '#1e40af',
  },
  supplier: {
    label: 'Supplier',
    icon: 'local_shipping',
    name: 'MediSupply Ltd.',
    color: '#611e00',
  },
  rider: { label: 'Delivery Rider', icon: 'two_wheeler', name: 'Delivery Rider', color: '#005b8e' },
  doctor: {
    label: 'Doctor',
    icon: 'medical_information',
    name: 'Chamber Doctor',
    color: '#0f766e',
  },
}

export function normalizeRole(raw) {
  if (!raw) return 'customer'
  const lower = String(raw).toLowerCase()
  if (lower.includes('owner')) return 'owner'
  if (lower.includes('pharmacist')) return 'pharmacist'
  if (lower.includes('assistant')) return 'assistant'
  if (lower.includes('admin')) return 'superadmin'
  if (lower.includes('supplier')) return 'supplier'
  if (lower.includes('rider')) return 'rider'
  if (lower.includes('doctor')) return 'doctor'
  if (lower.includes('customer')) return 'customer'
  return lower
}

export function useRole() {
  return useContext(RoleContext)
}
