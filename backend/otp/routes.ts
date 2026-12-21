import type { Express, Request } from "express";
import { z, ZodError } from "zod";
import { fromZodError } from "zod-validation-error";
import { checkSendRateLimit, generateOtp, verifyOtp } from "./service";
import { isSmsConfigured, sendSms } from "./sms";
import { authStorage } from "../auth/storage";
import { regenerateSessionPreservingGuestCart } from "../auth";
import { recordAccountLoginEvent } from "../auth/login-events";
import { establishSessionOrMfaChallenge } from "../auth/session-security";
import { deliverNotification, inspectEmailConnection } from "../notifications/delivery";

const sendOtpSchema = z.object({
  phone: z.string().min(8).max(20).regex(/^\+?[\d\s\-()]+$/, "Invalid phone number"),
  email: z.string().email().optional(),
});

const verifyOtpSchema = z.object({
  phone: z.string().min(8).max(20),
  code: z.string().length(6),
});

async function sendOtpViaSendGrid(toEmail: string, code: string, ttlMs: number): Promise<boolean> {
  try {
    const result = await deliverNotification({
      to: { email: toEmail }, subject: "Your AgriConnect login code",
      body: `Your one-time login code is ${code}. Valid for ${ttlMs / 60_000} minutes. If you did not request this, ignore it.`,
    });
    return result.channels.includes("email");
  } catch {
    return false;
  }
}

export function registerOtpRoutes(app: Express): void {
  app.post("/api/auth/otp/send", async (req, res) => {
    try {
      const { phone } = sendOtpSchema.parse(req.body);

      const allowed = await checkSendRateLimit(phone);
      if (!allowed) {
        const retryAfter = Math.ceil(30);
        return res.status(429).json({
          message: `Too many requests. Try again in ${retryAfter} minutes.`,
        });
      }

      const { code, ttlMs } = await generateOtp(phone);
      const hasSms = isSmsConfigured();
      const emailConnection = await inspectEmailConnection();
      const hasSendGrid = emailConnection.configured && emailConnection.verifiedSender;
      let delivered = false;
      let deliveryAttempted = false;

      if (hasSms) {
        deliveryAttempted = true;
        const message = `Your AgriConnect OTP is: ${code}. Valid for ${ttlMs / 1000 / 60} minutes.`;
        const smsResult = await sendSms(phone, message);
        if (smsResult.success) delivered = true;
      }

      if (!delivered) {
        const existingUser = await authStorage.getUserByPhone(phone);
        // A caller cannot redirect an existing account's login code to an arbitrary address.
        const targetEmail = existingUser?.emailVerifiedAt ? existingUser.email ?? undefined : undefined;
        if (targetEmail && hasSendGrid) {
          deliveryAttempted = true;
          delivered = await sendOtpViaSendGrid(targetEmail, code, ttlMs);
        }
      }

      if (!delivered) {
        return res.status(503).json({
          message: deliveryAttempted
            ? "Login-code delivery failed. Please use Replit sign-in or try again later."
            : "Login-code delivery is not configured. Please use Replit sign-in.",
        });
      }

      res.json({
        message: "OTP accepted by delivery provider",
        ttlMs,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error sending OTP:", error);
      res.status(500).json({ message: "Failed to send OTP" });
    }
  });

  app.post("/api/auth/otp/verify", async (req, res) => {
    try {
      const { phone, code } = verifyOtpSchema.parse(req.body);
      const result = await verifyOtp(phone, code);

      if (!result.valid) {
        const existingUser = await authStorage.getUserByPhone(phone);
        await recordAccountLoginEvent({ req, userId: existingUser?.id, email: existingUser?.email, outcome: "failed", method: "otp", failureCode: result.reason?.toUpperCase() || "INVALID_OTP" });
        if (result.reason === "max_attempts") {
          return res.status(429).json({
            message: "Too many incorrect attempts. Please request a new OTP.",
          });
        }
        if (result.reason === "expired") {
          return res.status(401).json({ message: "OTP has expired. Please request a new one." });
        }
        return res.status(401).json({ message: "Invalid or expired OTP" });
      }

      let user = await authStorage.getUserByPhone(phone);
      if (!user) {
        user = await authStorage.createUser({
          phone,
          authMethod: "otp",
          profileComplete: false,
        });
      }

      if (user.accountStatus !== "active") {
        await recordAccountLoginEvent({ req, userId: user.id, email: user.email, outcome: "denied", method: "otp", failureCode: "ACCOUNT_NOT_ACTIVE" });
        return res.status(403).json({ message: "This account is not active", code: "ACCOUNT_NOT_ACTIVE" });
      }

      // Regenerate session to prevent session fixation.
      await regenerateSessionPreservingGuestCart(req);
      if (await establishSessionOrMfaChallenge(req, user.id)) {
        return res.json({ requiresMfa: true, challengeExpiresInSeconds: 300, isNewUser: false });
      }
      await recordAccountLoginEvent({ req, userId: user.id, email: user.email, outcome: "success", method: "otp" });

      const { passwordHash: _, ...safeUser } = user;
      res.json({ user: safeUser, isNewUser: !user.profileComplete });
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error verifying OTP:", error);
      res.status(500).json({ message: "Failed to verify OTP" });
    }
  });
}
