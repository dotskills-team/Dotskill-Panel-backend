import { Role } from "../modules/user/user.interface";
import { ActorLike, resolveActor } from "./permissions";

/**
 * Central place for hiding project money from roles that must not see it.
 *
 * Rule: only SUPER_ADMIN and ADMIN may receive the project value (budget) and
 * anything that reveals it (received, outstanding, overpaid, payment lines,
 * installment schedule). Every other role gets these fields stripped.
 *
 * Use these helpers on every code path that returns a project, or data derived
 * from projects, instead of writing ad-hoc field lists.
 */

/** Project fields that carry or reveal the project value. */
export const PROJECT_VALUE_FIELDS = [
  "budget",
  "payments",
  "paymentSchedule",
  "paymentStatus",
  "nextPaymentDate",
  "balanceReversed",
  "receivedAmount",
  "outstandingAmount",
  "overpaidAmount",
  "hasAdvance",
  // A commission amount or rate reveals the value; staff read their own via /projects/my-commissions
  "commissionUser",
  "commissionPercentage",
] as const;

/** Client totals that are rolled up from project money. */
export const CLIENT_VALUE_FIELDS = [
  "totalRevenue",
  "totalInvoices",
  "totalPaid",
  "totalDue",
] as const;

const VALUE_VIEW_ROLES: string[] = [Role.SUPER_ADMIN, Role.ADMIN];

/**
 * What the helpers accept as the caller: a bare role name (legacy callers,
 * tests, scripts) or the request token with the permissions snapshot that
 * checkAuth attaches. With a snapshot the decision is permission-driven
 * (`project:value:view`, editable on the Roles page); without one the legacy
 * system-role rule applies.
 */
export type ValueActor = ActorLike;

/** True when the actor may receive project value data. */
export const canViewProjectValue = (actor?: ValueActor): boolean => {
  const { role, permissions } = resolveActor(actor);
  if (!role) return false;
  if (role === Role.SUPER_ADMIN) return true; // hard bypass
  if (permissions) return permissions.includes("project:value:view");
  return VALUE_VIEW_ROLES.includes(role);
};

/** Mongoose select string that excludes every project value field. */
export const PROJECT_VALUE_HIDDEN_SELECT = PROJECT_VALUE_FIELDS.map((f) => `-${f}`).join(" ");

/** Select string for an actor: empty for value viewers, exclusion list for everyone else. */
export const projectValueSelectFor = (actor?: ValueActor): string =>
  canViewProjectValue(actor) ? "" : PROJECT_VALUE_HIDDEN_SELECT;

type AnyRecord = Record<string, unknown>;

/** Turns a Mongoose document into the same plain shape that res.json would send. */
const toPlain = (value: unknown): AnyRecord | null => {
  if (!value || typeof value !== "object") return null;
  const maybeDoc = value as { toJSON?: () => AnyRecord };
  return typeof maybeDoc.toJSON === "function" ? maybeDoc.toJSON() : { ...(value as AnyRecord) };
};

const omitKeys = (value: unknown, keys: readonly string[]): unknown => {
  const plain = toPlain(value);
  if (!plain) return value;
  for (const key of keys) delete plain[key];
  return plain;
};

/** Removes project value fields for actors without the permission. Value viewers get the input back untouched. */
export const sanitizeProjectForRole = <T>(project: T, actor?: ValueActor): T => {
  if (canViewProjectValue(actor) || project == null) return project;
  return omitKeys(project, PROJECT_VALUE_FIELDS) as T;
};

export const sanitizeProjectsForRole = <T>(projects: T[] | null | undefined, actor?: ValueActor): T[] => {
  const list = projects ?? [];
  if (canViewProjectValue(actor)) return list;
  return list.map((p) => sanitizeProjectForRole(p, actor));
};

/**
 * Removes money rollups from a client and from the projects embedded in it.
 * Value viewers get the input back untouched.
 */
export const sanitizeClientForRole = <T>(client: T, actor?: ValueActor): T => {
  if (canViewProjectValue(actor) || client == null) return client;
  const plain = omitKeys(client, CLIENT_VALUE_FIELDS) as AnyRecord;
  if (Array.isArray(plain.projects)) {
    plain.projects = sanitizeProjectsForRole(plain.projects as unknown[], actor);
  }
  return plain as T;
};

export const sanitizeClientsForRole = <T>(clients: T[] | null | undefined, actor?: ValueActor): T[] => {
  const list = clients ?? [];
  if (canViewProjectValue(actor)) return list;
  return list.map((c) => sanitizeClientForRole(c, actor));
};

/** Drops money totals from a client stats object for actors without the permission. */
export const sanitizeClientStatsForRole = <T extends object>(stats: T, actor?: ValueActor): T => {
  if (canViewProjectValue(actor)) return stats;
  const copy: AnyRecord = { ...(stats as AnyRecord) };
  for (const key of CLIENT_VALUE_FIELDS) delete copy[key];
  return copy as T;
};

const fieldHit = (key: string, fields: readonly string[]): boolean =>
  fields.some((f) => key === f || key.startsWith(`${f}[`) || key.startsWith(`${f}.`));

/**
 * Removes query keys that could filter, sort or project by money fields so an
 * actor without the permission cannot probe values through the URL. Mutates and returns the query.
 */
export const stripValueQueryForRole = <T extends Record<string, any>>(
  query: T,
  actor: ValueActor,
  fields: readonly string[] = PROJECT_VALUE_FIELDS,
): T => {
  if (canViewProjectValue(actor)) return query;

  for (const key of Object.keys(query)) {
    if (fieldHit(key, fields)) delete query[key];
  }

  // A custom field projection could re-include hidden fields
  delete query.fields;

  if (typeof query.sort === "string") {
    const kept = query.sort
      .split(",")
      .filter((token: string) => token && !fieldHit(token.replace(/^-/, ""), fields));
    if (kept.length) {
      (query as Record<string, any>).sort = kept.join(",");
    } else {
      delete query.sort;
    }
  }

  return query;
};
