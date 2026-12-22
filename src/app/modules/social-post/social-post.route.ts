import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateQuery } from "../../middlewares/validateQuery";
import { validateRequest } from "../../middlewares/validateRequest";
import { SocialPostController } from "./social-post.controller";
import {
  calendarQuerySchema,
  createPostZodSchema,
  listQuerySchema,
  postedToZodSchema,
  reportQuerySchema,
  specialDayZodSchema,
  toggleAssetZodSchema,
  updatePostZodSchema,
} from "./social-post.validation";

const router = Router();

// Reading the calendar, reports and posts is open to every logged-in role.
const everyone = checkAuth();
// Editors (create/update/delete) hold the social-post:* permissions:
// super admin, admin, video editor, marketing & sales lead, manager.
const canCreate = [everyone, requirePermission("social-post:create")];
const canUpdate = [everyone, requirePermission("social-post:update")];
const canDelete = [everyone, requirePermission("social-post:delete")];

/* --------------------------------- calendar ------------------------------ */

router.get(
  "/calendar",
  everyone,
  validateQuery(calendarQuerySchema),
  SocialPostController.getCalendar,
);

/* --------------------------------- reports ------------------------------- */

router.get("/reports", everyone, validateQuery(reportQuerySchema), SocialPostController.getReport);

/* ----------------------------- special days ------------------------------ */
// Declared before "/:id" so "special-days" is never read as an id.

router.get("/special-days", everyone, SocialPostController.listSpecialDays);
router.post(
  "/special-days",
  ...canCreate,
  validateRequest(specialDayZodSchema),
  SocialPostController.createSpecialDay,
);
router.patch(
  "/special-days/:id",
  ...canUpdate,
  validateRequest(specialDayZodSchema),
  SocialPostController.updateSpecialDay,
);
router.delete("/special-days/:id", ...canDelete, SocialPostController.deleteSpecialDay);

/* ---------------------------------- posts -------------------------------- */

router.get("/", everyone, validateQuery(listQuerySchema), SocialPostController.getAllPosts);
router.post("/", ...canCreate, validateRequest(createPostZodSchema), SocialPostController.createPost);

router.get("/:id", everyone, SocialPostController.getSinglePost);
router.patch("/:id", ...canUpdate, validateRequest(updatePostZodSchema), SocialPostController.updatePost);
router.delete("/:id", ...canDelete, SocialPostController.deletePost);

router.patch(
  "/:id/toggle-asset",
  ...canUpdate,
  validateRequest(toggleAssetZodSchema),
  SocialPostController.toggleAsset,
);
router.patch(
  "/:id/posted-to",
  ...canUpdate,
  validateRequest(postedToZodSchema),
  SocialPostController.setPostedTo,
);

export const SocialPostRoutes = router;
