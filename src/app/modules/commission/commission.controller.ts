import { Request, Response } from "express";
import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";

import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { CommissionServices } from "./commission.service";

const getCommissions = catchAsync(async (_req: Request, res: Response) => {
  const result = await CommissionServices.getCommissions();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Commissions retrieved successfully.",
    data: result.data,
    stats: result.stats,
  });
});

const payCommission = catchAsync(async (req: Request, res: Response) => {
  const result = await CommissionServices.payCommission(
    req.params.projectId as string,
    req.body,
    req.user as JwtPayload,
  );

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Commission paid successfully.",
    data: result.data,
  });
});

const reverseCommissionPayment = catchAsync(async (req: Request, res: Response) => {
  const result = await CommissionServices.reverseCommissionPayment(
    req.params.paymentId as string,
    req.user as JwtPayload,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Commission payment reversed.",
    data: result.data,
  });
});

export const CommissionControllers = {
  getCommissions,
  payCommission,
  reverseCommissionPayment,
};
