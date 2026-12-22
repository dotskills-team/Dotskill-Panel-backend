import { Router } from "express";

import { LeadControllers } from "./lead.controller";
import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import {
  addAttachmentValidationSchema,
  addNoteValidationSchema,
  assignLeadValidationSchema,
  convertLeadValidationSchema,
  createLeadValidationSchema,
  updateLeadContactStatusValidationSchema,
  updateLeadStatusValidationSchema,
  updateLeadValidationSchema,
} from "./lead.validation";
import { upload } from "../../middlewares/upload";

const router = Router();

router.post(
  "/create",
  checkAuth(),
  requirePermission("lead:create"),
  // validateRequest(createLeadValidationSchema),
  LeadControllers.createLead,
);

router.get(
  "/",
  checkAuth(),
  requirePermission("lead:view"),
  LeadControllers.getLeads,
);
router.get(
  "/calendar",
  checkAuth(),
  requirePermission("lead:view"),
  LeadControllers.getFollowUpCalendar,
);
router.get(
  "/trash",
  checkAuth(),
  requirePermission("lead:restore"),
  LeadControllers.getDeletedLeads,
);

router.get(
  "/:id",
  checkAuth(),
  requirePermission("lead:view"),
  LeadControllers.getLeadById,
);

router.patch(
  "/:id",
  checkAuth(),
  requirePermission("lead:update"),
  // validateRequest(updateLeadValidationSchema),
  LeadControllers.updateLead,
);

router.patch(
  "/:id/status",
  checkAuth(),
  requirePermission("lead:update"),
  validateRequest(updateLeadStatusValidationSchema),
  LeadControllers.updateLeadStatus,
);

router.patch(
  "/:leadId/contact-status",
  checkAuth(),
  requirePermission("lead:update"),
  validateRequest(updateLeadContactStatusValidationSchema as any),
  LeadControllers.updateLeadContactStatus,
);

router.patch(
  "/:id/assign",
  checkAuth(),
  requirePermission("lead:assign"),
  validateRequest(assignLeadValidationSchema),
  LeadControllers.assignLead,
);

router.post(
  "/:id/notes",
  checkAuth(),
  requirePermission("lead:update"),
  validateRequest(addNoteValidationSchema),
  LeadControllers.addNote,
);

router.patch(
  "/:id/notes/:noteId",
  checkAuth(),
  requirePermission("lead:update"),
  validateRequest(addNoteValidationSchema),
  LeadControllers.updateNote,
);

router.delete(
  "/:id/notes/:noteId",
  checkAuth(),
  requirePermission("lead:update"),
  LeadControllers.deleteNote,
);

router.post(
  "/:id/attachments",
  checkAuth(),
  requirePermission("lead:update"),
  validateRequest(addAttachmentValidationSchema),
  LeadControllers.addAttachment,
);

router.post(
  "/import",
  checkAuth(),
  requirePermission("lead:import"),
  upload.single("file"),
  LeadControllers.importLeads,
);

router.patch(
  "/:id/convert",
  checkAuth(),
  requirePermission("lead:convert"),
  // validateRequest(convertLeadValidationSchema),
  LeadControllers.convertLead,
);

router.delete(
  "/:id/trash",
  checkAuth(),
  requirePermission("lead:delete"),
  LeadControllers.softDeleteLead,
);

router.patch(
  "/:id/restore",
  checkAuth(),
  requirePermission("lead:restore"),
  LeadControllers.restoreLead,
);

router.delete(
  "/:id/permanent",
  checkAuth(),
  requirePermission("lead:delete:permanent"),
  LeadControllers.permanentlyDeleteLead,
);

export const LeadRoutes = router;
