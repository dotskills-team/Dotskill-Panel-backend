import { StatusCodes } from "http-status-codes";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { AiService } from "./ai.service";
import { FOLLOWUP_API_SYNC_BATCHES, FOLLOWUP_API_SYNC_BUDGET_MS } from "./followup/followup.constant";
import { FollowUpService } from "./followup/followup.service";

const chat = catchAsync(async (req, res) => {
  const result = await AiService.chat(req.user, req.body);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "AI reply generated successfully",
    data: result,
  });
});

const syncFollowUpInsights = catchAsync(async (_req, res) => {
  const result = await FollowUpService.syncInsights({
    maxBatches: FOLLOWUP_API_SYNC_BATCHES,
    budgetMs: FOLLOWUP_API_SYNC_BUDGET_MS,
  });

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Lead follow-up analysis updated",
    data: result,
  });
});

export const AiController = { chat, syncFollowUpInsights };
