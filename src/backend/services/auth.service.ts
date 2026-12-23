import { toPlain } from "../models/plain";
import { comparePassword, hashPassword, signToken } from "@/lib/auth";
import { UserRole } from "@/lib/definitions";
import { Transaction } from "sequelize";
import { sequelize } from "../db/database";
import { User } from "../models";
import { loginThrottle, retryMessage } from "../lib/login-throttle";
import {
  ChangePasswordData,
  ChangePasswordSchema,
  UserFormUpdateSchema,
  UserSchema,
} from "../schemas/zodSchemas";
import { handleServiceError } from "./errorHandler";

export class AuthenticationError extends Error {}

/** Too many failed logins; the route answers 429 with Retry-After. */
export class LoginThrottledError extends AuthenticationError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterMs: number) {
    super(retryMessage(retryAfterMs));
    this.retryAfterSeconds = Math.ceil(retryAfterMs / 1000);
  }
}

/**
 * A bcrypt hash (cost 10, same as real user hashes) of a random string no one
 * knows. Compared against when the username doesn't exist, so that path costs
 * the same time as a wrong password.
 */
const DUMMY_HASH = "$2b$10$ofTSaqLmcseZdwrXRC43QeilTMBycSGF.aRufaqHj2EZt/PFuMQ0W";

const toSafeUser = (user: User) => {
  const { passwordHash, ...safeUser } = toPlain(user);
  return safeUser;
};

export class AuthService {
  static async login(username: string, password: string, ip = "unknown") {
    const UserWithPassword = User.scope("withPassword");
    const searchUsername = username.includes("@")
      ? username.split("@")[0]
      : username;

    // Counted by the name that's looked up, so "admin@a" and "admin@b" share
    // one count instead of each getting their own tries.
    const retryAfterMs = loginThrottle.retryAfterMs(searchUsername, ip);
    if (retryAfterMs > 0) {
      throw new LoginThrottledError(retryAfterMs);
    }

    const user =
      (await UserWithPassword.findOne({ where: { username: searchUsername } })) ||
      (await UserWithPassword.findOne({ where: { username } }));

    // Always run one bcrypt comparison so an unknown username takes as long as
    // a wrong password; otherwise response time reveals which usernames exist.
    const isValid = await comparePassword(
      password,
      user?.passwordHash ?? DUMMY_HASH,
    );
    if (!user || !isValid) {
      loginThrottle.recordFailure(searchUsername, ip);
      throw new AuthenticationError("Invalid email or password");
    }
    loginThrottle.recordSuccess(searchUsername, ip);

    // Checked after the password so this can't reveal which usernames exist.
    if (user.isActive === false) {
      throw new AuthenticationError("This account has been deactivated");
    }
    // A role the app no longer has, such as the old Delivery role, gets no
    // session: every page would refuse it anyway.
    if (!(Object.values(UserRole) as string[]).includes(user.role)) {
      throw new AuthenticationError("This account can't sign in");
    }

    const plainUser = toSafeUser(user);
    const userDTO = {
      ...plainUser,
      email: username,
    };

    const token = await signToken(userDTO);
    return { token, user: userDTO };
  }

  static async me(userId: number) {
    const user = await User.findByPk(userId, {
      attributes: { exclude: ["passwordHash"] },
    });
    return user ? toPlain(user) : undefined;
  }

  static async getUsers() {
    const users = await User.findAll({
      attributes: { exclude: ["passwordHash"] },
      order: [["userId", "ASC"]],
    });
    return users.map((user) => toPlain(user));
  }

  static async getUserById(id: number | string) {
    const user = await User.findByPk(Number(id), {
      attributes: { exclude: ["passwordHash"] },
    });
    return user ? toPlain(user) : undefined;
  }

  static async createUser(input: {
    name: string;
    username: string;
    password?: string;
    role: string;
  }) {
    const { password, ...fields } = UserSchema.parse(input);
    const passwordHash = await hashPassword(password);
    try {
      return toSafeUser(await User.create({ ...fields, passwordHash }));
    } catch (error) {
      handleServiceError(error);
    }
  }

  /**
   * Edits a user. The last active Admin can't be deactivated or given another
   * role, because only an Admin can manage users.
   */
  static async updateUser(id: number | string, input: unknown) {
    const validatedData = UserFormUpdateSchema.parse(input);

    return await sequelize.transaction(async (t) => {
      // Locked so two Admins can't be removed at the same moment, each counting
      // on the other to stay.
      const admins = await User.findAll({
        where: { role: UserRole.ADMIN, isActive: true },
        order: [["userId", "ASC"]],
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      const user = await User.findByPk(Number(id), { transaction: t });
      if (!user) throw new Error("User not found");

      const staysAdmin =
        validatedData.role === UserRole.ADMIN &&
        validatedData.isActive !== false;
      if (
        !staysAdmin &&
        admins.length === 1 &&
        admins[0].userId === user.userId
      ) {
        throw new Error(
          "Can't deactivate or change the role of the last active Admin",
        );
      }

      // Old sessions shouldn't come back to life if the account is reactivated.
      const activeChanged =
        validatedData.isActive !== undefined &&
        validatedData.isActive !== user.isActive;

      try {
        await user.update(validatedData, { transaction: t });
      } catch (error) {
        handleServiceError(error);
      }
      if (activeChanged) {
        await AuthService.revokeSessions(user.userId, t);
        await user.reload({ transaction: t });
      }
      return toPlain(user);
    });
  }

  /** Cancels every session the user has, on every device. */
  static async revokeSessions(userId: number, transaction?: Transaction) {
    await User.increment("tokenVersion", { where: { userId }, transaction });
  }

  static async changePassword(id: number, input: ChangePasswordData) {
    const validatedData = ChangePasswordSchema.parse(input);
    const user = await User.findByPk(id);
    if (!user) throw new Error("User not found");
    await user.update({
      passwordHash: await hashPassword(validatedData.password),
    });
    await AuthService.revokeSessions(user.userId);
    return toSafeUser(user);
  }
}
