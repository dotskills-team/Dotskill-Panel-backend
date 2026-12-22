import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import {
  requireAnyPermission,
  requirePermission,
} from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { FinancialAccountController } from "./financial-account.controller";
import {
  createFinancialAccountZodSchema,
  updateFinancialAccountZodSchema,
} from "./financial-account.validation";

const router = Router();

router.post(
  "/",
  checkAuth(),
  requirePermission("financial-account:create"),
  validateRequest(createFinancialAccountZodSchema),
  FinancialAccountController.createFinancialAccount,
);
router.get(
  "/summary",
  checkAuth(),
  requirePermission("financial-account:view"),
  FinancialAccountController.getFinancialAccountSummary,
);

router.get(
  "/payments",
  checkAuth(),
  requirePermission("financial-account:view:all"),
  FinancialAccountController.getAllPayments,
);

// Roles with the self-service grant (or an account/expense permission, since the
// expense form lists accounts) can read accounts; the service limits non-admins
// to the accounts they own.
const accountReaders = requireAnyPermission(
  "financial-account:my:view",
  "financial-account:view",
  "financial-account:view:all",
  "expense:my:manage",
);

router.get(
  "/",
  checkAuth(),
  accountReaders,
  FinancialAccountController.getAllFinancialAccounts,
);

router.get(
  "/:id",
  checkAuth(),
  accountReaders,
  FinancialAccountController.getSingleFinancialAccount,
);

router.patch(
  "/:id",
  checkAuth(),
  requirePermission("financial-account:update"),
  validateRequest(updateFinancialAccountZodSchema),
  FinancialAccountController.updateFinancialAccount,
);

router.delete(
  "/:id",
  checkAuth(),
  requirePermission("financial-account:delete"),
  FinancialAccountController.deleteFinancialAccount,
);

export const FinancialAccountRoutes = router;