import { Types } from "mongoose";
import AppError from "../../errorHelpers/appError";
import { QueryBuilder } from "../../utils/QueryBuilder";
import { AssetKind, MIN_READY_ASSETS, PostStatus, SocialPlatform } from "./social-post.constant";
import { SocialActor } from "./social-post.interface";
import { SocialPost, SocialSpecialDay } from "./social-post.model";
import { ASSET_FLAG, deriveStatus, isPublishable, parseDay } from "./social-post.utils";

const populateOptions = [
  { path: "createdBy", select: "firstName lastName email role" },
  { path: "updatedBy", select: "firstName lastName email role" },
];

type PostPayload = {
  date?: string;
  title?: string;
  imageLink?: string;
  videoLink?: string;
  contentLink?: string;
  note?: string;
};

const notFound = () => new AppError(404, "Post not found");

const oid = (userId: string) => new Types.ObjectId(userId);

const loadPost = async (id: string) => {
  const post = await SocialPost.findById(id);
  if (!post) throw notFound();
  return post;
};

/* -------------------------------------------------------------------------- */
/* Posts                                                                       */
/* -------------------------------------------------------------------------- */

const createPost = async (payload: PostPayload, actor: SocialActor) => {
  if (!payload.date) throw new AppError(400, "A date is required");
  // Fail early on a nonsense calendar day (regex alone allows 2026-13-45).
  parseDay(payload.date);

  const post = await SocialPost.create({
    date: payload.date,
    title: payload.title,
    platforms: [],
    imageLink: payload.imageLink ?? "",
    videoLink: payload.videoLink ?? "",
    contentLink: payload.contentLink ?? "",
    note: payload.note ?? "",
    status: PostStatus.DRAFT,
    createdBy: oid(actor.userId),
    updatedBy: oid(actor.userId),
  });

  return SocialPost.findById(post._id).populate(populateOptions);
};

const listPosts = async (query: Record<string, string>, _actor: SocialActor) => {
  const filter: Record<string, unknown> = {};
  if (query.from || query.to) {
    filter.date = {};
    if (query.from) (filter.date as Record<string, unknown>).$gte = query.from;
    if (query.to) (filter.date as Record<string, unknown>).$lte = query.to;
  }
  if (query.platform) filter.platforms = query.platform;
  if (query.status) filter.status = query.status;
  if (query.searchTerm) {
    filter.$or = [
      { title: { $regex: query.searchTerm, $options: "i" } },
      { note: { $regex: query.searchTerm, $options: "i" } },
    ];
  }

  const queryBuilder = new QueryBuilder(SocialPost.find(filter).populate(populateOptions), query)
    .sort()
    .paginate()
    .fields();

  const result = await queryBuilder.modelQuery;
  const meta = await queryBuilder.getMeta();
  return { result, meta };
};

const getSinglePost = async (id: string) => {
  const post = await SocialPost.findById(id).populate(populateOptions);
  if (!post) throw notFound();
  return post;
};

const updatePost = async (id: string, payload: PostPayload, actor: SocialActor) => {
  const post = await loadPost(id);

  if (payload.date !== undefined) parseDay(payload.date);

  if (payload.date !== undefined) post.date = payload.date;
  if (payload.title !== undefined) post.title = payload.title;

  // Swapping an asset link invalidates its "ready" mark: the tick means the
  // linked file is final, so a new link has to be re-checked.
  if (payload.imageLink !== undefined && payload.imageLink !== post.imageLink) {
    post.imageLink = payload.imageLink;
    post.imageReady = false;
  }
  if (payload.videoLink !== undefined && payload.videoLink !== post.videoLink) {
    post.videoLink = payload.videoLink;
    post.videoReady = false;
  }
  if (payload.contentLink !== undefined && payload.contentLink !== post.contentLink) {
    post.contentLink = payload.contentLink;
    post.contentReady = false;
  }
  if (payload.note !== undefined) post.note = payload.note;

  post.status = deriveStatus(post);
  post.updatedBy = oid(actor.userId);
  await post.save();

  return SocialPost.findById(post._id).populate(populateOptions);
};

/**
 * Check / uncheck one asset. Checking an asset without its link is refused —
 * the tick means "the drive link is final".
 */
const toggleAsset = async (
  id: string,
  asset: AssetKind,
  ready: boolean,
  actor: SocialActor,
) => {
  const post = await loadPost(id);
  const flag = ASSET_FLAG[asset];
  const linkField = `${asset}Link` as "imageLink" | "videoLink" | "contentLink";

  if (ready && !post[linkField]?.trim()) {
    throw new AppError(400, `Add the ${asset} link before marking it ready`);
  }

  post[flag] = ready;
  post.status = deriveStatus(post);
  post.updatedBy = oid(actor.userId);
  await post.save();

  return SocialPost.findById(post._id).populate(populateOptions);
};

/**
 * Tick / untick the platforms the post has actually gone out on. This replaces
 * the old "mark as published" button: one tick (with any two of the three
 * assets ready) makes the post PUBLISHED, unticking everything puts it back to
 * READY_FOR_PUBLISH.
 */
const setPostedTo = async (id: string, platforms: SocialPlatform[], actor: SocialActor) => {
  const post = await loadPost(id);

  if (!isPublishable(post)) {
    throw new AppError(
      400,
      `At least ${MIN_READY_ASSETS} of image, video and content must be ready before posting`,
    );
  }

  post.platforms = [...new Set(platforms)];
  post.status = deriveStatus(post);
  post.updatedBy = oid(actor.userId);
  await post.save();

  return SocialPost.findById(post._id).populate(populateOptions);
};

const deletePost = async (id: string) => {
  const post = await loadPost(id);
  await post.deleteOne();
  return null;
};

/* -------------------------------------------------------------------------- */
/* Special days                                                                */
/* -------------------------------------------------------------------------- */

const listSpecialDays = async () => SocialSpecialDay.find().sort({ date: 1 });

const createSpecialDay = async (payload: { date: string; name: string }, actor: SocialActor) => {
  parseDay(payload.date);
  const duplicate = await SocialSpecialDay.findOne({ date: payload.date, name: payload.name });
  if (duplicate) throw new AppError(409, "This special day already exists on that date");

  return SocialSpecialDay.create({ ...payload, createdBy: oid(actor.userId) });
};

const updateSpecialDay = async (id: string, payload: { date: string; name: string }) => {
  parseDay(payload.date);
  const day = await SocialSpecialDay.findById(id);
  if (!day) throw new AppError(404, "Special day not found");

  const duplicate = await SocialSpecialDay.findOne({
    _id: { $ne: day._id },
    date: payload.date,
    name: payload.name,
  });
  if (duplicate) throw new AppError(409, "This special day already exists on that date");

  day.date = payload.date;
  day.name = payload.name;
  await day.save();
  return day;
};

const deleteSpecialDay = async (id: string) => {
  const day = await SocialSpecialDay.findByIdAndDelete(id);
  if (!day) throw new AppError(404, "Special day not found");
  return null;
};

export const SocialPostService = {
  createPost,
  listPosts,
  getSinglePost,
  updatePost,
  toggleAsset,
  setPostedTo,
  deletePost,
  listSpecialDays,
  createSpecialDay,
  updateSpecialDay,
  deleteSpecialDay,
};
