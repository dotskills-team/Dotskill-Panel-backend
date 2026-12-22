/**
 * RBAC role seed — creates the Role collection from reference/rbac-mapping.md.
 *
 * Default run is a DRY RUN: it only reads the database and writes a JSON report.
 *   npx ts-node-dev --transpile-only src/scripts/seedRoles.ts [--report=path.json]
 *
 * --apply inserts roles that do not exist yet. It NEVER overwrites the
 * permissions of an existing role (admins may have customized them) unless
 * you also pass --force.
 *   npx ts-node-dev --transpile-only src/scripts/seedRoles.ts --apply [--force]
 *
 * Take a database backup before running with --apply (scripts/backupDB.js).
 *
 * The 9 system roles replicate the pre-RBAC hardcoded access 1:1 — any change
 * here changes what those roles can do. MARKETER is a legacy value that exists
 * on 1 user in the DB (not part of the Role enum) and gets STAFF-equivalent
 * access so that user does not lose anything.
 */
import fs from "fs";
import path from "path";
import mongoose from "mongoose";

import { envVars } from "../app/config/env";
import { RoleModel } from "../app/modules/role/role.model";
import {
  ALL_PERMISSIONS,
  invalidPermissions,
  SELF_SERVICE_PERMISSIONS,
} from "../app/modules/role/permission.catalog";

const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");

const reportArg = process.argv.find((arg) => arg.startsWith("--report="));
const reportPath = reportArg
  ? path.resolve(reportArg.split("=")[1])
  : path.resolve(process.cwd(), `role-seed-report-${Date.now()}.json`);

interface SeedRole {
  name: string;
  label: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
}

const STAFF_PERMISSIONS = [
  "lead:import",
  "client:note:create",
  "client:document:create",
  "team-salary:my:view",
];

const SEED_ROLES: SeedRole[] = [
  {
    name: "SUPER_ADMIN",
    label: "Super Admin",
    description: "Full access — every permission",
    isSystem: true,
    // filled from the catalog below (ALL_PERMISSIONS)
    permissions: [],
  },
  {
    name: "ADMIN",
    label: "Admin",
    description: "Manages users, projects, finance and operations",
    isSystem: true,
    permissions: [
      "user:view", "user:create", "user:update", "user:status:update",
      "user:delete", "user:trash:view", "user:password:update",
      "lead:view", "lead:create", "lead:update", "lead:assign",
      "lead:convert", "lead:restore", "lead:delete", "lead:import",
      "client:view", "client:create", "client:update", "client:assign",
      "client:note:create", "client:document:create", "client:trash:view",
      "client:restore", "client:delete", "client:credit:update",
      "project:view", "project:create", "project:update", "project:trash:view",
      "project:delete", "project:restore", "project:delete:permanent",
      "project:invoice:send", "project:value:view",
      "team-salary:view", "team-salary:create", "team-salary:update",
      "team-salary:pay", "team-salary:delete",
      "financial-account:view", "financial-account:create",
      "financial-account:update", "financial-account:delete",
      "financial-account:view:all",
      "expense-category:view", "expense-category:create",
      "expense-category:update", "expense-category:delete",
      "expense:view:all", "expense:delete",
      "fund-transfer:view", "fund-transfer:create",
      "transaction:view", "transaction:create",
      "loan:view", "loan:create", "loan:update", "loan:delete",
      "domain-hosting:view", "domain-hosting:create", "domain-hosting:update",
      "domain-hosting:delete", "domain-hosting:reveal",
      "leave:view:all", "leave:approve", "leave:update", "leave:create:staff",
      "leave:report:view", "leave:jobs:run", "leave:audit:view",
      "leave:balance:update", "leave:policy:update",
      "attendance:view", "attendance:update",
      "kpi:view", "kpi:team:view", "kpi:team:context", "kpi:create",
      "kpi:update", "kpi:manage",
      "kpi-report:view", "kpi-report:review",
      "ai:followup:sync",
      "commission:view", "commission:manage",
      "social-post:create", "social-post:update", "social-post:delete",
    ],
  },
  {
    name: "MANAGER",
    label: "Manager",
    description: "Manages team work: leads, clients, projects and approvals",
    isSystem: true,
    permissions: [
      "user:view",
      "lead:view", "lead:create", "lead:update", "lead:assign",
      "lead:convert", "lead:restore", "lead:delete", "lead:import",
      "client:view", "client:create", "client:update", "client:assign",
      "client:note:create", "client:document:create", "client:trash:view",
      "project:view", "project:create", "project:update", "project:trash:view",
      "team-salary:view", "team-salary:create", "team-salary:update",
      "team-salary:my:view",
      "financial-account:view", "financial-account:create",
      "financial-account:update",
      "expense-category:view", "expense-category:create",
      "expense-category:update",
      "fund-transfer:view",
      "transaction:view",
      "loan:view",
      "domain-hosting:view", "domain-hosting:create", "domain-hosting:update",
      "domain-hosting:delete",
      "leave:approve", "leave:recommend", "leave:update", "leave:view:all",
      "leave:report:view",
      "attendance:view", "attendance:update",
      "kpi:view", "kpi:team:view", "kpi:team:context", "kpi:create",
      "kpi:update", "kpi:manage",
      "kpi-report:view", "kpi-report:review",
      "social-post:create", "social-post:update", "social-post:delete",
    ],
  },
  {
    name: "DEVELOPER",
    label: "Developer",
    description: "Domain & hosting operations and own salary",
    isSystem: true,
    permissions: [
      "domain-hosting:view", "domain-hosting:create", "domain-hosting:update",
      "domain-hosting:delete",
      "team-salary:my:view",
    ],
  },
  {
    name: "DESIGNER",
    label: "Designer",
    description: "Own salary and assigned work",
    isSystem: true,
    permissions: ["team-salary:my:view"],
  },
  {
    name: "SALES_MARKETING",
    label: "Sales & Marketing",
    description: "Leads, clients and own KPIs",
    isSystem: true,
    permissions: [
      "lead:view", "lead:create", "lead:update",
      "client:view",
      "kpi:view", "kpi:my:progress",
      "kpi-report:my:view", "kpi-report:my:update",
      "team-salary:my:view",
    ],
  },
  {
    name: "MARKETING_SALES_LEAD",
    label: "Marketing & Sales Lead",
    description: "Team KPIs, leads, clients and social posts",
    isSystem: true,
    permissions: [
      "lead:view", "lead:create", "lead:update",
      "client:view", "client:credit:update",
      "kpi:view", "kpi:my:progress", "kpi:team:view", "kpi:create",
      "kpi:update",
      "kpi-report:my:view", "kpi-report:my:update", "kpi-report:view",
      "kpi-report:review",
      "team-salary:my:view",
      "social-post:create", "social-post:update", "social-post:delete",
    ],
  },
  {
    name: "VIDEO_EDITOR",
    label: "Video Editor",
    description: "Social post creation and own salary",
    isSystem: true,
    permissions: [
      "social-post:create", "social-post:update", "social-post:delete",
      "team-salary:my:view",
    ],
  },
  {
    name: "STAFF",
    label: "Staff",
    description: "Basic access: imports, notes and own salary",
    isSystem: true,
    permissions: STAFF_PERMISSIONS,
  },
  {
    // Legacy value that exists on 1 user in the DB but is not part of the
    // Role enum — seeded so that user keeps working after the RBAC rollout.
    name: "MARKETER",
    label: "Marketer",
    description: "Legacy role — same access as Staff (adjust via Roles & Permissions)",
    isSystem: false,
    permissions: STAFF_PERMISSIONS,
  },
];

// Super Admin gets the entire catalog, derived here so new permissions are
// never missed.
SEED_ROLES[0].permissions = [...ALL_PERMISSIONS];

// Every other role starts with the self-service pages it always had.
for (const seed of SEED_ROLES.slice(1)) {
  seed.permissions = [
    ...new Set([...seed.permissions, ...SELF_SERVICE_PERMISSIONS]),
  ];
}

interface ReportRow {
  name: string;
  action: "would-create" | "create" | "skip-exists" | "force-update" | "unchanged";
  isSystem: boolean;
  permissionCount: number;
  existingPermissionCount?: number;
}

const run = async () => {
  // Validate seed data against the catalog before touching the DB.
  for (const role of SEED_ROLES) {
    const invalid = invalidPermissions(role.permissions);
    if (invalid.length > 0) {
      throw new Error(
        `Seed role ${role.name} contains unknown permission(s): ${invalid.join(", ")}`,
      );
    }
    if (new Set(role.permissions).size !== role.permissions.length) {
      throw new Error(`Seed role ${role.name} contains duplicate permissions.`);
    }
  }

  await mongoose.connect(envVars.DB_URL);
  console.log(`Connected. Mode: ${APPLY ? (FORCE ? "APPLY (FORCE)" : "APPLY") : "DRY RUN"}`);

  const rows: ReportRow[] = [];

  for (const seed of SEED_ROLES) {
    const existing = await RoleModel.findOne({ name: seed.name, isDeleted: false });

    if (!existing) {
      rows.push({
        name: seed.name,
        action: APPLY ? "create" : "would-create",
        isSystem: seed.isSystem,
        permissionCount: seed.permissions.length,
      });
      if (APPLY) {
        await RoleModel.create({
          name: seed.name,
          label: seed.label,
          description: seed.description,
          isSystem: seed.isSystem,
          permissions: seed.permissions,
        });
      }
      continue;
    }

    const samePermissions =
      existing.permissions.length === seed.permissions.length &&
      seed.permissions.every((p) => existing.permissions.includes(p));

    if (FORCE && APPLY) {
      rows.push({
        name: seed.name,
        action: samePermissions ? "unchanged" : "force-update",
        isSystem: seed.isSystem,
        permissionCount: seed.permissions.length,
        existingPermissionCount: existing.permissions.length,
      });
      if (!samePermissions) {
        await RoleModel.updateOne(
          { _id: existing._id },
          {
            $set: {
              permissions: seed.permissions,
              label: seed.label,
              description: seed.description,
              isSystem: seed.isSystem,
            },
          },
        );
      }
      continue;
    }

    rows.push({
      name: seed.name,
      action: "skip-exists",
      isSystem: existing.isSystem,
      permissionCount: existing.permissions.length,
      existingPermissionCount: existing.permissions.length,
    });
  }

  // Report any DB role values that have no Role document (unknown legacy
  // values beyond the seeded ones) — these fail closed with no permissions.
  const userRoles = await mongoose.connection
    .collection("users")
    .aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }])
    .toArray();
  const seededNames = new Set(SEED_ROLES.map((r) => r.name));
  const orphanRoles = userRoles
    .filter((r) => !seededNames.has(String(r._id)))
    .map((r) => ({ role: r._id ?? null, users: r.count }));

  const report = {
    mode: APPLY ? (FORCE ? "apply-force" : "apply") : "dry-run",
    generatedAt: new Date().toISOString(),
    totalCatalogPermissions: ALL_PERMISSIONS.length,
    roles: rows,
    orphanUserRoles: orphanRoles,
  };

  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\nReport written: ${reportPath}`);

  for (const row of rows) {
    console.log(
      `  ${row.action.padEnd(13)} ${row.name.padEnd(24)} permissions=${row.permissionCount}` +
        (row.existingPermissionCount !== undefined
          ? ` (existing=${row.existingPermissionCount})`
          : ""),
    );
  }
  if (orphanRoles.length > 0) {
    console.log("\n⚠ User roles WITHOUT a Role document (no access after rollout):");
    for (const o of orphanRoles) console.log(`  ${o.role} (${o.users} user(s))`);
  } else {
    console.log("\n✓ Every users.role value has a Role document.");
  }

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("ROLE SEED FAILED:", err);
  process.exit(1);
});
