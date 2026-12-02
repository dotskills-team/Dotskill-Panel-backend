import { Router } from "express";

import { ProjectControllers } from "./project.controller";
import { checkAuth } from "../../middlewares/checkAuth";
import { validateRequest } from "../../middlewares/validateRequest";
import {
  createProjectValidationSchema,
  sendInvoiceValidationSchema,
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
  checkAuth(Role.DEVELOPER),
  ProjectControllers.getMyAssignedProjects,
);

// Any logged-in staff member, own commissions only. Must stay above "/:id".
router.get("/my-commissions", checkAuth(), ProjectControllers.getMyCommissions);

router.get(
  "/:id",
  checkAuth(
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.MANAGER,
    Role.DEVELOPER,
  ),
  ProjectControllers.getProjectById,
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

router.get(
  "/my-projects",
  checkAuth(Role.DEVELOPER, Role.MANAGER),
  ProjectControllers.getMyAssignedProjects,
);


export const ProjectRoutes = router;