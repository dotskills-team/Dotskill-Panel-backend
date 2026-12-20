import { Request } from "express";
import { StatusCodes } from "http-status-codes";
import AppError from "../../errorHelpers/appError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { AssetKind, SocialPlatform } from "./social-post.constant";
import { SocialActor } from "./social-post.interface";
import { SocialPostCalendarService } from "./social-post.calendar.service";
import { SocialPostReportService } from "./social-post.report.service";
import { SocialPostService } from "./social-post.service";

const actorOf = (req: Request): SocialActor => ({
  userId: req.user.userId,
  role: req.user.role,
});

const idParam = (req: Request, name = "id") => {
  const value = req.params[name];
  if (typeof value !== "string" || !/^[0-9a-fA-F]{24}$/.test(value)) {
    throw new AppError(StatusCodes.BAD_REQUEST, `Invalid ${name}`);
  }
  return value;
};

/* --------------------------------- posts --------------------------------- */

const getCalendar = catchAsync(async (req, res) => {
  const { from, to } = req.query as unknown as { from: string; to: string };
  const [calendar, statusCounts] = await Promise.all([
    SocialPostCalendarService.getCalendar(from, to),
    SocialPostCalendarService.getStatusCounts(from, to),
  ]);
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Social post calendar retrieved",
    data: { ...calendar, statusCounts },
  });
});

const getAllPosts = catchAsync(async (req, res) => {
  const { result, meta } = await SocialPostService.listPosts(req.query as never, actorOf(req));
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Social posts retrieved",
    meta,
    data: result,
  });
});

const getSinglePost = catchAsync(async (req, res) => {
  const result = await SocialPostService.getSinglePost(idParam(req));
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Social post retrieved",
    data: result,
  });
});

const createPost = catchAsync(async (req, res) => {
  const result = await SocialPostService.createPost(req.body, actorOf(req));
  sendResponse(res, {
    statusCode: StatusCodes.CREATED,
    success: true,
    message: "Social post created",
    data: result,
  });
});

const updatePost = catchAsync(async (req, res) => {
  const result = await SocialPostService.updatePost(idParam(req), req.body, actorOf(req));
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Social post updated",
    data: result,
  });
});

const toggleAsset = catchAsync(async (req, res) => {
  const { asset, ready } = req.body as { asset: AssetKind; ready: boolean };
  const result = await SocialPostService.toggleAsset(idParam(req), asset, ready, actorOf(req));
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: `Post ${asset} marked ${ready ? "ready" : "not ready"}`,
    data: result,
  });
});

const setPostedTo = catchAsync(async (req, res) => {
  const { platforms } = req.body as { platforms: SocialPlatform[] };
  const result = await SocialPostService.setPostedTo(idParam(req), platforms, actorOf(req));
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Posted-to platforms updated",
    data: result,
  });
});

const deletePost = catchAsync(async (req, res) => {
  await SocialPostService.deletePost(idParam(req));
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Social post deleted",
    data: null,
  });
});

/* -------------------------------- reports -------------------------------- */

const getReport = catchAsync(async (req, res) => {
  const result = await SocialPostReportService.getReport(req.query as never);
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Social post report retrieved",
    data: result,
  });
});

/* ----------------------------- special days ------------------------------ */

const listSpecialDays = catchAsync(async (_req, res) => {
  const result = await SocialPostService.listSpecialDays();
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Special days retrieved",
    data: result,
  });
});

const createSpecialDay = catchAsync(async (req, res) => {
  const result = await SocialPostService.createSpecialDay(req.body, actorOf(req));
  sendResponse(res, {
    statusCode: StatusCodes.CREATED,
    success: true,
    message: "Special day added",
    data: result,
  });
});

const updateSpecialDay = catchAsync(async (req, res) => {
  const result = await SocialPostService.updateSpecialDay(idParam(req), req.body);
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Special day updated",
    data: result,
  });
});

const deleteSpecialDay = catchAsync(async (req, res) => {
  await SocialPostService.deleteSpecialDay(idParam(req));
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Special day deleted",
    data: null,
  });
});

export const SocialPostController = {
  getCalendar,
  getAllPosts,
  getSinglePost,
  createPost,
  updatePost,
  toggleAsset,
  setPostedTo,
  deletePost,
  getReport,
  listSpecialDays,
  createSpecialDay,
  updateSpecialDay,
  deleteSpecialDay,
};
