/**
 * Permission catalog — single source of truth for what can be granted.
 *
 * A permission string is `<resource>:<action>` (the action may itself contain
 * a colon, e.g. `user:delete:permanent`). Roles store plain strings from this
 * catalog in `Role.permissions`; the seed for the system roles lives in
 * `src/scripts/seedRoles.ts` and must match `reference/rbac-mapping.md`.
 *
 * The frontend fetches this catalog via `GET /role/catalog` — never duplicate
 * it client-side.
 */

export interface CatalogAction {
  /** suffix after `<resource>:` */
  action: string;
  /** human label shown in the Roles & Permissions grid */
  label: string;
}

export interface CatalogResource {
  resource: string;
  label: string;
  actions: CatalogAction[];
}

export const PERMISSION_CATALOG: CatalogResource[] = [
  {
    resource: "user",
    label: "User",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "status:update", label: "Update status" },
      { action: "delete", label: "Delete" },
      { action: "trash:view", label: "View trash" },
      { action: "restore", label: "Restore" },
      { action: "delete:permanent", label: "Permanent delete" },
      { action: "role:update", label: "Change role" },
      { action: "password:update", label: "Reset password" },
    ],
  },
  {
    resource: "role",
    label: "Role",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "delete", label: "Delete" },
    ],
  },
  {
    resource: "lead",
    label: "Lead",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "assign", label: "Assign" },
      { action: "convert", label: "Convert" },
      { action: "delete", label: "Delete" },
      { action: "restore", label: "Restore" },
      { action: "delete:permanent", label: "Permanent delete" },
      { action: "import", label: "Import" },
    ],
  },
  {
    resource: "client",
    label: "Client",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "assign", label: "Assign" },
      { action: "note:create", label: "Add note" },
      { action: "document:create", label: "Add document" },
      { action: "delete", label: "Delete" },
      { action: "trash:view", label: "View trash" },
      { action: "restore", label: "Restore" },
      { action: "delete:permanent", label: "Permanent delete" },
      { action: "credit:update", label: "Change credited to" },
    ],
  },
  {
    resource: "project",
    label: "Project",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "trash:view", label: "View trash" },
      { action: "delete", label: "Delete" },
      { action: "restore", label: "Restore" },
      { action: "delete:permanent", label: "Permanent delete" },
      { action: "invoice:send", label: "Send invoice" },
      { action: "value:view", label: "View budget & payments" },
      { action: "my:view", label: "View my assigned projects" },
    ],
  },
  {
    resource: "team-salary",
    label: "Team Salary",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "pay", label: "Record payment" },
      { action: "delete", label: "Delete" },
      { action: "my:view", label: "View own salary" },
    ],
  },
  {
    resource: "financial-account",
    label: "Financial Account",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "delete", label: "Delete" },
      { action: "view:all", label: "View all accounts" },
      { action: "my:view", label: "View my accounts" },
    ],
  },
  {
    resource: "expense-category",
    label: "Expense Category",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "delete", label: "Delete" },
    ],
  },
  {
    resource: "expense",
    label: "Expense",
    actions: [
      { action: "view:all", label: "View all expenses" },
      { action: "my:manage", label: "Manage my own expenses" },
      { action: "delete", label: "Delete" },
    ],
  },
  {
    resource: "fund-transfer",
    label: "Fund Transfer",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "delete", label: "Delete" },
    ],
  },
  {
    resource: "transaction",
    label: "Transaction",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Record deposit" },
    ],
  },
  {
    resource: "loan",
    label: "Loan",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "delete", label: "Delete" },
    ],
  },
  {
    resource: "domain-hosting",
    label: "Domain & Hosting",
    actions: [
      { action: "view", label: "Read" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "delete", label: "Delete" },
      { action: "reveal", label: "Reveal credentials" },
      { action: "reminders:run", label: "Run renewal reminders" },
    ],
  },
  {
    resource: "leave",
    label: "Leave",
    actions: [
      { action: "view:all", label: "View all requests" },
      { action: "approve", label: "Approve / reject" },
      { action: "recommend", label: "Recommend" },
      { action: "update", label: "Edit request" },
      { action: "create:staff", label: "Create for staff" },
      { action: "report:view", label: "View reports" },
      { action: "jobs:run", label: "Run reminder jobs" },
      { action: "audit:view", label: "View audit logs" },
      { action: "balance:update", label: "Adjust balance" },
      { action: "policy:update", label: "Manage policy" },
      { action: "my:manage", label: "Request & manage my own leave" },
    ],
  },
  {
    resource: "attendance",
    label: "Attendance",
    actions: [
      { action: "view", label: "Read" },
      { action: "update", label: "Edit records" },
      { action: "my:manage", label: "Check in/out & see my attendance" },
    ],
  },
  {
    resource: "kpi",
    label: "KPI",
    actions: [
      { action: "view", label: "Read" },
      { action: "my:progress", label: "View own progress" },
      { action: "team:view", label: "View team KPIs" },
      { action: "team:context", label: "View team context" },
      { action: "create", label: "Create" },
      { action: "update", label: "Update status" },
      { action: "manage", label: "Edit & delete" },
    ],
  },
  {
    resource: "kpi-report",
    label: "KPI Report",
    actions: [
      { action: "my:view", label: "View own report" },
      { action: "my:update", label: "Submit own report" },
      { action: "view", label: "Read" },
      { action: "review", label: "Review & return" },
    ],
  },
  {
    resource: "ai",
    label: "AI Assistant",
    actions: [{ action: "followup:sync", label: "Sync follow-up insights" }],
  },
  {
    resource: "commission",
    label: "Commission",
    actions: [
      { action: "view", label: "Read" },
      { action: "manage", label: "Pay & reverse" },
      { action: "my:view", label: "View my commissions" },
    ],
  },
  {
    resource: "social-post",
    label: "Social Post",
    actions: [
      { action: "create", label: "Create" },
      { action: "update", label: "Update" },
      { action: "delete", label: "Delete" },
    ],
  },
];

/** Every valid permission string, e.g. "project:create". */
export const ALL_PERMISSIONS: string[] = PERMISSION_CATALOG.flatMap((entry) =>
  entry.actions.map((a) => `${entry.resource}:${a.action}`),
);

const permissionSet = new Set(ALL_PERMISSIONS);

export const isValidPermission = (permission: string): boolean =>
  permissionSet.has(permission);

/** All invalid entries of a list (for service-level validation). */
export const invalidPermissions = (permissions: string[]): string[] =>
  permissions.filter((p) => !permissionSet.has(p));

/**
 * Self-service permissions: the pages every staff member used to get without
 * any grant (own projects, expenses, accounts, commissions, attendance,
 * leave). They are ordinary permissions now, so the Roles page can switch each
 * one on or off per role. Data stays scoped to the caller in the services;
 * these only decide whether the page and its endpoints exist for the role.
 */
export const SELF_SERVICE_PERMISSIONS: string[] = [
  "project:my:view",
  "commission:my:view",
  "expense:my:manage",
  "financial-account:my:view",
  "attendance:my:manage",
  "leave:my:manage",
];
