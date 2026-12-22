import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import {
  requireAnyPermission,
  requirePermission,
} from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { upload } from "../../middlewares/upload";
import { ExpenseController } from "./expense.controller";
import { createExpenseZodSchema, updateExpenseZodSchema } from "./expense.validation";

const router = Router();

// Every logged-in role can record and read its own expenses; the service
// limits non-admins to their own rows and admins see everything.
router.post("/", checkAuth(), requirePermission("expense:my:manage"), upload.single("attachment"), validateRequest(createExpenseZodSchema), ExpenseController.createExpense);
router.get("/", checkAuth(), requireAnyPermission("expense:my:manage", "expense:view:all"), ExpenseController.getAllExpenses);
// Must be declared before "/:id" so "summary" is not read as an id.
router.get("/summary", checkAuth(), requireAnyPermission("expense:my:manage", "expense:view:all"), ExpenseController.getExpenseSummary);
router.get("/:id", checkAuth(), requireAnyPermission("expense:my:manage", "expense:view:all"), ExpenseController.getSingleExpense);
router.patch("/:id", checkAuth(), requirePermission("expense:my:manage"), upload.single("attachment"), validateRequest(updateExpenseZodSchema), ExpenseController.updateExpense);
router.delete("/:id", checkAuth(), requirePermission("expense:delete"), ExpenseController.deleteExpense);

export const ExpenseRoutes = router;