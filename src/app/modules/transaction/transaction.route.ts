import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { TransactionController } from "./transaction.controller";
import { depositZodSchema } from "./transaction.validation";

const router = Router();

router.post(
  "/deposit",
  checkAuth(),
  requirePermission("transaction:create"),
  validateRequest(depositZodSchema),
  TransactionController.deposit,
);

router.get(
  "/",
  checkAuth(),
  requirePermission("transaction:view"),
  TransactionController.getAllTransactions,
);

export const TransactionRoutes = router;