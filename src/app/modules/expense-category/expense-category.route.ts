import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { ExpenseCategoryController } from "./expense-category.controller";
import {
  createExpenseCategoryZodSchema,
  updateExpenseCategoryZodSchema,
} from "./expense-category.validation";

const router = Router();
router.post("/", checkAuth(), requirePermission("expense-category:create"), validateRequest(createExpenseCategoryZodSchema), ExpenseCategoryController.createExpenseCategory);
// Categories are read-only for every role so anyone can pick one when recording an expense.
router.get("/", checkAuth(), ExpenseCategoryController.getAllExpenseCategories);
router.get("/:id", checkAuth(), requirePermission("expense-category:view"), ExpenseCategoryController.getSingleExpenseCategory);
router.patch("/:id", checkAuth(), requirePermission("expense-category:update"), validateRequest(updateExpenseCategoryZodSchema), ExpenseCategoryController.updateExpenseCategory);
router.delete("/:id", checkAuth(), requirePermission("expense-category:delete"), ExpenseCategoryController.deleteExpenseCategory);

export const ExpenseCategoryRoutes = router;