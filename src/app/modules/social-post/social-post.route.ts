import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { validateQuery } from "../../middlewares/validateQuery";
import { validateRequest } from "../../middlewares/validateRequest";
import { Role } from "../user/user.interface";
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

const everyone = checkAuth(...Object.values(Role));
// Editors: super admin, admin, video editor, marketing & sales lead, manager.
const editors = checkAuth(
  Role.SUPER_ADMIN,
  Role.ADMIN,
  Role.VIDEO_EDITOR,
  Role.MARKETING_SALES_LEAD,
  Role.MANAGER,
);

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
  editors,
  validateRequest(specialDayZodSchema),
  SocialPostController.createSpecialDay,
);
router.patch(
  "/special-days/:id",
  editors,
  validateRequest(specialDayZodSchema),
  SocialPostController.updateSpecialDay,
);
router.delete("/special-days/:id", editors, SocialPostController.deleteSpecialDay);

/* ---------------------------------- posts -------------------------------- */

router.get("/", everyone, validateQuery(listQuerySchema), SocialPostController.getAllPosts);
router.post("/", editors, validateRequest(createPostZodSchema), SocialPostController.createPost);

router.get("/:id", everyone, SocialPostController.getSinglePost);
router.patch("/:id", editors, validateRequest(updatePostZodSchema), SocialPostController.updatePost);
router.delete("/:id", editors, SocialPostController.deletePost);

router.patch(
  "/:id/toggle-asset",
  editors,
  validateRequest(toggleAssetZodSchema),
  SocialPostController.toggleAsset,
);
router.patch(
  "/:id/posted-to",
  editors,
  validateRequest(postedToZodSchema),
  SocialPostController.setPostedTo,
);

export const SocialPostRoutes = router;
