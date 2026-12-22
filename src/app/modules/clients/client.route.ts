import { Router } from "express";
import type { AnyZodObject } from "zod";

import { ClientControllers } from "./client.controller";

import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";

import {
  addClientDocumentValidationSchema,
  addClientNoteValidationSchema,
  assignClientManagerValidationSchema,
  createClientValidationSchema,
  updateClientStatusValidationSchema,
  updateClientValidationSchema,
  updateCreditedToValidationSchema,
} from "./client.validation";

const router = Router();

router.post(
  "/create",
  checkAuth(),
  requirePermission("client:create"),
  validateRequest(createClientValidationSchema as unknown as AnyZodObject),
  ClientControllers.createClient,
);

router.get(
  "/",
  checkAuth(),
  requirePermission("client:view"),
  ClientControllers.getClients,
);

// Must be declared BEFORE "/:id"
router.get(
  "/credit-candidates",
  checkAuth(),
  requirePermission("client:credit:update"),
  ClientControllers.getCreditCandidates,
);

router.get(
  "/trash",
  checkAuth(),
  requirePermission("client:trash:view"),
  ClientControllers.getDeletedClients,
);

router.get(
  "/:id",
  checkAuth(),
  requirePermission("client:view"),
  ClientControllers.getClientById,
);

router.patch(
  "/:id",
  checkAuth(),
  requirePermission("client:update"),
  validateRequest(updateClientValidationSchema as unknown as AnyZodObject),
  ClientControllers.updateClient,
);

// Admins and the marketing & sales lead may change who a client is credited to
router.patch(
  "/:id/credited-to",
  checkAuth(),
  requirePermission("client:credit:update"),
  validateRequest(
    updateCreditedToValidationSchema as unknown as AnyZodObject,
  ),
  ClientControllers.updateCreditedTo,
);

router.patch(
  "/:id/status",
  checkAuth(),
  requirePermission("client:update"),
  validateRequest(
    updateClientStatusValidationSchema as unknown as AnyZodObject,
  ),
  ClientControllers.updateClientStatus,
);

router.patch(
  "/:id/assign",
  checkAuth(),
  requirePermission("client:assign"),
  validateRequest(
    assignClientManagerValidationSchema as unknown as AnyZodObject,
  ),
  ClientControllers.assignClientManager,
);

router.post(
  "/:id/notes",
  checkAuth(),
  requirePermission("client:note:create"),
  validateRequest(addClientNoteValidationSchema as unknown as AnyZodObject),
  ClientControllers.addNote,
);

router.post(
  "/:id/documents",
  checkAuth(),
  requirePermission("client:document:create"),
  validateRequest(addClientDocumentValidationSchema as unknown as AnyZodObject),
  ClientControllers.addDocument,
);

router.patch(
  "/:id/restore",
  checkAuth(),
  requirePermission("client:restore"),
  ClientControllers.restoreClient,
);

router.patch(
  "/:id/soft-delete",
  checkAuth(),
  requirePermission("client:delete"),
  ClientControllers.softDeleteClient,
);

router.delete(
  "/:id/permanent",
  checkAuth(),
  requirePermission("client:delete:permanent"),
  ClientControllers.permanentlyDeleteClient,
);

export const ClientRoutes = router;
