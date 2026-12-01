
import { Router } from 'express';
import authRoutes from '../modules/auth/auth.routes';
import authSessionsRoutes from '../modules/authSessions/authSessions.routes';
import auditLogsRoutes from '../modules/auditLogs/auditLogs.routes';
import branchesRoutes from '../modules/branches/branches.routes';
import roomsRoutes from '../modules/rooms/rooms.routes';
import servicesRoutes from '../modules/rooms/services.routes';
import residentsRoutes from '../modules/residents/residents.routes';
import bookingsRoutes from '../modules/bookings/bookings.routes';
import invoicesRoutes from '../modules/invoices/invoices.routes';
import paymentsRoutes from '../modules/payments/payments.routes';
import receiptsRoutes from '../modules/receipts/receipts.routes';
import continuationsRoutes from '../modules/continuations/continuations.routes';
import arrearsRoutes from '../modules/arrears/arrears.routes';
import expensesRoutes from '../modules/expenses/expenses.routes';
import reportsRoutes from '../modules/reports/reports.routes';
import settingsRoutes from '../modules/settings/settings.routes';
import residentPortalRoutes from '../modules/residentPortal/residentPortal.routes';
import dashboardRoutes from '../modules/dashboard/dashboard.routes';
import complaintsRoutes from '../modules/complaints/complaints.routes';
import publicCatalogRoutes from '../modules/publicCatalog/publicCatalog.routes';
import regulationsRoutes from '../modules/regulations/regulations.routes';
import violationsRoutes from '../modules/violations/violations.routes';
import ownersRoutes from '../modules/owners/owners.routes';

const router = Router();

// Mounting rute-rute REST API v1
router.use('/auth', authRoutes);
router.use('/auth-sessions', authSessionsRoutes);
router.use('/audit-logs', auditLogsRoutes);
router.use('/branches', branchesRoutes);
router.use('/rooms', roomsRoutes);
router.use('/services', servicesRoutes);
router.use('/residents', residentsRoutes);
router.use('/bookings', bookingsRoutes);
router.use('/invoices', invoicesRoutes);
router.use('/payments', paymentsRoutes);
router.use('/receipts', receiptsRoutes);
router.use('/continuations', continuationsRoutes);
router.use('/arrears', arrearsRoutes);
router.use('/expenses', expensesRoutes);
router.use('/reports', reportsRoutes);
router.use('/settings', settingsRoutes);
router.use('/resident-portal/me', residentPortalRoutes);
router.use('/dashboard', dashboardRoutes);

// Modul Ekstensi PRD Bab 12 & 13
router.use('/complaints', complaintsRoutes);
router.use('/public', publicCatalogRoutes);

// Modul Terpadu SMBD (Regulasi Global, Pelanggaran & Denda, Manajemen Akun Owner)
router.use('/regulations', regulationsRoutes);
router.use('/violations', violationsRoutes);
router.use('/owners', ownersRoutes);

export default router;
