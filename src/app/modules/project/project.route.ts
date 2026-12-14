import { Router } from "express";

import { ProjectControllers } from "./project.controller";
import { checkAuth } from "../../middlewares/checkAuth";
import { validateRequest } from "../../middlewares/validateRequest";
import {
  createProjectValidationSchema,
  sendInvoiceValidationSchema,
  updateProjectStatusValidationSchema,
  updateProjectValidationSchema,
} from "./project.validation";
import { Role } from "../user/user.interface";

const router = Router();

router.post(
  "/create",
  checkAuth(
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.MANAGER,
  ),
  validateRequest(createProjectValidationSchema),
  ProjectControllers.createProject,
);

router.get(
  "/",
  checkAuth(
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.MANAGER,
  ),
  ProjectControllers.getProjects,
);

router.get(
  "/trash",
  checkAuth(
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.MANAGER,
  ),
  ProjectControllers.getDeletedProjects,
);

router.get(
  "/my-projects",
  checkAuth(),
  ProjectControllers.getMyAssignedProjects,
);

// Any logged-in staff member, own commissions only. Must stay above "/:id".
router.get("/my-commissions", checkAuth(), ProjectControllers.getMyCommissions);

// Any logged-in staff; the service limits non-managers to assigned projects
router.get("/:id", checkAuth(), ProjectControllers.getProjectById);

// Any logged-in staff; the service limits non-managers to assigned projects
router.patch(
  "/:id/status",
  checkAuth(),
  validateRequest(updateProjectStatusValidationSchema),
  ProjectControllers.updateProjectStatus,
);

router.patch(
  "/:id",
  checkAuth(
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.MANAGER,
  ),
  validateRequest(updateProjectValidationSchema),
  ProjectControllers.updateProject,
);

router.patch(
  "/:id/trash",
  checkAuth(
    Role.SUPER_ADMIN,
    Role.ADMIN,
  ),
  ProjectControllers.softDeleteProject,
);

router.patch(
  "/:id/restore",
  checkAuth(
    Role.SUPER_ADMIN,
    Role.ADMIN,
  ),
  ProjectControllers.restoreProject,
);

router.post(
  "/:id/send-invoice",
  checkAuth(Role.SUPER_ADMIN, Role.ADMIN), 
  validateRequest(sendInvoiceValidationSchema),
  ProjectControllers.sendProjectInvoice,
);

router.delete(
  "/:id/delete",
  checkAuth(
    Role.SUPER_ADMIN,
    Role.ADMIN,
  ),
  ProjectControllers.permanentDeleteProject,
);


export const ProjectRoutes = router;