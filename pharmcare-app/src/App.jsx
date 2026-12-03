import { lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AppLayout from './components/AppLayout'
import ProtectedRoute from './components/ProtectedRoute'

import { RoleProvider } from './context/RoleProvider'
import { CartProvider } from './context/CartProvider'

// Public
import Login from './pages/Login'

// Customer
const Accounts = lazy(() => import('./pages/Accounts'))
const CustomerSupport = lazy(() => import('./pages/CustomerSupport'))
const Deliveries = lazy(() => import('./pages/Deliveries'))
const Home = lazy(() => import('./pages/Home'))
const MedicineSearch = lazy(() => import('./pages/MedicineSearch'))
const ProductCatalogue = lazy(() => import('./pages/ProductCatalogue'))
const Checkout = lazy(() => import('./pages/Checkout'))
const OrderTracking = lazy(() => import('./pages/OrderTracking'))
const CustomerProfile = lazy(() => import('./pages/CustomerProfile'))
const RefillReminders = lazy(() => import('./pages/RefillReminders'))
const CustomerSubscription = lazy(() => import('./pages/CustomerSubscription'))
const DoctorDirectory = lazy(() => import('./pages/DoctorDirectory'))
const DoctorAppointments = lazy(() => import('./pages/DoctorAppointments'))
const Preorders = lazy(() => import('./pages/Preorders'))

// Shared
const Notifications = lazy(() => import('./pages/Notifications'))
const ClinicalInteractions = lazy(() => import('./pages/ClinicalInteractions'))

// Doctor
const DoctorDashboard = lazy(() => import('./pages/DoctorDashboard'))

// Staff
const FulfillmentStatus = lazy(() => import('./pages/FulfillmentStatus'))
const PrescriptionQueue = lazy(() => import('./pages/PrescriptionQueue'))
const PrescriptionVerification = lazy(() => import('./pages/PrescriptionVerification'))

// Pharmacy Admin
const Inventory = lazy(() => import('./pages/Inventory'))
const InventoryReports = lazy(() => import('./pages/InventoryReports'))
const POSBilling = lazy(() => import('./pages/POSBilling'))
const SalesAnalytics = lazy(() => import('./pages/SalesAnalytics'))
const SmartInsights = lazy(() => import('./pages/SmartInsights'))
const StaffManagement = lazy(() => import('./pages/StaffManagement'))
const SupplierManagement = lazy(() => import('./pages/SupplierManagement'))
const PharmacyAdminDashboard = lazy(() => import('./pages/PharmacyAdminDashboard'))
const ChamberManagement = lazy(() => import('./pages/ChamberManagement'))
const AdvertisingDashboard = lazy(() => import('./pages/AdvertisingDashboard'))
const PharmacySubscriptions = lazy(() => import('./pages/PharmacySubscriptions'))

// Supplier
const SupplierDashboard = lazy(() => import('./pages/SupplierDashboard'))
const SupplierPurchaseOrders = lazy(() => import('./pages/SupplierPurchaseOrders'))

// Super Admin
const SuperAdminDashboard = lazy(() => import('./pages/SuperAdminDashboard'))
const UserManagement = lazy(() => import('./pages/UserManagement'))
const PharmacyManagement = lazy(() => import('./pages/PharmacyManagement'))
const SystemAuditLog = lazy(() => import('./pages/SystemAuditLog'))
const SuperAdminSubscriptions = lazy(() => import('./pages/SuperAdminSubscriptions'))
const SuperAdminAdvertising = lazy(() => import('./pages/SuperAdminAdvertising'))
const SuperAdminDoctors = lazy(() => import('./pages/SuperAdminDoctors'))


export default function App() {
  return (
    <RoleProvider>
      <CartProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Login />} />
            <Route element={<AppLayout />}>
              <Route element={<ProtectedRoute allowedRoles={['rider', 'owner', 'pharmacist', 'assistant', 'superadmin']} />}>
                <Route path="/deliveries" element={<Deliveries />} />
              </Route>
              {/* Shared (All authenticated roles) */}
              <Route element={<ProtectedRoute allowedRoles={['customer', 'pharmacist', 'assistant', 'owner', 'superadmin', 'supplier', 'doctor', 'rider']} />}>
                <Route path="/notifications" element={<Notifications />} />
              </Route>

              {/* Shared (Customer + Staff) */}
              <Route element={<ProtectedRoute allowedRoles={['customer', 'pharmacist', 'assistant', 'owner', 'superadmin']} />}>
                <Route path="/search" element={<MedicineSearch />} />
                <Route path="/preorders" element={<Preorders />} />
              </Route>

              {/* Clinical Safety Library */}
              <Route element={<ProtectedRoute allowedRoles={['pharmacist', 'owner', 'superadmin']} />}>
                <Route path="/clinical" element={<ClinicalInteractions />} />
              </Route>

              {/* Customer */}
              <Route element={<ProtectedRoute allowedRoles={['customer', 'superadmin']} />}>
                <Route path="/home" element={<Home />} />
                <Route path="/catalogue" element={<ProductCatalogue />} />
                <Route path="/support" element={<CustomerSupport />} />
                <Route path="/checkout" element={<Checkout />} />
                <Route path="/orders" element={<OrderTracking />} />
                <Route path="/profile" element={<CustomerProfile />} />
                <Route path="/refills" element={<RefillReminders />} />
                <Route path="/subscription" element={<CustomerSubscription />} />
                <Route path="/doctors" element={<DoctorDirectory />} />
                <Route path="/appointments" element={<DoctorAppointments />} />
              </Route>

              {/* Doctor & Chamber Schedule Queue */}
              <Route element={<ProtectedRoute allowedRoles={['doctor', 'superadmin']} />}>
                <Route path="/doctor/dashboard" element={<DoctorDashboard />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={['doctor', 'owner', 'assistant', 'pharmacist', 'superadmin']} />}>
                <Route path="/doctor/schedule" element={<DoctorDashboard />} />
              </Route>

              {/* Staff (Fulfillment) */}
              <Route element={<ProtectedRoute allowedRoles={['pharmacist', 'assistant', 'owner', 'superadmin']} />}>
                <Route path="/fulfillment" element={<FulfillmentStatus />} />
              </Route>

              {/* Pharmacist & Owner */}
              <Route element={<ProtectedRoute allowedRoles={['pharmacist', 'owner', 'superadmin']} />}>
                <Route path="/prescriptions" element={<PrescriptionQueue />} />
                <Route path="/prescriptions/:id" element={<PrescriptionVerification />} />
              </Route>

              {/* Pharmacy Admin & Authorized Staff */}
              <Route element={<ProtectedRoute allowedRoles={['owner', 'assistant', 'pharmacist', 'superadmin']} />}>
                <Route path="/admin" element={<PharmacyAdminDashboard />} />
                <Route path="/inventory" element={<Inventory />} />
                <Route path="/inventory/reports" element={<InventoryReports />} />
                <Route path="/pos" element={<POSBilling />} />
                <Route path="/analytics" element={<SalesAnalytics />} />
                <Route path="/staff" element={<StaffManagement />} />
                <Route path="/suppliers" element={<SupplierManagement />} />
              </Route>

              {/* Pharmacy Owner Growth & Chambers */}
              <Route element={<ProtectedRoute allowedRoles={['owner', 'superadmin']} />}>
                <Route path="/accounts" element={<Accounts />} />
                <Route path="/chamber-doctors" element={<ChamberManagement />} />
                <Route path="/advertising" element={<AdvertisingDashboard />} />
                <Route path="/pharmacy-subscription" element={<PharmacySubscriptions />} />
              </Route>

              {/* AI Smart Insights */}
              <Route element={<ProtectedRoute allowedRoles={['owner', 'pharmacist', 'superadmin']} />}>
                <Route path="/smart-insights" element={<SmartInsights />} />
              </Route>

              {/* Supplier */}
              <Route element={<ProtectedRoute allowedRoles={['supplier', 'superadmin']} />}>
                <Route path="/supplier/dashboard" element={<SupplierDashboard />} />
                <Route path="/supplier/orders" element={<SupplierPurchaseOrders />} />
              </Route>

              {/* Super Admin */}
              <Route element={<ProtectedRoute allowedRoles={['superadmin']} />}>
                <Route path="/superadmin" element={<SuperAdminDashboard />} />
                <Route path="/superadmin/users" element={<UserManagement />} />
                <Route path="/superadmin/pharmacies" element={<PharmacyManagement />} />
                <Route path="/superadmin/subscriptions" element={<SuperAdminSubscriptions />} />
                <Route path="/superadmin/advertising" element={<SuperAdminAdvertising />} />
                <Route path="/superadmin/doctors" element={<SuperAdminDoctors />} />
                <Route path="/superadmin/audit" element={<SystemAuditLog />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </CartProvider>
    </RoleProvider>
  )
}
