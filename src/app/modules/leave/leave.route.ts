import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import {
  requireAnyPermission,
  requirePermission,
} from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { validateQuery } from "../../middlewares/validateQuery";
import { multerUpload } from "../../config/multer.config";
import { LeaveController, LeaveInsightsController, LeaveReportController } from "./leave.controller";
import {
  auditLogQuerySchema,
  reportExportQuerySchema,
  reportQuerySchema,
  adjustBalanceZodSchema,
  approveLeaveZodSchema,
  balanceQuerySchema,
  calendarQuerySchema,
  conflictsQuerySchema,
  runJobsZodSchema,
  createForStaffZodSchema,
  createLeaveRequestZodSchema,
  listLeaveRequestsQuerySchema,
  recommendLeaveZodSchema,
  rejectLeaveZodSchema,
  updateLeaveRequestZodSchema,
  updatePolicyZodSchema,
} from "./leave.validation";

const router = Router();

// Any authenticated user (self-service, service-level scoping); elevated
// actions below carry their own RBAC permission.
const everyone = checkAuth();

// Requesting and managing your own leave needs the self-service grant.
const mine = [everyone, requirePermission("leave:my:manage")];

// Read endpoints shared by requesters and by the people who handle requests.
const leaveAccess = [
  everyone,
  requireAnyPermission(
    "leave:my:manage",
    "leave:view:all",
    "leave:approve",
    "leave:recommend",
    "leave:update",
    "leave:create:staff",
  ),
];

/* ------------------------------- requests -------------------------------- */

// Live day count and over-balance warning for the form (nothing is saved).
router.post(
  "/requests/preview",
  ...mine,
  validateRequest(createLeaveRequestZodSchema),
  LeaveController.previewRequest,
);

router.post(
  "/requests",
  ...mine,
  validateRequest(createLeaveRequestZodSchema),
  LeaveController.createRequest,
);

// Staff see their own requests; approvers see everyone's (enforced in the service).
router.get(
  "/requests",
  ...leaveAccess,
  validateQuery(listLeaveRequestsQuerySchema),
  LeaveController.listRequests,
);

router.get("/requests/:id", ...leaveAccess, LeaveController.getRequest);

router.patch("/requests/:id/cancel", ...mine, LeaveController.cancelRequest);

router.patch(
  "/requests/:id/approve",
  everyone,
  requirePermission("leave:approve"),
  validateRequest(approveLeaveZodSchema),
  LeaveController.approveRequest,
);

router.patch(
  "/requests/:id/reject",
  everyone,
  requirePermission("leave:approve"),
  validateRequest(rejectLeaveZodSchema),
  LeaveController.rejectRequest,
);

router.post(
  "/requests/:id/recommend",
  everyone,
  requirePermission("leave:recommend"),
  validateRequest(recommendLeaveZodSchema),
  LeaveController.recommendRequest,
);

router.patch(
  "/requests/:id",
  everyone,
  requirePermission("leave:update"),
  validateRequest(updateLeaveRequestZodSchema),
  LeaveController.updateRequest,
);

router.post(
  "/admin/create-for-staff",
  everyone,
  requirePermission("leave:create:staff"),
  validateRequest(createForStaffZodSchema),
  LeaveController.createForStaff,
);

/* ------------------- calendar, conflicts, summary, jobs ------------------ */

// Everyone sees the team calendar; the service hides reasons and types from staff.
router.get(
  "/calendar",
  ...leaveAccess,
  validateQuery(calendarQuerySchema),
  LeaveInsightsController.getCalendar,
);

router.get(
  "/conflicts",
  everyone,
  requirePermission("leave:view:all"),
  validateQuery(conflictsQuerySchema),
  LeaveInsightsController.getConflicts,
);

router.get("/dashboard-summary", ...leaveAccess, LeaveInsightsController.getDashboardSummary);

router.post("/jobs/run", everyone, requirePermission("leave:jobs:run"), validateRequest(runJobsZodSchema), LeaveInsightsController.runJobs);

/* ------------------------- reports and audit log ------------------------- */

router.get("/reports", everyone, requirePermission("leave:report:view"), validateQuery(reportQuerySchema), LeaveReportController.getReport);
router.get(
  "/reports/export",
  everyone,
  requirePermission("leave:report:view"),
  validateQuery(reportExportQuerySchema),
  LeaveReportController.exportReport,
);
router.get("/audit-logs", everyone, requirePermission("leave:audit:view"), validateQuery(auditLogQuerySchema), LeaveReportController.listAuditLogs);

/* ------------------------------ attachments ------------------------------ */

router.post("/attachments", ...mine, multerUpload.single("file"), LeaveController.uploadAttachment);

/* -------------------------------- balance -------------------------------- */

router.get("/balance/me", ...mine, validateQuery(balanceQuerySchema), LeaveController.getMyBalance);

router.get(
  "/balance/:staffId",
  everyone,
  requirePermission("leave:view:all"),
  validateQuery(balanceQuerySchema),
  LeaveController.getStaffBalance,
);

router.post(
  "/balance/:staffId/adjust",
  everyone,
  requirePermission("leave:balance:update"),
  validateRequest(adjustBalanceZodSchema),
  LeaveController.adjustBalance,
);

/* --------------------------------- policy -------------------------------- */

// Read by every role: the request form needs off days and holidays for its live day count.
router.get("/policy", ...leaveAccess, LeaveController.getPolicy);
router.put("/policy", everyone, requirePermission("leave:policy:update"), validateRequest(updatePolicyZodSchema), LeaveController.updatePolicy);

export const LeaveRoutes = router;
