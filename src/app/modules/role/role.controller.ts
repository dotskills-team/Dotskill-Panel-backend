import { StatusCodes } from "http-status-codes";

import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { PERMISSION_CATALOG, ALL_PERMISSIONS } from "./permission.catalog";
import { Request } from "express";
import { RoleService, RoleActor } from "./role.service";

const actorOf = (req: Request): RoleActor => ({
  userId: req.user.userId,
  role: req.user.role,
  permissions: req.user.permissions,
});

const listRoles = catchAsync(async (req, res) => {
  const result = await RoleService.listRoles();

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Roles retrieved successfully",
    data: result,
  });
});

const listRoleOptions = catchAsync(async (req, res) => {
  const result = await RoleService.listRoleOptions();

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Role options retrieved successfully",
    data: result,
  });
});

const getCatalog = catchAsync(async (req, res) => {
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Permission catalog retrieved successfully",
    data: { resources: PERMISSION_CATALOG, permissions: ALL_PERMISSIONS },
  });
});

const createRole = catchAsync(async (req, res) => {
  const result = await RoleService.createRole(req.body, actorOf(req));

  sendResponse(res, {
    statusCode: StatusCodes.CREATED,
    success: true,
    message: "Role created successfully",
    data: result,
  });
});

const updateRole = catchAsync(async (req, res) => {
  const { id } = req.params;
  if (typeof id !== "string") {
    throw new Error("Invalid role id");
  }

  const result = await RoleService.updateRole(id, req.body, actorOf(req));

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Role updated successfully",
    data: result,
  });
});

const deleteRole = catchAsync(async (req, res) => {
  const { id } = req.params;
  if (typeof id !== "string") {
    throw new Error("Invalid role id");
  }

  await RoleService.deleteRole(id, actorOf(req));

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Role deleted successfully",
    data: undefined,
  });
});

export const RoleControllers = {
  listRoles,
  listRoleOptions,
  getCatalog,
  createRole,
  updateRole,
  deleteRole,
};
