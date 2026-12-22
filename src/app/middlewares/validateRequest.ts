import { NextFunction, Request, Response } from "express";
import { ZodTypeAny } from "zod";

// ZodTypeAny (not AnyZodObject) so schemas wrapped in .refine()/.transform()
// (ZodEffects) are accepted too — only parseAsync is used here.
export const validateRequest = (zodSchema: ZodTypeAny) => async (req: Request, res: Response, next: NextFunction) => {
   try {
    console.log("form validation request :",req.body)
      if (req.body.data) {
         req.body = JSON.parse(req.body.data);
      }
      req.body = await zodSchema.parseAsync(req.body)
      next()
   } catch (error) {
      next(error)
   }
}