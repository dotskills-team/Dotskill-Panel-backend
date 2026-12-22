export interface IRole {
  _id?: string;
  /** unique slug, e.g. SUPER_ADMIN, CONTENT_EDITOR */
  name: string;
  /** display name, e.g. Super Admin */
  label: string;
  description?: string;
  /** system roles cannot be renamed or deleted (permissions stay editable) */
  isSystem: boolean;
  /** permission strings from permission.catalog.ts — the source of truth */
  permissions: string[];
  isDeleted: boolean;
  createdBy?: string | null;
  updatedBy?: string | null;
  deletedBy?: string | null;
  deletedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}
