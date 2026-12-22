import { Router } from "express";

import { TeamSalaryControllers } from "./team-salary.controller";

import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";

const router = Router();

router.get(
  "/summary",
  checkAuth(),
  requirePermission("team-salary:view"),
  TeamSalaryControllers.getSalarySummary,
);

router.post(
  "/generate",
  checkAuth(),
  requirePermission("team-salary:create"),
  TeamSalaryControllers.generateMonthlySalary,
);

router.patch(
  "/:id",
  checkAuth(),
  requirePermission("team-salary:update"),
  TeamSalaryControllers.updateTeamSalary,
);

router.post(
  "/",
  checkAuth(),
  requirePermission("team-salary:create"),
  TeamSalaryControllers.createTeamSalary,
);

router.get(
  "/",
  checkAuth(),
  requirePermission("team-salary:view"),
  TeamSalaryControllers.getTeamSalaries,
);

// Must be declared BEFORE "/:id"
router.get(
  "/my-salaries",
  checkAuth(),
  requirePermission("team-salary:my:view"),
  TeamSalaryControllers.getMySalaries,
);

router.get(
  "/user/:userId",
  checkAuth(),
  requirePermission("team-salary:view"),
  TeamSalaryControllers.getUserSalaryHistory,
);

router.post(
  "/:id/payment",
  checkAuth(),
  requirePermission("team-salary:pay"),
  TeamSalaryControllers.createSalaryPayment,
);

router.patch(
  "/:id/cancel",
  checkAuth(),
  requirePermission("team-salary:pay"),
  TeamSalaryControllers.cancelTeamSalary,
);

router.delete(
  "/:id",
  checkAuth(),
  requirePermission("team-salary:delete"),
  TeamSalaryControllers.deleteTeamSalary,
);


router.get(
  "/:id",
  checkAuth(),
  requirePermission("team-salary:view"),
  TeamSalaryControllers.getTeamSalaryById,
);


export const TeamSalaryRoutes = router;