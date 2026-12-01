import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'

// PUBLIC
import RoomCatalogPage from '../pages/public/room-catalog-page'
import RoomDetailPage from '../pages/public/room-detail-page'

// AUTH
import LoginPage from '../pages/auth/login-page'

// OWNER
import DashboardPage from '../pages/owner/dashboard-page'
import BranchesPage from '../pages/owner/branches-page'
import ResidentsPage from '../pages/owner/residents-page'
import BookingsPage from '../pages/owner/bookings-page'
import PaymentVerificationPage from '../pages/owner/payment-verification-page'
import ReceiptsPage from '../pages/owner/receipts-page'
import FacilitiesPage from '../pages/owner/facilities-page'
import ExpensesPage from '../pages/owner/expenses-page'
import FinanceReportPage from '../pages/owner/finance-report-page'
import ArrearsPage from '../pages/owner/arrears-page'
import ContinuationsPage from '../pages/owner/continuations-page'
import SettingsPage from '../pages/owner/settings-page'
import OwnerComplaintsPage from '../pages/owner/complaints-page'
import RoomPhotosPage from '../pages/owner/room-photos-page'
import SecurityActivityPage from '../pages/owner/security-activity-page'
import RegulationsPage from '../pages/owner/regulations-page'
import ViolationsPage from '../pages/owner/violations-page'
import OwnersPage from '../pages/owner/owners-page'

// RESIDENT
import PaymentPage from '../pages/resident/payment-page'
import PaymentProofPage from '../pages/resident/payment-proof-page'
import PortalPage from '../pages/resident/portal-page'
import RoomInfoPage from '../pages/resident/room-info-page'
import ResidentComplaintsPage from '../pages/resident/complaints-page'
import ResidentRegulationsViolationsPage from '../pages/resident/regulations-violations-page'

function AppRouter() {
    return (
        <BrowserRouter>
            <Routes>
                {/* PUBLIC */}
                <Route path="/kamar" element={<RoomCatalogPage />} />
                <Route path="/kamar/:id" element={<RoomDetailPage />} />

                {/* AUTH */}
                <Route path="/" element={<Navigate to="/login" replace />} />
                <Route path="/login" element={<LoginPage />} />

                {/* OWNER */}
                <Route path="/owner/dashboard" element={<DashboardPage />} />
                <Route path="/owner/branches" element={<BranchesPage />} />
                <Route path="/owner/rooms/:id/photos" element={<RoomPhotosPage />} />
                <Route path="/owner/residents" element={<ResidentsPage />} />
                <Route path="/owner/bookings" element={<BookingsPage />} />
                <Route path="/owner/payments/verification" element={<PaymentVerificationPage />} />
                <Route path="/owner/receipts" element={<ReceiptsPage />} />
                <Route path="/owner/facilities" element={<FacilitiesPage />} />
                <Route path="/owner/rooms/:id/maintenance" element={<FacilitiesPage />} />
                <Route path="/owner/expenses" element={<ExpensesPage />} />
                <Route path="/owner/reports/finance" element={<FinanceReportPage />} />
                <Route path="/owner/arrears" element={<ArrearsPage />} />
                <Route path="/owner/continuations" element={<ContinuationsPage />} />
                <Route path="/owner/settings" element={<SettingsPage />} />
                <Route path="/owner/complaints" element={<OwnerComplaintsPage />} />
                <Route path="/owner/regulations" element={<RegulationsPage />} />
                <Route path="/owner/violations" element={<ViolationsPage />} />
                <Route path="/owner/owners" element={<OwnersPage />} />
                <Route path="/owner/security-activity" element={<SecurityActivityPage />} />

                {/* RESIDENT */}
                <Route path="/resident/payment" element={<PaymentPage />} />
                <Route path="/resident/payment/proof" element={<PaymentProofPage />} />
                <Route path="/resident/portal" element={<PortalPage />} />
                <Route path="/resident/room-info" element={<RoomInfoPage />} />
                <Route path="/resident/facilities" element={<RoomInfoPage />} />
                <Route path="/resident/complaints" element={<ResidentComplaintsPage />} />
                <Route path="/resident/regulations" element={<ResidentRegulationsViolationsPage />} />

                {/* 404 */}
                <Route path="*" element={<h1>404 - Halaman Tidak Ditemukan</h1>} />
            </Routes>
        </BrowserRouter>
    )
}

export default AppRouter
