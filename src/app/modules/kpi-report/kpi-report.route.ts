import { Router } from "express";
import type { AnyZodObject } from "zod";

import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";

import { KpiReportControllers } from "./kpi-report.controller";
import {
  reportContentSchema,
  returnReportValidationSchema,
} from "./kpi-report.validation";

const router = Router();

// The service enforces ownership and the lead/admin review rules.
const auth = checkAuth();

// Owner: a report exists only for the caller's own active or closed KPI
router.get("/me", auth, requirePermission("kpi-report:my:view"), KpiReportControllers.getMyReport);

router.put(
  "/me/:month",
  auth,
  requirePermission("kpi-report:my:update"),
  validateRequest(reportContentSchema as unknown as AnyZodObject),
  KpiReportControllers.saveDraft,
);

router.post(
  "/me/:month/submit",
  auth,
  requirePermission("kpi-report:my:update"),
  KpiReportControllers.submitReport,
);

// Fixed paths before the "/:id/..." routes
router.get("/summary", auth, requirePermission("kpi-report:view"), KpiReportControllers.getSummary);

router.get("/", auth, requirePermission("kpi-report:view"), KpiReportControllers.getReports);

router.post(
  "/:id/review",
  auth,
  requirePermission("kpi-report:review"),
  KpiReportControllers.reviewReport,
);

router.post(
  "/:id/return",
  auth,
  requirePermission("kpi-report:review"),
  validateRequest(returnReportValidationSchema as unknown as AnyZodObject),
  KpiReportControllers.returnReport,
);

export const KpiReportRoutes = router;
