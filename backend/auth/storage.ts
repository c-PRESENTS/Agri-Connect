import { users, type User, type UpsertUser, type UpdateProfileInput } from "@shared/models/auth";
import { db } from "../config/db";
import { count, eq } from "drizzle-orm";

export interface IAuthStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByPhone(phone: string): Promise<User | undefined>;
  getUserByGoogleId(googleId: string): Promise<User | undefined>;
  getUserByReplitId(replitId: string): Promise<User | undefined>;
  upsertUser(user: UpsertUser): Promise<User>;
  createUser(user: UpsertUser): Promise<User>;
  linkReplitIdentity(id: string, replitId: string): Promise<User | undefined>;
  markEmailVerified(id: string): Promise<User | undefined>;
  updateProfile(id: string, updates: UpdateProfileInput): Promise<User | undefined>;
  switchAccountMode(id: string, mode: "buyer" | "seller"): Promise<User | undefined>;
  countUsersByRole(role: "buyer" | "farmer" | "logistics" | "admin"): Promise<number>;
}

class AuthStorage implements IAuthStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
    return user;
  }

  async getUserByPhone(phone: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.phone, phone));
    return user;
  }

  async getUserByGoogleId(googleId: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.googleId, googleId));
    return user;
  }

  async getUserByReplitId(replitId: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.replitId, replitId));
    return user;
  }

  async countUsersByRole(role: "buyer" | "farmer" | "logistics" | "admin"): Promise<number> {
    const [result] = await db
      .select({ value: count() })
      .from(users)
      .where(eq(users.role, role));
    return result?.value ?? 0;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(userData)
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email: userData.email,
          firstName: userData.firstName,
          lastName: userData.lastName,
          profileImageUrl: userData.profileImageUrl,
          passwordHash: userData.passwordHash,
          updatedAt: new Date(),
        },
      })
      .returning();
    return user;
  }

  async createUser(userData: UpsertUser): Promise<User> {
    const [user] = await db.insert(users).values(userData).returning();
    return user;
  }

  async linkReplitIdentity(id: string, replitId: string): Promise<User | undefined> {
    const [user] = await db
      .update(users)
      .set({ replitId, authMethod: "replit", updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async markEmailVerified(id: string): Promise<User | undefined> {
    const [user] = await db
      .update(users)
      .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async updateProfile(id: string, updates: UpdateProfileInput): Promise<User | undefined> {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }
    if (updates.role === "farmer") patch.sellerEnabled = true;
    const [user] = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async switchAccountMode(id: string, mode: "buyer" | "seller"): Promise<User | undefined> {
    const [user] = await db
      .update(users)
      .set({
        role: mode === "seller" ? "farmer" : "buyer",
        ...(mode === "seller" ? { sellerEnabled: true } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    return user;
  }
}

export const authStorage = new AuthStorage();
