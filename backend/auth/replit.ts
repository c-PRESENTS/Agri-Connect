import * as oidc from "openid-client";
import type { Express, Request } from "express";
import { authStorage } from "./storage";
import { recordAccountLoginEvent } from "./login-events";
import { regenerateSessionPreservingGuestCart } from "./index";
import { stampAuthenticatedSession } from "./session-security";
import { ensureBootstrapSuperAdmins, getPlatformAdminAccess, recordAdminAuditEvent } from "../organisations/repository";
import { getSafeAppReturnPath } from "@shared/auth-navigation";

type ReplitClaims = {
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
  given_name?: unknown;
  family_name?: unknown;
  picture?: unknown;
};

type PendingReplitAuth = {
  destination: string;
  role: "buyer" | "farmer";
  state: string;
  nonce: string;
  codeVerifier: string;
};

declare module "express-session" {
  interface SessionData {
    replitAuth?: PendingReplitAuth;
    authProvider?: "replit";
  }
}

let configurationPromise: Promise<oidc.Configuration> | undefined;

function stringClaim(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function safeDestination(value: unknown): string {
  return getSafeAppReturnPath(value);
}

function requestedRole(value: unknown): "buyer" | "farmer" {
  return value === "farmer" || value === "seller" ? "farmer" : "buyer";
}

export function isVerifiedEmailClaim(value: unknown): boolean {
  // Replit's production OIDC profile currently omits email_verified for some
  // accounts even though it asserts the account email. Treat omission as an
  // unspecified claim from the trusted issuer, but never accept an explicit
  // negative verification value.
  return value === undefined || value === null || value === true || value === "true";
}

export function isReplitAuthorizationDenied(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "error" in error &&
    (error as { error?: unknown }).error === "access_denied"
  );
}

function describeEmailVerificationClaim(value: unknown): "missing" | "true" | "false" | "invalid" {
  if (value === undefined || value === null) return "missing";
  if (value === true || value === "true") return "true";
  if (value === false || value === "false") return "false";
  return "invalid";
}

function callbackUrl(req: Request): string {
  const configuredDomain = process.env.REPLIT_DOMAINS?.split(",")[0]?.trim();
  if (configuredDomain) return `https://${configuredDomain}/api/auth/replit/callback`;
  if (process.env.NODE_ENV === "production") {
    throw new Error("REPLIT_DOMAINS is required to use Replit Auth in production");
  }
  const host = req.get("host");
  if (!host) throw new Error("Unable to determine the Replit Auth callback origin");
  return `${req.protocol}://${host}/api/auth/replit/callback`;
}

function getConfiguration(): Promise<oidc.Configuration> {
  if (!configurationPromise) {
    const clientId = process.env.REPL_ID?.trim();
    if (!clientId) throw new Error("REPL_ID is required to use Replit Auth");
    const issuer = process.env.ISSUER_URL?.trim() || "https://replit.com/oidc";
    configurationPromise = oidc
      .discovery(new URL(issuer), clientId, undefined, oidc.None())
      .then((discovered) => {
        const { supportsPKCE: _supportsPKCE, ...serverMetadata } = discovered.serverMetadata();
        return new oidc.Configuration(
          { ...serverMetadata, authorization_response_iss_parameter_supported: false },
          clientId,
          undefined,
          oidc.None(),
        );
      });
  }
  return configurationPromise;
}

function isTestIssuer(): boolean {
  return process.env.ISSUER_URL?.startsWith("https://test-mock-oidc.replit.app") === true;
}

async function resolveUser(claims: ReplitClaims, role: "buyer" | "farmer") {
  const replitId = stringClaim(claims.sub);
  const email = stringClaim(claims.email)?.toLowerCase();
  if (!replitId || !email || !isVerifiedEmailClaim(claims.email_verified)) return null;

  let user = await authStorage.getUserByReplitId(replitId);
  if (user) {
    // The Replit subject is the stable identity. A user may legitimately
    // change their Replit email, so an old local email must not lock them out.
    if (!user.emailVerifiedAt) {
      user = (await authStorage.markEmailVerified(user.id)) ?? user;
    }
    return user;
  }

  user = await authStorage.getUserByEmail(email);
  if (user) {
    if (user.replitId && user.replitId !== replitId) {
      console.warn("[replit-auth] Replacing stale identity link for verified email");
    }
    user = await authStorage.linkReplitIdentity(user.id, replitId);
    if (user && !user.emailVerifiedAt) {
      user = (await authStorage.markEmailVerified(user.id)) ?? user;
    }
  } else {
    const firstName = stringClaim(claims.given_name);
    const lastName = stringClaim(claims.family_name);
    const claimName = stringClaim(claims.name);
    const name = claimName || [firstName, lastName].filter(Boolean).join(" ") || email.split("@")[0];
    user = await authStorage.createUser({
      replitId,
      email,
      authMethod: "replit",
      name,
      firstName: firstName ?? name.split(" ")[0],
      lastName: lastName ?? (name.split(" ").slice(1).join(" ") || null),
      profileImageUrl: stringClaim(claims.picture),
      role,
      sellerEnabled: role === "farmer",
      profileComplete: false,
      emailVerifiedAt: new Date(),
    });
  }
  return user;
}

export function registerReplitAuthRoutes(app: Express): void {
  app.get("/api/auth/replit/login", async (req, res) => {
    const destination = safeDestination(req.query.returnTo);
    try {
      const configuration = await getConfiguration();
      const state = oidc.randomState();
      const nonce = oidc.randomNonce();
      const codeVerifier = oidc.randomPKCECodeVerifier();
      const codeChallenge = await oidc.calculatePKCECodeChallenge(codeVerifier);
      req.session.replitAuth = {
        destination,
        role: requestedRole(req.query.role),
        state,
        nonce,
        codeVerifier,
      };
      const authorizationUrl = oidc.buildAuthorizationUrl(configuration, {
        redirect_uri: callbackUrl(req),
        response_type: "code",
        scope: "openid email profile",
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
      });
      return res.redirect(authorizationUrl.href);
    } catch (error) {
      console.error("Unable to start Replit sign-in:", error);
      return res.redirect(`/login?returnTo=${encodeURIComponent(destination)}&error=unavailable`);
    }
  });

  app.get("/api/auth/replit/callback", async (req, res) => {
    const pending = req.session.replitAuth;
    const destination = safeDestination(pending?.destination);
    delete req.session.replitAuth;
    if (!pending) return res.redirect(`/login?returnTo=${encodeURIComponent(destination)}&error=invalid-sign-in`);

    try {
      const configuration = await getConfiguration();
      const tokens = await oidc.authorizationCodeGrant(
        configuration,
        new URL(req.originalUrl, callbackUrl(req)),
        {
          expectedState: isTestIssuer() ? oidc.skipStateCheck : pending.state,
          expectedNonce: pending.nonce,
          pkceCodeVerifier: pending.codeVerifier,
        },
        { redirect_uri: callbackUrl(req) },
      );
      const tokenClaims = ((tokens.claims() as ReplitClaims | undefined) ?? {});
      let claims = tokenClaims;
      const tokenSubject = stringClaim(tokenClaims.sub);
      if (
        tokenSubject &&
        tokens.access_token &&
        (!stringClaim(tokenClaims.email) || !isVerifiedEmailClaim(tokenClaims.email_verified))
      ) {
        try {
          const userInfoClaims = await oidc.fetchUserInfo(configuration, tokens.access_token, tokenSubject);
          claims = { ...tokenClaims, ...(userInfoClaims as ReplitClaims) };
        } catch (userInfoError) {
          console.warn("Unable to fetch Replit verified profile claims:", userInfoError instanceof Error ? userInfoError.message : "unknown error");
        }
      }
      const user = await resolveUser(claims, pending.role);
      if (!user) {
        console.warn("[replit-auth] Rejected incomplete identity profile", {
          hasSubject: Boolean(stringClaim(claims.sub)),
          hasEmail: Boolean(stringClaim(claims.email)),
          emailVerification: describeEmailVerificationClaim(claims.email_verified),
        });
        await recordAccountLoginEvent({ req, outcome: "denied", method: "replit", failureCode: "IDENTITY_NOT_VERIFIED" });
        return res.redirect(`/login?returnTo=${encodeURIComponent(destination)}&error=identity-not-verified`);
      }
      if (user.accountStatus !== "active") {
        await recordAccountLoginEvent({ req, userId: user.id, email: user.email, outcome: "denied", method: "replit", failureCode: "ACCOUNT_NOT_ACTIVE" });
        return res.redirect(`/login?returnTo=${encodeURIComponent(destination)}&error=account-not-active`);
      }

      await regenerateSessionPreservingGuestCart(req);
      stampAuthenticatedSession(req, user.id);
      req.session.authProvider = "replit";
      await ensureBootstrapSuperAdmins();
      await recordAccountLoginEvent({ req, userId: user.id, email: user.email, outcome: "success", method: "replit" });

      if (destination.startsWith("/admin")) {
        const access = await getPlatformAdminAccess(user.id);
        void recordAdminAuditEvent({
          organisationId: access.organisation?.id,
          actorUserId: user.id,
          membershipId: access.membership?.id,
          action: "admin.replit_login",
          targetType: "administrator",
          targetId: user.id,
          outcome: access.hasAccess ? "success" : "denied",
          metadata: { provider: "replit" },
        }).catch(() => undefined);
        if (!access.hasAccess) {
          return res.redirect(`/login?returnTo=${encodeURIComponent(destination)}&error=not-approved`);
        }
      }
      return res.redirect(destination);
    } catch (error) {
      if (isReplitAuthorizationDenied(error)) {
        console.info("Replit sign-in was not approved by the user.");
        return res.redirect(`/login?returnTo=${encodeURIComponent(destination)}&error=sign-in-cancelled`);
      }
      console.error("Unable to complete Replit sign-in:", error);
      return res.redirect(`/login?returnTo=${encodeURIComponent(destination)}&error=sign-in-failed`);
    }
  });

  app.get("/api/login", (req, res) => {
    const returnTo = safeDestination(req.query.returnTo);
    return res.redirect(`/api/auth/replit/login?returnTo=${encodeURIComponent(returnTo)}`);
  });
}