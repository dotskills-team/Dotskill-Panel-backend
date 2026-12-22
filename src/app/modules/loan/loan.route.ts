import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { LoanController } from "./loan.controller";
import { createLoanZodSchema, repayLoanZodSchema, updateLoanZodSchema } from "./loan.validation";

const router = Router();

router.get(
  "/summary",
  checkAuth(),
  requirePermission("loan:view"),
  LoanController.getLoanSummary,
);

router.post(
  "/",
  checkAuth(),
  requirePermission("loan:create"),
  validateRequest(createLoanZodSchema),
  LoanController.createLoan,
);

router.post(
  "/:id/repay",
  checkAuth(),
  requirePermission("loan:update"),
  validateRequest(repayLoanZodSchema),
  LoanController.repayLoan,
);

router.get(
  "/",
  checkAuth(),
  requirePermission("loan:view"),
  LoanController.getAllLoans,
);

router.patch(
  "/:id",
  checkAuth(),
  requirePermission("loan:update"),
  validateRequest(updateLoanZodSchema),
  LoanController.updateLoan,
);

router.delete(
  "/:id",
  checkAuth(),
  requirePermission("loan:delete"),
  LoanController.deleteLoan,
);

export const LoanRoutes = router;