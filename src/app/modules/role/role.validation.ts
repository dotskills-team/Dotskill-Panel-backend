import { z } from "zod";
import { invalidPermissions } from "./permission.catalog";

const roleName = z
  .string()
  .trim()
  .min(2, "Role name must be at least 2 characters")
  .max(50, "Role name must be at most 50 characters")
  .regex(
    /^[A-Z][A-Z0-9_]*$/,
    "Role name must be uppercase letters, numbers and underscores (e.g. CONTENT_EDITOR)",
  );

const roleLabel = z
  .string()
  .trim()
  .min(2, "Label must be at least 2 characters")
  .max(60, "Label must be at most 60 characters");

const description = z
  .string()
  .trim()
  .max(200, "Description must be at most 200 characters");

const permissions = z
  .array(z.string())
  .superRefine((list, ctx) => {
    const invalid = invalidPermissions(list);
    if (invalid.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unknown permission(s): ${invalid.join(", ")}`,
      });
    }
    // duplicates are harmless but noisy — dedupe silently
    if (new Set(list).size !== list.length) {
      const seen = new Set<string>();
      const dupes = list.filter((p) => (seen.has(p) ? true : (seen.add(p), false)));
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Duplicate permission(s): ${dupes.join(", ")}`,
      });
    }
  });

export const createRoleValidationSchema = z.object({
  name: roleName,
  label: roleLabel,
  description: description.optional(),
  permissions: permissions.optional(),
});

export const updateRoleValidationSchema = z
  .object({
    name: roleName.optional(),
    label: roleLabel.optional(),
    description: description.optional(),
    permissions: permissions.optional(),
  })
  .refine(
    (data) =>
      Object.values(data).some((v) => v !== undefined),
    { message: "At least one field is required for update" },
  );
