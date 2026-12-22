import { Router } from "express";

import { UserControllers } from "./user.controller";
import { validateRequest } from "../../middlewares/validateRequest";
import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";

import { imageUpload } from "../../config/multer.config";

import {
  createUserValidationSchema,
  updateUserValidationSchema,
  updateProfileValidationSchema,
  updateRoleValidationSchema,
  updateStatusValidationSchema,
  changePasswordValidationSchema,
} from "./user.validation";
import type { AnyZodObject } from "zod";

const router = Router();

router.get("/me", checkAuth(), UserControllers.getMe);

router.patch(
  "/me",
  checkAuth(),
  imageUpload.single("avatar"),
  validateRequest(updateProfileValidationSchema),
  UserControllers.updateProfile,
);

router.patch(
  "/change-password",
  checkAuth(),
  validateRequest(changePasswordValidationSchema as unknown as AnyZodObject),
  UserControllers.changePassword,
);

router.post(
  "/create",
  checkAuth(),
  requirePermission("user:create"),
  validateRequest(createUserValidationSchema),
  UserControllers.createUser,
);

router.get(
  "/",
  checkAuth(),
  requirePermission("user:view"),
  UserControllers.getUsers,
);

router.get(
  "/trash",
  checkAuth(),
  requirePermission("user:trash:view"),
  UserControllers.getDeletedUsers,
);

router.get(
  "/:id",
  checkAuth(),
  requirePermission("user:view"),
  UserControllers.getUserById,
);

router.patch(
  "/:id",
  checkAuth(),
  requirePermission("user:update"),
  validateRequest(updateUserValidationSchema),
  UserControllers.updateUser,
);

router.patch(
  "/:id/role",
  checkAuth(),
  requirePermission("user:role:update"),
  validateRequest(updateRoleValidationSchema),
  UserControllers.updateUserRole,
);

router.patch(
  "/:id/status",
  checkAuth(),
  requirePermission("user:status:update"),
  validateRequest(updateStatusValidationSchema),
  UserControllers.updateUserStatus,
);

router.patch(
  "/:id/soft-delete",
  checkAuth(),
  requirePermission("user:delete"),
  UserControllers.softDeleteUser,
);

router.patch(
  "/:id/restore",
  checkAuth(),
  requirePermission("user:restore"),
  UserControllers.restoreUser,
);

router.delete(
  "/:id/permanent",
  checkAuth(),
  requirePermission("user:delete:permanent"),
  UserControllers.permanentlyDeleteUser,
);

export const UserRoutes = router;
