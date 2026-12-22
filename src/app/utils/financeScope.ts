/** The logged-in user, as carried in the access token. */
export interface FinanceActor {
  userId: string;
  role: string;
  /** Permission snapshot attached by checkAuth; used by hasPermission(). */
  permissions?: string[];
}

// Scope decisions are permission-driven per module:
// financial-account.service uses "financial-account:view:all",
// expense.service uses "expense:view:all" (both seeded to SUPER_ADMIN/ADMIN).
