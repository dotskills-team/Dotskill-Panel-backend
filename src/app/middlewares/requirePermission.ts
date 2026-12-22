import httpStatus from "http-status-codes";
import { NextFunction, Request, Response } from "express";

import AppError from "../errorHelpers/appError";
import { Role as RoleEnum } from "../modules/user/user.interface";
import { isValidPermission } from "../modules/role/permission.catalog";
import { getPermissionsForRole } from "../utils/permissions";

/**
 * Route-level permission guard. MUST run after `checkAuth()` (reads
 * `req.user.role`, which checkAuth resolves from the DB — so role changes
 * take effect immediately, not when the JWT expires).
 *
 *   router.post("/", checkAuth(), requirePermission("lead:create"), handler)
 *
 * SUPER_ADMIN bypasses every permission check by design.
 */
export const requirePermission =
  (permission: string) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Fail loudly on a typo/misconfigured route instead of silently 403ing
      // everyone — this is a server bug, not a user error.
      if (!isValidPermission(permission)) {
        throw new AppError(
          httpStatus.INTERNAL_SERVER_ERROR,
          `Route is configured with unknown permission "${permission}".`,
        );
      }

      const role = req.user?.role;
      if (!role) {
        throw new AppError(
          httpStatus.UNAUTHORIZED,
          "Authentication token is required.",
        );
      }

      if (role === RoleEnum.SUPER_ADMIN) return next();

      const permissions = await getPermissionsForRole(role);
      if (!permissions.includes(permission)) {
        throw new AppError(
          httpStatus.FORBIDDEN,
          "You do not have permission to access this resource.",
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };

/**
 * Passes when the role holds AT LEAST ONE of the permissions. For endpoints
 * shared by self-service users and by managers (e.g. the leave list is used
 * by whoever requests leave and by whoever approves it). SUPER_ADMIN bypasses.
 */
export const requireAnyPermission =
  (...required: string[]) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const unknown = required.filter((p) => !isValidPermission(p));
      if (unknown.length > 0) {
        throw new AppError(
          httpStatus.INTERNAL_SERVER_ERROR,
          `Route is configured with unknown permission(s) "${unknown.join(", ")}".`,
        );
      }

      const role = req.user?.role;
      if (!role) {
        throw new AppError(
          httpStatus.UNAUTHORIZED,
          "Authentication token is required.",
        );
      }

      if (role === RoleEnum.SUPER_ADMIN) return next();

      const permissions = await getPermissionsForRole(role);
      if (!required.some((p) => permissions.includes(p))) {
        throw new AppError(
          httpStatus.FORBIDDEN,
          "You do not have permission to access this resource.",
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };
