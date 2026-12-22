import httpStatus from "http-status-codes";

import AppError from "../../errorHelpers/appError";
import { RoleModel } from "./role.model";
import { IRole } from "./role.interface";
import { User } from "../user/user.model";
import {
  ALL_PERMISSIONS,
  invalidPermissions,
  SELF_SERVICE_PERMISSIONS,
} from "./permission.catalog";
import { invalidateRoleCache, hasPermission } from "../../utils/permissions";
import { Role as RoleEnum } from "../user/user.interface";

export interface RoleActor {
  /** role name and permission snapshot of the caller (from checkAuth) */
  role?: string;
  permissions?: string[];
  userId: string;
}

const assertPermissionsValid = (permissions: string[]) => {
  const invalid = invalidPermissions(permissions);
  if (invalid.length > 0) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Unknown permission(s): ${invalid.join(", ")}`,
    );
  }
};

/**
 * Escalation guard. Role management can be delegated (`role:create/update`),
 * so a delegate must not be able to hand out power they do not hold
 * themselves: every permission they ADD has to be one they have. SUPER_ADMIN
 * is unrestricted. `already` are permissions the role holds before the change.
 */
const assertCanGrant = (
  actor: RoleActor,
  requested: string[],
  already: string[] = [],
) => {
  if (actor.role === RoleEnum.SUPER_ADMIN) return;

  const added = requested.filter((p) => !already.includes(p));
  const notHeld = added.filter((p) => !hasPermission(actor, p));
  if (notHeld.length > 0) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      `You cannot grant permissions you do not hold: ${notHeld.join(", ")}`,
    );
  }
};

/** Roles list with permissions — behind `role:view`. */
const listRoles = async () => {
  const roles = await RoleModel.find({ isDeleted: false })
    .sort({ isSystem: -1, createdAt: 1 })
    .select("-__v")
    .lean();

  // SUPER_ADMIN always holds the whole catalog, whatever the stored document
  // says (it can be stale after the catalog grows).
  return roles.map((role) =>
    role.name === RoleEnum.SUPER_ADMIN
      ? { ...role, permissions: [...ALL_PERMISSIONS] }
      : role,
  );
};

/** Lightweight list (id/name/label/isSystem) for dropdowns — any authenticated user. */
const listRoleOptions = async () => {
  return RoleModel.find({ isDeleted: false })
    .sort({ isSystem: -1, createdAt: 1 })
    .select("name label isSystem");
};

const createRole = async (
  payload: Partial<IRole>,
  actor: RoleActor,
): Promise<IRole> => {
  const name = (payload.name ?? "").trim();

  // SUPER_ADMIN is a reserved identity (hard bypass in the middleware); a
  // second, "custom" document with that name must never be creatable.
  if (name === RoleEnum.SUPER_ADMIN) {
    throw new AppError(httpStatus.BAD_REQUEST, "This role name is reserved.");
  }

  const exists = await RoleModel.findOne({ name, isDeleted: false });
  if (exists) {
    throw new AppError(httpStatus.BAD_REQUEST, "Role with this name already exists");
  }

  // A new role starts with the self-service pages every staff member had before
  // they became permissions (untick them on the Roles page to remove). Defaults
  // are not "granting", so only explicitly requested permissions are checked.
  const permissions = payload.permissions ?? [...SELF_SERVICE_PERMISSIONS];
  assertPermissionsValid(permissions);
  if (payload.permissions) assertCanGrant(actor, permissions);

  const role = await RoleModel.create({
    name,
    label: payload.label,
    description: payload.description ?? "",
    permissions,
    isSystem: false,
    createdBy: actor.userId,
  });

  invalidateRoleCache(name);
  return role;
};

const updateRole = async (
  id: string,
  payload: Partial<IRole>,
  actor: RoleActor,
): Promise<IRole> => {
  const role = await RoleModel.findOne({ _id: id, isDeleted: false });
  if (!role) {
    throw new AppError(httpStatus.NOT_FOUND, "Role not found");
  }

  // SUPER_ADMIN is immutable for everyone, Super Admins included: it always
  // holds every permission (full catalog + hard bypass in the middleware), so
  // nobody can narrow it, and it is the source of what other roles may get.
  if (role.name === RoleEnum.SUPER_ADMIN) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "The Super Admin role cannot be modified.",
    );
  }

  if (payload.name === RoleEnum.SUPER_ADMIN && role.name !== RoleEnum.SUPER_ADMIN) {
    throw new AppError(httpStatus.BAD_REQUEST, "This role name is reserved.");
  }

  if (payload.name !== undefined && payload.name !== role.name && role.isSystem) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "System roles cannot be renamed.",
    );
  }

  if (payload.name !== undefined && payload.name !== role.name) {
    const duplicate = await RoleModel.findOne({
      name: payload.name,
      isDeleted: false,
      _id: { $ne: id },
    });
    if (duplicate) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Role with this name already exists",
      );
    }
  }

  if (payload.permissions !== undefined) {
    assertPermissionsValid(payload.permissions);
    assertCanGrant(actor, payload.permissions, role.permissions);
  }

  const updated = await RoleModel.findByIdAndUpdate(
    id,
    { ...payload, updatedBy: actor.userId },
    { new: true, runValidators: true },
  );
  if (!updated) {
    throw new AppError(httpStatus.NOT_FOUND, "Role not found");
  }

  // Users reference a role by NAME, so a rename must follow them or they would
  // be left on a role that no longer exists (and fail closed with no access).
  // Soft-deleted users are included so a later restore stays consistent.
  if (payload.name !== undefined && payload.name !== role.name) {
    await User.updateMany({ role: role.name }, { $set: { role: payload.name } });
  }

  invalidateRoleCache(role.name);
  if (payload.name) invalidateRoleCache(payload.name);
  return updated;
};

const deleteRole = async (
  id: string,
  actor: RoleActor,
): Promise<IRole> => {
  const role = await RoleModel.findOne({ _id: id, isDeleted: false });
  if (!role) {
    throw new AppError(httpStatus.NOT_FOUND, "Role not found");
  }

  if (role.isSystem) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "System roles cannot be deleted.",
    );
  }

  // Trashed users count too: restoring one later would otherwise bring back
  // an account whose role no longer exists.
  const assignedUsers = await User.countDocuments({ role: role.name });
  if (assignedUsers > 0) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `This role is assigned to ${assignedUsers} user(s) (including trashed ones). Reassign them before deleting the role.`,
    );
  }

  const deleted = await RoleModel.findByIdAndUpdate(
    id,
    { isDeleted: true, deletedBy: actor.userId, deletedAt: new Date() },
    { new: true },
  );
  if (!deleted) {
    throw new AppError(httpStatus.NOT_FOUND, "Role not found");
  }

  invalidateRoleCache(role.name);
  return deleted;
};

export const RoleService = {
  listRoles,
  listRoleOptions,
  createRole,
  updateRole,
  deleteRole,
};
