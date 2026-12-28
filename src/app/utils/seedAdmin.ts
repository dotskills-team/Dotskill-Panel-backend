import bcrypt from "bcryptjs";
import { envVars } from "../config/env";
import { User } from "../modules/user/user.model";
import { Role } from "../modules/user/user.interface";

/**
 * Creates the first Super Admin from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD.
 * Does nothing when one already exists, so changing these variables later does
 * not change an existing account.
 */
export const seedAdmin = async () => {
  try {
    const adminExists = await User.findOne({ role: Role.SUPER_ADMIN });

    if (adminExists) {
      console.log("✅ Super Admin already exists");
      return;
    }

    const { SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD } = envVars;
    if (!SUPER_ADMIN_EMAIL || !SUPER_ADMIN_PASSWORD) {
      console.error("❌ No Super Admin created: set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD");
      return;
    }

    const hashedPassword = await bcrypt.hash(SUPER_ADMIN_PASSWORD, Number(envVars.BCRYPT_SALT_ROUND));
    const superAdmin = await User.create({
      fullName: "Super Admin",
      email: SUPER_ADMIN_EMAIL,
      password: hashedPassword,
      role: Role.SUPER_ADMIN,
      phone: "01700000000",
      address: "System Generated",
      isVerified: true,
    });

    console.log("🔥 Default super admin created:", superAdmin.email);
  } catch (error) {
    console.error("❌ Failed to seed super admin:", error);
  }
};
