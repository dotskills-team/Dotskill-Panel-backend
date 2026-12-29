import { NextFunction, Request, Response } from "express";
import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";

import { ProjectServices } from "./project.service";
import { IProject } from "./project.interface";
import { sendResponse } from "../../utils/sendResponse";
import { catchAsync } from "../../utils/catchAsync";

const createProject = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await ProjectServices.createProject(
            req.body as Partial<IProject>,
            req.user as JwtPayload,
        );

        sendResponse(res, {
            statusCode: httpStatus.CREATED,
            success: true,
            message: "Project created successfully.",
            data: result.data,
        });
    },
);

const updateProject = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const projectId = req.params.id as string;

        const result = await ProjectServices.updateProject(
            projectId,
            req.body as Partial<IProject>,
            req.user as JwtPayload,
        );

        sendResponse(res, {
            statusCode: httpStatus.OK,
            success: true,
            message: "Project updated successfully.",
            data: result.data,
        });
    },
);

const deleteProjectPayment = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await ProjectServices.deleteProjectPayment(
            req.params.id as string,
            req.params.paymentId as string,
            req.user as JwtPayload,
        );

        sendResponse(res, {
            statusCode: httpStatus.OK,
            success: true,
            message: "Payment deleted successfully.",
            data: result.data,
        });
    },
);

const updateProjectStatus = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await ProjectServices.updateProjectStatus(
            req.params.id as string,
            req.body.status,
            req.user as JwtPayload,
        );

        sendResponse(res, {
            statusCode: httpStatus.OK,
            success: true,
            message: "Project status updated successfully.",
            data: result.data,
        });
    },
);

const getProjects = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await ProjectServices.getProjects(
            req.query as Record<string, string>,
            req.user as JwtPayload,
        );

        sendResponse(res, {
            statusCode: httpStatus.OK,
            success: true,
            message: "Projects retrieved successfully.",
            data: result.data,
            meta: result.meta,
            stats: result.stats,
        });
    },
);

const getProjectById = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await ProjectServices.getProjectById(
            req.params.id as string,
            req.user as JwtPayload,
        );

        sendResponse(res, {
            statusCode: httpStatus.OK,
            success: true,
            message: "Project retrieved successfully.",
            data: result.data,
        });
    },
);

const getDeletedProjects = catchAsync(
    async (
        req: Request,
        res: Response,
        _next: NextFunction,
    ) => {
        const result =
            await ProjectServices.getDeletedProjects(
                req.query as Record<string, string>,
                req.user as JwtPayload,
            );

        sendResponse(res, {
            statusCode: httpStatus.OK,
            success: true,
            message: "Deleted projects retrieved successfully.",
            data: result.data,
        });
    },
);

// const updateProject = catchAsync(
//     async (
//         req: Request,
//         res: Response,
//         _next: NextFunction,
//     ) => {
//         const projectId = req.params.id as string;

//         const result = await ProjectServices.updateProject(
//             projectId,
//             req.body as Partial<IProject>,
//         );

//         sendResponse(res, {
//             statusCode: httpStatus.OK,
//             success: true,
//             message: "Project updated successfully.",
//             data: result.data,
//         });
//     },
// );

const softDeleteProject = catchAsync(
    async (
        req: Request,
        res: Response,
        _next: NextFunction,
    ) => {
        const projectId = req.params.id as string;

        const result =
            await ProjectServices.softDeleteProject(
                projectId,
                req.user as JwtPayload,
            );

        sendResponse(res, {
            statusCode: httpStatus.OK,
            success: true,
            message: "Project moved to trash successfully.",
            data: result.data,
        });
    },
);

const restoreProject = catchAsync(
    async (
        req: Request,
        res: Response,
        _next: NextFunction,
    ) => {
        const projectId = req.params.id as string;

        const result =
            await ProjectServices.restoreProject(
                projectId
            );

        sendResponse(res, {
            statusCode: httpStatus.OK,
            success: true,
            message: "Project restored successfully.",
            data: result.data,
        });
    },
);

const sendProjectInvoice = catchAsync(async (req: Request, res: Response) => {
    const { id } = req.params ;
    const { pdfBase64 } = req.body;

    const result = await ProjectServices.sendProjectInvoice(id as string , pdfBase64);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Invoice sent to client successfully.",
        data: result.data,
    });
});

const permanentDeleteProject = catchAsync(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const decodedToken = req.user as JwtPayload;

    const result = await ProjectServices.permanentlyDeleteProject(
      id as string,
      decodedToken,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Project permanently deleted successfully.",
      data: result.data,
    });
  },
);

const getMyAssignedProjects = catchAsync(
  async (req: Request, res: Response, _next: NextFunction) => {
    const result = await ProjectServices.getMyAssignedProjects(
      req.user as JwtPayload,
      req.query as Record<string, string>,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Assigned projects retrieved successfully.",
      data: result.data,
      meta: result.meta,
      stats: result.stats,
    });
  },
);

const getMyCommissions = catchAsync(
  async (req: Request, res: Response, _next: NextFunction) => {
    const result = await ProjectServices.getMyCommissions(
      req.user as JwtPayload,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Commissions retrieved successfully.",
      data: result.data,
      stats: result.stats,
    });
  },
);

export const ProjectControllers = {
    createProject,
    getProjects,
    getDeletedProjects,
    getProjectById,
    updateProject,
    deleteProjectPayment,
    updateProjectStatus,
    softDeleteProject,
    restoreProject,
    sendProjectInvoice,
    permanentDeleteProject,
    getMyAssignedProjects,
    getMyCommissions,
};