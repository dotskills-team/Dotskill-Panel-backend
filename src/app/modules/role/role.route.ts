import { Router } from "express";

import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { RoleControllers } from "./role.controller";
import {
  createRoleValidationSchema,
  updateRoleValidationSchema,
} from "./role.validation";

const router = Router();

// /options and /catalog must be declared before any "/:id" style route.
router.get("/options", checkAuth(), RoleControllers.listRoleOptions);
router.get(
  "/catalog",
  checkAuth(),
  requirePermission("role:view"),
  RoleControllers.getCatalog,
);
router.get(
  "/",
  checkAuth(),
  requirePermission("role:view"),
  RoleControllers.listRoles,
);
router.post(
  "/",
  checkAuth(),
  requirePermission("role:create"),
  validateRequest(createRoleValidationSchema),
  RoleControllers.createRole,
);
router.patch(
  "/:id",
  checkAuth(),
  requirePermission("role:update"),
  validateRequest(updateRoleValidationSchema),
  RoleControllers.updateRole,
);
router.delete(
  "/:id",
  checkAuth(),
  requirePermission("role:delete"),
  RoleControllers.deleteRole,
);

export const RoleRoutes = router;
