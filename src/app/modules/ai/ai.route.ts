import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { AiController } from "./ai.controller";
import { aiRateLimit } from "./ai.rateLimit";
import { aiChatZodSchema } from "./ai.validation";

const router = Router();

// Every logged-in role may chat; what data it can see is decided per tool by
// permission, and the personal workspace is admin-only (checked in the service).
router.post(
  "/chat",
  checkAuth(),
  aiRateLimit,
  validateRequest(aiChatZodSchema),
  AiController.chat,
);

// Analyzes a limited number of new or changed lead notes per call; repeat while `remaining` > 0.
router.post(
  "/followup/sync",
  checkAuth(),
  requirePermission("ai:followup:sync"),
  aiRateLimit,
  AiController.syncFollowUpInsights,
);

export const AiRoutes = router;
