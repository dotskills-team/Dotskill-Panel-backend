import { z } from "zod";

export const payCommissionValidationSchema = z.object({
  amount: z.number().min(0.01, "Payment amount must be greater than 0"),
  financialAccountId: z.string().min(1, "Financial account is required"),
  paymentDate: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid payment date"),
  note: z.string().trim().max(500).optional(),
});

export type PayCommissionInput = z.infer<typeof payCommissionValidationSchema>;
