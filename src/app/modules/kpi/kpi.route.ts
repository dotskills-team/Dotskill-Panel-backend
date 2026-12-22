import { Router } from "express";
import type { AnyZodObject } from "zod";

import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";

import { KpiControllers } from "./kpi.controller";
import {
  createKpiValidationSchema,
  updateKpiStatusValidationSchema,
  updateKpiValidationSchema,
} from "./kpi.validation";

const router = Router();

// The service enforces the finer rules (team KPI, drafts, ownership).
const auth = checkAuth();

// Fixed paths first, so they are not read as "/:id"
router.get(
  "/me",
  auth,
  requirePermission("kpi:view"),
  KpiControllers.getMyKpis,
);

// Progress: targets next to automatic achievements
router.get(
  "/me/progress",
  auth,
  requirePermission("kpi:my:progress"),
  KpiControllers.getMyProgress,
);

router.get(
  "/progress/projects",
  auth,
  requirePermission("kpi:team:context"),
  KpiControllers.getProgressProjects,
);

router.get(
  "/progress",
  auth,
  requirePermission("kpi:team:view"),
  KpiControllers.getProgress,
);

router.get(
  "/team/context",
  auth,
  requirePermission("kpi:team:context"),
  KpiControllers.getTeamContext,
);

router.get(
  "/team-members",
  auth,
  requirePermission("kpi:team:view"),
  KpiControllers.getTeamMembers,
);

router.post(
  "/",
  auth,
  requirePermission("kpi:create"),
  validateRequest(createKpiValidationSchema as unknown as AnyZodObject),
  KpiControllers.createKpi,
);

router.get(
  "/",
  auth,
  requirePermission("kpi:view"),
  KpiControllers.getKpis,
);

router.patch(
  "/:id/status",
  auth,
  requirePermission("kpi:update"),
  validateRequest(updateKpiStatusValidationSchema as unknown as AnyZodObject),
  KpiControllers.updateKpiStatus,
);

// Editing and deleting a KPI is admin-only; the lead can only create (and activate/close)
router.patch(
  "/:id",
  auth,
  requirePermission("kpi:manage"),
  validateRequest(updateKpiValidationSchema as unknown as AnyZodObject),
  KpiControllers.updateKpi,
);

router.delete(
  "/:id",
  auth,
  requirePermission("kpi:manage"),
  KpiControllers.deleteKpi,
);

export const KpiRoutes = router;
