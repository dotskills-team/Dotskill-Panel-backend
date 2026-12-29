import { Router } from "express";

import { ProjectControllers } from "./project.controller";
import { checkAuth } from "../../middlewares/checkAuth";
import {
  requireAnyPermission,
  requirePermission,
} from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import {
  createProjectValidationSchema,
  sendInvoiceValidationSchema,
  updateProjectStatusValidationSchema,
  updateProjectValidationSchema,
} from "./project.validation";

const router = Router();

router.post(
  "/create",
  checkAuth(),
  requirePermission("project:create"),
  validateRequest(createProjectValidationSchema),
  ProjectControllers.createProject,
);

router.get(
  "/",
  checkAuth(),
  requirePermission("project:view"),
  ProjectControllers.getProjects,
);

router.get(
  "/trash",
  checkAuth(),
  requirePermission("project:trash:view"),
  ProjectControllers.getDeletedProjects,
);

router.get(
  "/my-projects",
  checkAuth(),
  requirePermission("project:my:view"),
  ProjectControllers.getMyAssignedProjects,
);

// Any logged-in staff member, own commissions only. Must stay above "/:id".
router.get(
  "/my-commissions",
  checkAuth(),
  requirePermission("commission:my:view"),
  ProjectControllers.getMyCommissions,
);

// Assigned staff (project:my:view) and project managers (project:view); the
// service limits everyone else to assigned projects.
router.get(
  "/:id",
  checkAuth(),
  requireAnyPermission("project:my:view", "project:view"),
  ProjectControllers.getProjectById,
);

// Assigned staff and project editors; the service limits non-managers to assigned projects.
router.patch(
  "/:id/status",
  checkAuth(),
  requireAnyPermission("project:my:view", "project:update"),
  validateRequest(updateProjectStatusValidationSchema),
  ProjectControllers.updateProjectStatus,
);

router.patch(
  "/:id",
  checkAuth(),
  requirePermission("project:update"),
  validateRequest(updateProjectValidationSchema),
  ProjectControllers.updateProject,
);

router.patch(
  "/:id/trash",
  checkAuth(),
  requirePermission("project:delete"),
  ProjectControllers.softDeleteProject,
);

router.patch(
  "/:id/restore",
  checkAuth(),
  requirePermission("project:restore"),
  ProjectControllers.restoreProject,
);

router.post(
  "/:id/send-invoice",
  checkAuth(),
  requirePermission("project:invoice:send"),
  validateRequest(sendInvoiceValidationSchema),
  ProjectControllers.sendProjectInvoice,
);

// Same rights as removing the payment line in the project form.
router.delete(
  "/:id/payments/:paymentId",
  checkAuth(),
  requirePermission("project:update"),
  requirePermission("project:value:view"),
  ProjectControllers.deleteProjectPayment,
);

router.delete(
  "/:id/delete",
  checkAuth(),
  requirePermission("project:delete:permanent"),
  ProjectControllers.permanentDeleteProject,
);


export const ProjectRoutes = router;