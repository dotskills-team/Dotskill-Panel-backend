import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { DashboardController } from "./dashboard.controller";

const router = Router();

// Every logged-in role gets an overview; the service decides what each role sees.
router.get("/overview", checkAuth(), DashboardController.getOverview);

export const DashboardRoutes = router;
