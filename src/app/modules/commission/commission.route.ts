import { Router } from "express";

import { checkAuth } from "../../middlewares/checkAuth";
import { validateRequest } from "../../middlewares/validateRequest";
import { Role } from "../user/user.interface";
import { CommissionControllers } from "./commission.controller";
import { payCommissionValidationSchema } from "./commission.validation";

// Company-wide commission data and payouts: admins only.
// Staff read their own through GET /projects/my-commissions.
const router = Router();

router.get("/", checkAuth(Role.SUPER_ADMIN, Role.ADMIN), CommissionControllers.getCommissions);

router.post(
  "/project/:projectId/pay",
  checkAuth(Role.SUPER_ADMIN, Role.ADMIN),
  validateRequest(payCommissionValidationSchema),
  CommissionControllers.payCommission,
);

router.patch(
  "/payments/:paymentId/reverse",
  checkAuth(Role.SUPER_ADMIN, Role.ADMIN),
  CommissionControllers.reverseCommissionPayment,
);

export const CommissionRoutes = router;
