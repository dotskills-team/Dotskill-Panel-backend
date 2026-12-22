import { Router } from "express";

import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { CommissionControllers } from "./commission.controller";
import { payCommissionValidationSchema } from "./commission.validation";

// Company-wide commission data and payouts: admins only.
// Staff read their own through GET /projects/my-commissions.
const router = Router();

router.get("/", checkAuth(), requirePermission("commission:view"), CommissionControllers.getCommissions);

router.post(
  "/project/:projectId/pay",
  checkAuth(),
  requirePermission("commission:manage"),
  validateRequest(payCommissionValidationSchema),
  CommissionControllers.payCommission,
);

router.patch(
  "/payments/:paymentId/reverse",
  checkAuth(),
  requirePermission("commission:manage"),
  CommissionControllers.reverseCommissionPayment,
);

export const CommissionRoutes = router;
