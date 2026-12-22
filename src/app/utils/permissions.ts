import { Role as RoleEnum } from "../modules/user/user.interface";
import { RoleModel } from "../modules/role/role.model";
import { ALL_PERMISSIONS } from "../modules/role/permission.catalog";

/**
 * Permission resolution with a short-lived in-memory cache.
 *
 * - `SUPER_ADMIN` always resolves to the full catalog (the middleware also
 *   keeps a hard bypass, so a newly added permission is never locked out).
 * - Unknown/deleted roles resolve to `[]` (fail closed).
 * - Cache TTL is 60s because Vercel runs multiple instances — role CRUD calls
 *   `invalidateRoleCache` for instant local invalidation; other instances pick
 *   the change up within the TTL.
 */

const TTL_MS = 60_000;
const cache = new Map<string, { permissions: string[]; expires: number }>();

export const getPermissionsForRole = async (
  roleName: string,
): Promise<string[]> => {
  if (!roleName) return [];
  if (roleName === RoleEnum.SUPER_ADMIN) return [...ALL_PERMISSIONS];

  const hit = cache.get(roleName);
  if (hit && hit.expires > Date.now()) return hit.permissions;

  const role = await RoleModel.findOne({
    name: roleName,
    isDeleted: false,
  }).select("permissions");

  const permissions = role?.permissions ?? [];
  cache.set(roleName, { permissions, expires: Date.now() + TTL_MS });
  return permissions;
};

/** Does this actor hold the permission? Used by services (async). */
export const can = async (
  actor: { role?: string } | null | undefined,
  permission: string,
): Promise<boolean> => {
  if (!actor?.role) return false;
  if (actor.role === RoleEnum.SUPER_ADMIN) return true;
  const permissions = await getPermissionsForRole(actor.role);
  return permissions.includes(permission);
};

/**
 * What a permission check accepts as the caller: a bare role name or the
 * request token (JwtPayload / service actor) with the permissions snapshot
 * that checkAuth attaches.
 */
export type ActorLike = string | object | null | undefined;

/** Normalizes an ActorLike into `{ role, permissions }` (missing parts become null). */
export const resolveActor = (
  actor: ActorLike,
): { role: string | null; permissions: string[] | null } => {
  if (typeof actor === "string") return { role: actor, permissions: null };
  if (!actor || typeof actor !== "object") return { role: null, permissions: null };
  const a = actor as { role?: unknown; permissions?: unknown };
  return {
    role: typeof a.role === "string" ? a.role : null,
    permissions: Array.isArray(a.permissions) ? (a.permissions as string[]) : null,
  };
};

/**
 * Synchronous permission check against the snapshot `checkAuth` attaches to
 * `req.user.permissions` (every request-scoped actor carries it).
 *
 * - SUPER_ADMIN always passes (hard bypass).
 * - An actor WITHOUT a permissions snapshot fails closed — internal helpers
 *   that decide access must receive the request token, not a bare `{ role }`.
 */
export const hasPermission = (actor: ActorLike, permission: string): boolean => {
  const { role, permissions } = resolveActor(actor);
  if (!role) return false;
  if (role === RoleEnum.SUPER_ADMIN) return true;
  if (!permissions) return false;
  return permissions.includes(permission);
};

/** Drop cached permissions for one role (or all roles when omitted). */
export const invalidateRoleCache = (roleName?: string): void => {
  if (roleName) cache.delete(roleName);
  else cache.clear();
};

/**
 * Names of the active (non-deleted) roles that hold the permission — the
 * inverse of getPermissionsForRole, for recipient/eligibility queries.
 * SUPER_ADMIN is always included (hard bypass).
 */
export const getRoleNamesWithPermission = async (
  permission: string,
): Promise<string[]> => {
  const roles = await RoleModel.find({ permissions: permission, isDeleted: false })
    .select("name")
    .lean();
  const names = new Set(roles.map((r) => r.name));
  names.add(RoleEnum.SUPER_ADMIN);
  return Array.from(names);
};
