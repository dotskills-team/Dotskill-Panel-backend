import { Schema } from "mongoose";

export const serviceCustomerSchema = new Schema(
  {
    name: { type: String, trim: true, default: "" },
    contactPerson: { type: String, trim: true, default: "" },
    phone: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },
  },
  { _id: false },
);
