import { Schema, model } from "mongoose";
import { PostStatus, SocialPlatform } from "./social-post.constant";
import { ISocialPost, ISocialSpecialDay } from "./social-post.interface";

const dayMatch = /^\d{4}-\d{2}-\d{2}$/;

const socialPostSchema = new Schema<ISocialPost>(
  {
    date: { type: String, required: true, match: [dayMatch, "Date must be YYYY-MM-DD"] },
    title: { type: String, trim: true, maxlength: 200 },
    platforms: {
      type: [{ type: String, enum: Object.values(SocialPlatform) }],
      // "Posted to" starts empty and is ticked after the assets are ready.
      default: [],
    },
    imageLink: { type: String, trim: true, default: "" },
    videoLink: { type: String, trim: true, default: "" },
    contentLink: { type: String, trim: true, default: "" },
    imageReady: { type: Boolean, default: false },
    videoReady: { type: Boolean, default: false },
    contentReady: { type: Boolean, default: false },
    status: { type: String, enum: Object.values(PostStatus), default: PostStatus.DRAFT },
    note: { type: String, trim: true, maxlength: 2000, default: "" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false },
);

socialPostSchema.index({ date: 1 });
socialPostSchema.index({ date: 1, status: 1 });
socialPostSchema.index({ status: 1, createdAt: -1 });

/** A special day (বিজয় দিবস, ঈদ, ...) shown on the calendar. */
const socialSpecialDaySchema = new Schema<ISocialSpecialDay>(
  {
    date: { type: String, required: true, match: [dayMatch, "Date must be YYYY-MM-DD"] },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false },
);

socialSpecialDaySchema.index({ date: 1, name: 1 }, { unique: true });

export const SocialPost = model<ISocialPost>("SocialPost", socialPostSchema);
export const SocialSpecialDay = model<ISocialSpecialDay>("SocialSpecialDay", socialSpecialDaySchema);
