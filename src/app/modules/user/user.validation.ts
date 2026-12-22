import { z } from "zod";
import { Gender, PaymentMethod, UserStatus } from "./user.interface";
import { Types } from "mongoose";

const statusValues = Object.values(UserStatus) as [UserStatus, ...UserStatus[]];

// Roles are dynamic (DB-backed Role collection, see modules/role) — the string
// is validated for shape here and for existence in the user service.
const dynamicRole = z
  .string({ invalid_type_error: "Role must be a string." })
  .trim()
  .min(2, "Role must be at least 2 characters")
  .max(50, "Role must be at most 50 characters");

export const emailSchema = z
  .string({ invalid_type_error: "Email must be a string." })
  .trim()
  .toLowerCase()
  .email({ message: "Invalid email address format." })
  .min(5, { message: "Email must be at least 5 characters long." })
  .max(100, { message: "Email cannot exceed 100 characters." });

export const passwordSchema = z
  .string({ invalid_type_error: "Password must be a string." })
  .min(8, { message: "Password must be at least 8 characters long." })

export const phoneSchema = z
  .string({ invalid_type_error: "Phone number must be a string." })

const genderValues = Object.values(Gender) as [Gender, ...Gender[]];

const paymentMethodValues = Object.values(PaymentMethod) as [
  PaymentMethod,
  ...PaymentMethod[],
];

export const objectIdSchema = z
  .string({ invalid_type_error: "Id must be a string." })
  .refine((val) => Types.ObjectId.isValid(val), {
    message: "Invalid MongoDB ObjectId.",
  });

const nameSchema = (fieldName: string) =>
  z
    .string({ invalid_type_error: `${fieldName} must be a string.` })
    .trim()
    .min(2, { message: `${fieldName} must be at least 2 characters long.` })
    .max(50, { message: `${fieldName} cannot exceed 50 characters.` });

export const createUserValidationSchema = z
  .object({
    firstName: nameSchema("First name"),
    lastName: nameSchema("Last name"),
    email: emailSchema,
    password: passwordSchema,
    phone: phoneSchema.optional(),
    gender: z.enum(genderValues).optional(),

    dateOfBirth: z.coerce.date().optional(),

    salary: z.coerce
      .number({
        invalid_type_error: "Salary must be a number.",
      })
      .min(0, "Salary cannot be negative.")
      .optional(),

    paymentMethod: z.enum(paymentMethodValues).optional(),

    paymentAccount: z
      .object({
        accountHolderName: z.string().trim().min(2).max(100),

        accountNumber: z.string().trim().min(5).max(50),
      })
      .optional(),

    bankAccount: z
      .object({
        accountHolderName: z.string().trim().min(2).max(100),

        accountNumber: z.string().trim().min(5).max(50),

        bankName: z.string().trim().min(2).max(100),

        branchName: z.string().trim().max(100).optional(),

        routingNumber: z.string().trim().max(50).optional(),
      })
      .optional(),
    avatar: z
      .string()

      .optional(),
    address: z
      .string()
      .trim()
      .max(200, { message: "Address cannot exceed 200 characters." })
      .optional(),
    bio: z
      .string()
      .trim()
      .max(500, { message: "Bio cannot exceed 500 characters." })
      .optional(),
    role: dynamicRole.optional(),
    designation: z.string().trim().max(100).optional(),
    department: z.string().trim().max(100).optional(),
    joiningDate: z.coerce.date().optional(),
    reportingManager: objectIdSchema.optional(),
  })
  .strict();

export const updateUserValidationSchema = z
  .object({
    firstName: nameSchema("First name").optional(),
    lastName: nameSchema("Last name").optional(),
    phone: phoneSchema.optional(),
    avatar: z
      .string()

      .optional(),
    role: dynamicRole.optional(),
    address: z
      .string()
      .trim()
      .max(200, { message: "Address cannot exceed 200 characters." })
      .optional(),
    gender: z.enum(genderValues).optional(),

    dateOfBirth: z.coerce.date().optional(),

    salary: z.coerce
      .number({
        invalid_type_error: "Salary must be a number.",
      })
      .min(0, "Salary cannot be negative.")
      .optional(),

    paymentMethod: z.enum(paymentMethodValues).optional(),

    paymentAccount: z
      .object({
        accountHolderName: z.string().trim().min(2).max(100),

        accountNumber: z.string().trim().min(5).max(50),
      })
      .optional(),

    bankAccount: z
      .object({
        accountHolderName: z.string().trim().min(2).max(100),

        accountNumber: z.string().trim().min(5).max(50),

        bankName: z.string().trim().min(2).max(100),

        branchName: z.string().trim().max(100).optional(),

        routingNumber: z.string().trim().max(50).optional(),
      })
      .optional(),
    bio: z
      .string()
      .trim()
      .max(500, { message: "Bio cannot exceed 500 characters." })
      .optional(),
    designation: z.string().trim().max(100).optional(),
    department: z.string().trim().max(100).optional(),
    joiningDate: z.coerce.date().optional(),
    reportingManager: objectIdSchema.optional(),
  })
  .strict();

export const updateProfileValidationSchema = z
  .object({
    firstName: nameSchema("First name").optional(),
    lastName: nameSchema("Last name").optional(),
    phone: phoneSchema.optional(),
    avatar: z
      .string()
      .url({ message: "Avatar must be a valid URL." })
      .optional(),
    address: z
      .string()
      .trim()
      .max(200, { message: "Address cannot exceed 200 characters." })
      .optional(),
    bio: z
      .string()
      .trim()
      .max(500, { message: "Bio cannot exceed 500 characters." })
      .optional(),
  })
  .strict();

export const changePasswordValidationSchema = z
  .object({
    oldPassword: z.string({
      invalid_type_error: "Old password must be a string.",
    }),
    newPassword: passwordSchema,
  })
  .strict()
  .refine((data) => data.oldPassword !== data.newPassword, {
    message: "New password must be different from the old password.",
    path: ["newPassword"],
  });

export const updateRoleValidationSchema = z
  .object({
    role: z
      .string({ required_error: "Role is required." })
      .trim()
      .min(2, "Role must be at least 2 characters")
      .max(50, "Role must be at most 50 characters"),
  })
  .strict();

export const updateStatusValidationSchema = z
  .object({
    status: z.enum(statusValues, {
      required_error: "Status is required.",
      invalid_type_error: `Status must be one of: ${statusValues.join(", ")}`,
    }),
  })
  .strict();

export type CreateUserInput = z.infer<typeof createUserValidationSchema>;
export type UpdateUserInput = z.infer<typeof updateUserValidationSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileValidationSchema>;
export type ChangePasswordInput = z.infer<
  typeof changePasswordValidationSchema
>;
export type UpdateRoleInput = z.infer<typeof updateRoleValidationSchema>;
export type UpdateStatusInput = z.infer<typeof updateStatusValidationSchema>;
