import { Types } from "mongoose";
import { PostStatus, SocialPlatform } from "./social-post.constant";

export interface ISocialPost {
  _id?: Types.ObjectId;
  /** Calendar day as "YYYY-MM-DD" (stored as a string to dodge timezone drift). */
  date: string;
  title?: string;
  platforms: SocialPlatform[];
  imageLink: string;
  videoLink: string;
  contentLink: string;
  imageReady: boolean;
  videoReady: boolean;
  contentReady: boolean;
  status: PostStatus;
  note: string;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ISocialSpecialDay {
  _id?: Types.ObjectId;
  /** Calendar day as "YYYY-MM-DD". */
  date: string;
  name: string;
  createdBy?: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

/** The logged-in user as carried in the access token. */
export interface SocialActor {
  userId: string;
  role: string;
}
