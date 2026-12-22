
import httpStatus from "http-status-codes";
import bcryptjs from "bcryptjs";
import { Types } from "mongoose";
import { JwtPayload } from "jsonwebtoken";

import { IUser, Role, UserStatus } from "./user.interface";
import { User } from "./user.model";
import { RoleModel } from "../role/role.model";
import { userSearchableFields } from "./user.constants";
import AppError from "../../errorHelpers/appError";
import { envVars } from "../../config/env";
import { QueryBuilder } from "../../utils/QueryBuilder";
import { getPermissionsForRole, hasPermission } from "../../utils/permissions";

const PROTECTED_FIELDS: (keyof IUser | string)[] = [
  "password",
  "permissions",
  "status",
  "isVerified",
  "isDeleted",
  "deletedAt",
  "deletedBy",
  "createdBy",
  "updatedBy",
  "lastLogin",
  "passwordChangedAt",
  "email",
  "_id",
];

const stripProtectedFields = <T extends Record<string, any>>(
  payload: T,
): Partial<T> => {
  const sanitized: Record<string, any> = { ...payload };
  PROTECTED_FIELDS.forEach((field) => {
    delete sanitized[field as string];
  });
  return sanitized as Partial<T>;
};

const toObjectId = (id: string) => new Types.ObjectId(id);

const assertValidObjectId = (id: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid user id.");
  }
};

const assertUserExists = async (userId: string) => {
  assertValidObjectId(userId);

  const user = await User.findOne({ _id: userId, isDeleted: false });

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found.");
  }

  return user;
};

const countActiveSuperAdmins = async (excludeUserId: string) => {
  return User.countDocuments({
    role: Role.SUPER_ADMIN,
    isDeleted: false,
    status: UserStatus.ACTIVE,
    _id: { $ne: toObjectId(excludeUserId) },
  });
};

/**
 * A role name must either be one of the legacy system enum values (always
 * assignable, even before seedRoles has run) or an active Role document.
 * Unknown roles would otherwise be stored and fail closed with no permissions.
 */
const assertRoleAssignable = async (roleName: string) => {
  const isLegacySystemRole = (Object.values(Role) as string[]).includes(
    roleName,
  );
  if (isLegacySystemRole) return;

  const exists = await RoleModel.findOne({
    name: roleName,
    isDeleted: false,
  }).select("_id");
  if (!exists) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Role "${roleName}" does not exist.`,
    );
  }
};

/**
 * Only a Super Admin may hand out the SUPER_ADMIN role or change the role of
 * a Super Admin. Otherwise anyone delegated `user:create` / `user:role:update`
 * could promote themselves or an accomplice to the all-powerful role.
 */
const assertSuperAdminRoleGuard = (
  newRole: string,
  currentRole: string | undefined,
  decodedToken?: JwtPayload,
) => {
  if (!decodedToken) return; // internal call (seed), not a request
  if (decodedToken.role === Role.SUPER_ADMIN) return;

  if (newRole === Role.SUPER_ADMIN || currentRole === Role.SUPER_ADMIN) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Only a Super Admin can assign or change the Super Admin role.",
    );
  }
};

const buildDateFilter = (query: Record<string, string>) => {
  const dateFilter: Record<string, Date> = {};

  if (query["createdAt[gte]"]) {
    dateFilter.$gte = new Date(query["createdAt[gte]"]) as unknown as Date;
  }

  if (query["createdAt[lte]"]) {
    dateFilter.$lte = new Date(query["createdAt[lte]"]) as unknown as Date;
  }

  return Object.keys(dateFilter).length ? dateFilter : undefined;
};

const sanitizeQuery = (query: Record<string, string>) => {
  const sanitized = { ...query };
  delete sanitized["createdAt[gte]"];
  delete sanitized["createdAt[lte]"];
  return sanitized;
};

export interface IUserStats {
  totalCount: number;
  ACTIVE: number;
  INACTIVE: number;
  SUSPENDED: number;
}

const getUserStats = async (
  match: Record<string, any>,
): Promise<IUserStats> => {
  const [agg] = await User.aggregate([
    { $match: match },
    {
      $facet: {
        overview: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
            },
          },
        ],
        byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
      },
    },
  ]);

  const totalCount: number = agg?.overview?.[0]?.total ?? 0;

  const stats: IUserStats = {
    totalCount,
    ACTIVE: 0,
    INACTIVE: 0,
    SUSPENDED: 0,
  };

  for (const item of agg?.byStatus ?? []) {
    if (item._id in stats) {
      stats[item._id as UserStatus] = item.count;
    }
  }

  return stats;
};

const createUserService = async (
  payload: Partial<IUser>,
  decodedToken?: JwtPayload,
) => {
  const { email, password, role, ...rest } = payload;

  if (!email || !password) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Email and password are required.",
    );
  }

  const normalizedEmail = email.toLowerCase().trim();

  const isExistUser = await User.findOne({ email: normalizedEmail });

  if (isExistUser) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "A user already exists with this email.",
    );
  }

  const hashedPassword = await bcryptjs.hash(
    password,
    Number(envVars.BCRYPT_SALT_ROUND),
  );

  const assignedRole = role ?? Role.STAFF;
  await assertRoleAssignable(assignedRole);
  assertSuperAdminRoleGuard(assignedRole, undefined, decodedToken);

  const user = await User.create({
    ...rest,
    email: normalizedEmail,
    password: hashedPassword,
    role: assignedRole,
    passwordChangedAt: new Date(),
    createdBy: decodedToken?.userId
      ? toObjectId(decodedToken.userId)
      : undefined,
  });

  const userObj = user.toObject();
  delete userObj.password;

  return { data: userObj };
};

const getUsers = async (query: Record<string, string>) => {
  const dateFilter = buildDateFilter(query);

  const baseFilter: Record<string, any> = { isDeleted: false };

  if (dateFilter) {
    baseFilter.createdAt = dateFilter;
  }

  const queryBuilder = new QueryBuilder(
    User.find(baseFilter),
    sanitizeQuery(query),
  );

  const usersQuery = queryBuilder
    .filter()
    .search(userSearchableFields)
    .sort()
    .fields()
    .paginate();

  const [data, meta, stats] = await Promise.all([
    usersQuery.build(),
    queryBuilder.getMeta(),
    getUserStats(baseFilter),
  ]);

  return { data, meta, stats };
};

const getDeletedUsers = async (query: Record<string, string>) => {
  const dateFilter = buildDateFilter(query);

  const baseFilter: Record<string, any> = { isDeleted: true };

  if (dateFilter) {
    baseFilter.createdAt = dateFilter;
  }

  const queryBuilder = new QueryBuilder(
    User.find(baseFilter),
    sanitizeQuery(query),
  );

  const usersQuery = queryBuilder
    .filter()
    .search(userSearchableFields)
    .sort()
    .fields()
    .paginate();

  const [data, meta] = await Promise.all([
    usersQuery.build(),
    queryBuilder.getMeta(),
  ]);

  return { data, meta };
};

const getUserById = async (id: string) => {
  assertValidObjectId(id);

  const user = await User.findOne({ _id: id, isDeleted: false }).populate(
    "reportingManager",
    "firstName lastName email designation",
  );

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found.");
  }

  return { data: user };
};

const getMe = async (userId: string) => {
  const user = await User.findOne({ _id: userId, isDeleted: false }).populate(
    "reportingManager",
    "firstName lastName email designation",
  );

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found.");
  }

  // Effective permissions come from the assigned role (RBAC), replacing the
  // legacy per-user permissions array which is no longer used.
  const permissions = await getPermissionsForRole(user.role);
  const data = { ...user.toObject(), permissions };

  return { data };
};

const updateUser = async (
  userId: string,
  payload: Partial<IUser>,
  decodedToken: JwtPayload,
) => {
  const existingUser = await assertUserExists(userId);

  // Changing a role needs `user:role:update` (seeded to SUPER_ADMIN only).
  if (payload.role && !hasPermission(decodedToken, "user:role:update")) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "You do not have permission to change roles.",
    );
  }
  if (payload.role) {
    await assertRoleAssignable(payload.role);
    assertSuperAdminRoleGuard(payload.role, existingUser.role, decodedToken);
  }

  const sanitizedPayload = stripProtectedFields(payload);

  if (sanitizedPayload.paymentMethod === "CASH") {
    sanitizedPayload.paymentAccount = undefined;
    sanitizedPayload.bankAccount = undefined;
  }

  if (
    sanitizedPayload.paymentMethod === "BKASH" ||
    sanitizedPayload.paymentMethod === "NAGAD"
  ) {
    sanitizedPayload.bankAccount = undefined;
  }

  if (sanitizedPayload.paymentMethod === "BANK") {
    sanitizedPayload.paymentAccount = undefined;
  }

  const updatedUser = await User.findByIdAndUpdate(
    userId,
    {
      $set: {
        ...sanitizedPayload,
        updatedBy: toObjectId(decodedToken.userId),
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  return { data: updatedUser };
};

const updateProfile = async (
  payload: Partial<IUser>,
  decodedToken: JwtPayload,
) => {
  await assertUserExists(decodedToken.userId);

  const sanitizedPayload = stripProtectedFields(payload);

  const updatedUser = await User.findByIdAndUpdate(
    decodedToken.userId,
    {
      $set: {
        ...sanitizedPayload,
        updatedBy: toObjectId(decodedToken.userId),
      },
    },
    { new: true, runValidators: true },
  );

  return { data: updatedUser };
};

const updateUserRole = async (
  userId: string,
  role: string,
  decodedToken: JwtPayload,
) => {
  const user = await assertUserExists(userId);
  if (userId === decodedToken.userId) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "You cannot change your own role.",
    );
  }
  await assertRoleAssignable(role);
  assertSuperAdminRoleGuard(role, user.role, decodedToken);

  if (user.role === Role.SUPER_ADMIN && role !== Role.SUPER_ADMIN) {
    const remainingSuperAdmins = await countActiveSuperAdmins(userId);

    if (remainingSuperAdmins === 0) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Cannot change role. At least one Super Admin must remain in the system.",
      );
    }
  }

  const updatedUser = await User.findByIdAndUpdate(
    userId,
    {
      role,
      updatedBy: toObjectId(decodedToken.userId),
    },
    { new: true, runValidators: true },
  );

  return { data: updatedUser };
};

const updateUserStatus = async (
  userId: string,
  status: UserStatus,
  decodedToken: JwtPayload,
) => {
  const user = await assertUserExists(userId);

  if (userId === decodedToken.userId) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "You cannot change the status of your own account.",
    );
  }

  if (user.role === Role.SUPER_ADMIN && status !== UserStatus.ACTIVE) {
    const remainingSuperAdmins = await countActiveSuperAdmins(userId);

    if (remainingSuperAdmins === 0) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Cannot deactivate the last active Super Admin.",
      );
    }
  }

  const updatedUser = await User.findByIdAndUpdate(
    userId,
    {
      status,
      updatedBy: toObjectId(decodedToken.userId),
    },
    { new: true, runValidators: true },
  );

  return { data: updatedUser };
};

const changePassword = async (  userId: string,
  oldPassword: string,
  newPassword: string,
) => {
  const user = await User.findOne({ _id: userId, isDeleted: false }).select(
    "+password",
  );

  if (!user || !user.password) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found.");
  }

  const isPasswordMatched = await bcryptjs.compare(oldPassword, user.password);

  if (!isPasswordMatched) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Old password is incorrect.");
  }

  const hashedPassword = await bcryptjs.hash(
    newPassword,
    Number(envVars.BCRYPT_SALT_ROUND),
  );

  user.password = hashedPassword;
  user.passwordChangedAt = new Date();

  await user.save();

  return { data: null };
};

const updateLastLogin = async (userId: string) => {
  await User.findByIdAndUpdate(userId, { lastLogin: new Date() });
};

const softDeleteUser = async (userId: string, decodedToken: JwtPayload) => {
  const user = await assertUserExists(userId);

  if (userId === decodedToken.userId) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "You cannot delete your own account.",
    );
  }

  if (user.role === Role.SUPER_ADMIN) {
    const remainingSuperAdmins = await countActiveSuperAdmins(userId);

    if (remainingSuperAdmins === 0) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Cannot delete the last Super Admin.",
      );
    }
  }

  await User.findByIdAndUpdate(userId, {
    isDeleted: true,
    deletedAt: new Date(),
    deletedBy: toObjectId(decodedToken.userId),
    status: UserStatus.INACTIVE,
  });

  return { data: null };
};

const restoreUser = async (userId: string, decodedToken: JwtPayload) => {
  assertValidObjectId(userId);

  const user = await User.findOne({ _id: userId, isDeleted: true });

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "Deleted user not found.");
  }

  const updatedUser = await User.findByIdAndUpdate(
    userId,
    {
      isDeleted: false,
      deletedAt: null,
      deletedBy: null,
      status: UserStatus.ACTIVE,
      updatedBy: toObjectId(decodedToken.userId),
    },
    { new: true },
  );

  return { data: updatedUser };
};

const permanentlyDeleteUser = async (
  userId: string,
  decodedToken: JwtPayload,
) => {
  // user:delete:permanent is seeded to SUPER_ADMIN only.
  if (!hasPermission(decodedToken, "user:delete:permanent")) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Only a Super Admin can permanently delete a user.",
    );
  }

  if (userId === decodedToken.userId) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "You cannot permanently delete your own account.",
    );
  }

  assertValidObjectId(userId);

  const user = await User.findOne({ _id: userId, isDeleted: true });

  if (!user) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Only already soft-deleted users can be permanently deleted.",
    );
  }

  if (user.role === Role.SUPER_ADMIN) {
    const remainingSuperAdmins = await countActiveSuperAdmins(userId);

    if (remainingSuperAdmins === 0) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Cannot permanently delete the last Super Admin.",
      );
    }
  }

  await User.findByIdAndDelete(userId);

  return { data: null };
};

export const UserServices = {
  createUserService,

  getUsers,
  getDeletedUsers,
  getUserById,
  getMe,

  updateUser,
  updateProfile,
  updateUserRole,
  updateUserStatus,

  changePassword,
  updateLastLogin,
  softDeleteUser,
  restoreUser,
  permanentlyDeleteUser,
};