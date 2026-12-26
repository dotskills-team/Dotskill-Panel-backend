import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { requirePermission } from "../../middlewares/requirePermission";
import { validateRequest } from "../../middlewares/validateRequest";
import { validateQuery } from "../../middlewares/validateQuery";
import { AttendanceController } from "./attendance.controller";
import {
  createAttendanceZodSchema,
  exportReportsQuerySchema,
  listAttendanceQuerySchema,
  monthQuerySchema,
  reportZodSchema,
  summaryQuerySchema,
  updateAttendanceZodSchema,
} from "./attendance.validation";

const router = Router();

const everyone = checkAuth();
// Own check-in/out, breaks and records: needs the self-service grant.
const mine = [everyone, requirePermission("attendance:my:manage")];

/* ------------------------------ staff actions ----------------------------- */

router.post("/check-in", ...mine, AttendanceController.checkIn);
router.post("/check-out", ...mine, AttendanceController.checkOut);
router.post("/break/start", ...mine, AttendanceController.startBreak);
router.post("/break/end", ...mine, AttendanceController.endBreak);

router.put("/me/today/report", ...mine, validateRequest(reportZodSchema), AttendanceController.submitReport);

router.get("/me/today", ...mine, AttendanceController.getToday);
router.get("/me", ...mine, validateQuery(monthQuerySchema), AttendanceController.getMyMonth);

/* --------------------------- admin / manager only -------------------------- */

router.get("/reports/export", everyone, requirePermission("attendance:view"), validateQuery(exportReportsQuerySchema), AttendanceController.exportReports);

router.get("/summary", everyone, requirePermission("attendance:view"), validateQuery(summaryQuerySchema), AttendanceController.getSummary);

router.get("/", everyone, requirePermission("attendance:view"), validateQuery(listAttendanceQuerySchema), AttendanceController.list);

router.post("/", everyone, requirePermission("attendance:update"), validateRequest(createAttendanceZodSchema), AttendanceController.create);

router.patch("/:id", everyone, requirePermission("attendance:update"), validateRequest(updateAttendanceZodSchema), AttendanceController.update);

export const AttendanceRoutes = router;
