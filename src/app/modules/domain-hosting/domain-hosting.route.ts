import { Router } from "express";

import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import {
  TargetType,
} from "./domain-hosting.constant";
import {
  addLogZodSchema,
  createDomainZodSchema,
  createHostingZodSchema,
  renewZodSchema,
  updateDomainZodSchema,
  updateHostingZodSchema,
} from "./domain-hosting.validation";
import { DomainHostingController, setTargetType } from "./domain-hosting.controller";

const router = Router();

// Route guards — permissions come from the RBAC Role documents (seeded from
// reference/rbac-mapping.md): READ = domain-hosting:view, WRITE split into
// create/update/delete, credentials = domain-hosting:reveal.
const canRead = checkAuth();
const readPermission = requirePermission("domain-hosting:view");
const revealPermission = requirePermission("domain-hosting:reveal");

/**
 * Registers the CRUD, renewal, log and reveal routes for one target type.
 * Domains and hosting share the same handlers; setTargetType() tells them which
 * collection to use.
 */
const registerTargetRoutes = (
  base: string,
  type: TargetType,
  createSchema: typeof createDomainZodSchema | typeof createHostingZodSchema,
  updateSchema: typeof updateDomainZodSchema | typeof updateHostingZodSchema,
  createHandler: typeof DomainHostingController.createDomain,
  updateHandler: typeof DomainHostingController.updateDomain,
) => {
  router.get(base, canRead, readPermission, setTargetType(type), DomainHostingController.listTargets);

  router.post(base, checkAuth(), requirePermission("domain-hosting:create"), validateRequest(createSchema), createHandler);

  router.get(`${base}/:id`, canRead, readPermission, setTargetType(type), DomainHostingController.getTarget);

  router.patch(`${base}/:id`, checkAuth(), requirePermission("domain-hosting:update"), validateRequest(updateSchema), updateHandler);

  router.delete(`${base}/:id`, checkAuth(), requirePermission("domain-hosting:delete"), setTargetType(type), DomainHostingController.deleteTarget);

  router.post(
    `${base}/:id/renew`,
    checkAuth(),
    requirePermission("domain-hosting:update"),
    setTargetType(type),
    validateRequest(renewZodSchema),
    DomainHostingController.renewTarget,
  );

  router.get(`${base}/:id/logs`, canRead, readPermission, setTargetType(type), DomainHostingController.getLogs);

  router.post(
    `${base}/:id/logs`,
    checkAuth(),
    requirePermission("domain-hosting:create"),
    setTargetType(type),
    validateRequest(addLogZodSchema),
    DomainHostingController.addLog,
  );

  router.post(
    `${base}/:id/reveal-credential`,
    checkAuth(),
    revealPermission,
    setTargetType(type),
    DomainHostingController.revealCredential,
  );
};

// Overview
router.get("/dashboard-summary", canRead, readPermission, DomainHostingController.getDashboardSummary);

// In-app reminders
router.get("/notifications", canRead, readPermission, DomainHostingController.getNotifications);
router.patch("/notifications/:id/read", canRead, readPermission, DomainHostingController.markNotificationRead);

// Manual trigger of the daily job, for external schedulers (e.g. Vercel cron)
router.post("/run-reminders", checkAuth(), requirePermission("domain-hosting:reminders:run"), DomainHostingController.runReminders);

// Domains and hosting
registerTargetRoutes(
  "/domains",
  TargetType.DOMAIN,
  createDomainZodSchema,
  updateDomainZodSchema,
  DomainHostingController.createDomain,
  DomainHostingController.updateDomain,
);

registerTargetRoutes(
  "/hosting",
  TargetType.HOSTING,
  createHostingZodSchema,
  updateHostingZodSchema,
  DomainHostingController.createHosting,
  DomainHostingController.updateHosting,
);

export const DomainHostingRoutes = router;
