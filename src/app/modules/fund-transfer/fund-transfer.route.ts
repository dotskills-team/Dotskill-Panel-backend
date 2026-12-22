import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { FundTransferController } from "./fund-transfer.controller";
import { createFundTransferZodSchema } from "./fund-transfer.validation";

const router = Router();

router.post(
  "/",
  checkAuth(),
  requirePermission("fund-transfer:create"),
  validateRequest(createFundTransferZodSchema),
  FundTransferController.createFundTransfer,
);

router.get("/", checkAuth(), requirePermission("fund-transfer:view"), FundTransferController.getAllFundTransfers);

router.get("/:id", checkAuth(), requirePermission("fund-transfer:view"), FundTransferController.getSingleFundTransfer);

router.delete("/:id", checkAuth(), requirePermission("fund-transfer:delete"), FundTransferController.deleteFundTransfer);

export const FundTransferRoutes = router;