import type { Express, Request, Response } from "express";
import { ZodError, z } from "zod";
import { fromZodError } from "zod-validation-error";
import {
  adminVerificationReviewInputSchema,
  sellerAssociatedPersonInputSchema,
  sellerBusinessProfileInputSchema,
  sellerDocumentInputSchema,
  sellerTaxIdentifierInputSchema,
} from "@shared/schema";
import { isAuthenticated } from "../../auth";
import { authStorage } from "../../auth/storage";
import { requireAdminPermission } from "../../organisations/access";
import { AdminUserOperationError, reviewAdminVerification } from "../../organisations/admin-user-service";
import { sellerVerificationRepository } from "../../repositories/seller-verification-repository";
import { sellerDocumentStorage, MAX_DOCUMENT_BYTES } from "../../seller-verification/document-storage";
import { SellerVerificationRuleError, sellerVerificationService } from "../../seller-verification/service";
import { sellerRequirements, sellerVerificationProviderAvailability } from "../../seller-verification/requirements";
import { geocodeLocation } from "../../location/geocoder";

type Deps = { getUserId(req: Request): string | undefined };
const uploadSchema = sellerDocumentInputSchema.extend({
  dataBase64: z.string().min(4).max(Math.ceil(MAX_DOCUMENT_BYTES * 4 / 3) + 100),
});

function handleError(error: unknown, res: Response) {
  if (error instanceof ZodError) return res.status(400).json({ error: fromZodError(error).message });
  if (error instanceof SellerVerificationRuleError) return res.status(422).json({ error: error.message, code: "SELLER_VERIFICATION_INVALID_TRANSITION" });
  if (error instanceof AdminUserOperationError) return res.status(error.status).json({ error: error.message, code: error.code });
  const message = error instanceof Error ? error.message : "Seller verification request failed";
  return res.status(400).json({ error: message });
}

function maskRegistrationNumber(value: string | null | undefined): string | null {
  if (!value) return null;
  const compact = value.replace(/\s+/g, "");
  return compact.length <= 4 ? "•".repeat(compact.length) : `${"•".repeat(Math.min(8, compact.length - 4))}${compact.slice(-4)}`;
}

async function safeOperatorStatus(sellerId: string) {
  const state = await sellerVerificationService.status(sellerId);
  return {
    ...state,
    profile: state.profile ? { ...state.profile, registrationNumber: maskRegistrationNumber(state.profile.registrationNumber) } : state.profile,
  };
}

async function requireSeller(req: Request, res: Response, deps: Deps) {
  const userId = deps.getUserId(req);
  const user = userId ? await authStorage.getUser(userId) : undefined;
  if (!userId || !user || !["farmer", "admin"].includes(user.role)) {
    res.status(403).json({ error: "Seller access is required" });
    return undefined;
  }
  return userId;
}

export function registerSellerVerificationRoutes(app: Express, deps: Deps): void {
  app.get("/api/seller/verification/status", isAuthenticated, async (req, res) => {
    const sellerId = await requireSeller(req, res, deps);
    if (!sellerId) return;
    try { return res.json(await sellerVerificationService.status(sellerId)); } catch (error) { return handleError(error, res); }
  });

  app.get("/api/seller/verification/requirements", isAuthenticated, async (req, res) => {
    const sellerId = await requireSeller(req, res, deps);
    if (!sellerId) return;
    const profile = await sellerVerificationRepository.getProfile(sellerId);
    const country = typeof req.query.country === "string" ? req.query.country.toUpperCase() : profile?.country ?? "";
    const entityType = typeof req.query.entityType === "string" ? req.query.entityType : profile?.entityType ?? "individual";
    return res.json({
      ...sellerRequirements({ country, entityType, primaryActivities: profile?.primaryActivities as string[] | undefined }),
      providerAvailability: sellerVerificationProviderAvailability(country),
    });
  });

  app.put("/api/seller/verification/business-profile", isAuthenticated, async (req, res) => {
    const sellerId = await requireSeller(req, res, deps);
    if (!sellerId) return;
    try {
      const input = sellerBusinessProfileInputSchema.parse(req.body);
      let publicLocation = {
        publicLocationLabel: null as string | null,
        publicLatitude: null as number | null,
        publicLongitude: null as number | null,
      };
      if (input.publicLocationVisibility !== "hidden") {
        const address = input.operatingAddress;
        const locality = input.publicLocationVisibility === "city"
          ? [address.city, address.region, address.country]
          : [address.region, address.country];
        if (locality.filter(Boolean).length < 2) {
          return res.status(400).json({ error: "Add the business city and country before showing a public location." });
        }
        const geocoded = await geocodeLocation(locality.filter(Boolean).join(", "));
        publicLocation = {
          publicLocationLabel: input.publicLocationVisibility === "city"
            ? `${address.city}, ${address.country}`
            : `${address.region}, ${address.country}`,
          publicLatitude: geocoded.latitude,
          publicLongitude: geocoded.longitude,
        };
      }
      await sellerVerificationService.saveProfile(sellerId, { ...input, ...publicLocation });
      return res.json(await sellerVerificationService.status(sellerId));
    } catch (error) { return handleError(error, res); }
  });

  app.put("/api/seller/verification/tax-identifiers", isAuthenticated, async (req, res) => {
    const sellerId = await requireSeller(req, res, deps);
    if (!sellerId) return;
    try {
      await sellerVerificationService.saveTaxIdentifier(sellerId, sellerTaxIdentifierInputSchema.parse(req.body));
      return res.json(await sellerVerificationService.status(sellerId));
    } catch (error) { return handleError(error, res); }
  });

  app.post("/api/seller/verification/people", isAuthenticated, async (req, res) => {
    const sellerId = await requireSeller(req, res, deps);
    if (!sellerId) return;
    try {
      const input = sellerAssociatedPersonInputSchema.parse(req.body);
      await sellerVerificationRepository.addPerson({ sellerId, ...input });
      const verificationCase = await sellerVerificationRepository.getCase(sellerId);
      if (verificationCase) await sellerVerificationRepository.recordEvent(verificationCase.id, sellerId, "associated_person_added", { role: input.role });
      return res.status(201).json(await sellerVerificationService.status(sellerId));
    } catch (error) { return handleError(error, res); }
  });

  app.delete("/api/seller/verification/people/:personId", isAuthenticated, async (req, res) => {
    const sellerId = await requireSeller(req, res, deps);
    if (!sellerId) return;
    const deleted = await sellerVerificationRepository.deletePerson(sellerId, req.params.personId);
    if (!deleted.length) return res.status(404).json({ error: "Associated person not found" });
    return res.json(await sellerVerificationService.status(sellerId));
  });

  app.post("/api/seller/verification/documents", isAuthenticated, async (req, res) => {
    const sellerId = await requireSeller(req, res, deps);
    if (!sellerId) return;
    let stored: Awaited<ReturnType<typeof sellerDocumentStorage.save>> | undefined;
    try {
      const input = uploadSchema.parse(req.body);
      const state = await sellerVerificationService.status(sellerId);
      if (!state.case || !state.profile) throw new Error("Save the business profile before uploading documents");
      const requirement = state.requirements.find((item) => item.code === input.requirementCode && item.kind === "document");
      if (!requirement) throw new Error("This document is not part of the current country checklist");
      if (requirement.acceptedDocumentTypes?.length && !requirement.acceptedDocumentTypes.includes(input.documentType)) {
        throw new Error(`Accepted document types: ${requirement.acceptedDocumentTypes.join(", ")}`);
      }
      const data = Buffer.from(input.dataBase64, "base64");
      if (!data.length || data.toString("base64").replace(/=+$/, "") !== input.dataBase64.replace(/\s|=+$/g, "")) throw new Error("Document data is not valid base64");
      stored = await sellerDocumentStorage.save(sellerId, input.contentType, data);
      const document = await sellerVerificationRepository.createDocument({
        sellerId,
        caseId: state.case.id,
        requirementCode: input.requirementCode,
        documentType: input.documentType,
        issuingCountry: input.issuingCountry,
        originalFileName: input.fileName,
        contentType: input.contentType,
        sizeBytes: stored.sizeBytes,
        storageKey: stored.storageKey,
        sha256: stored.sha256,
        status: "uploaded",
        uploadedAt: new Date(),
        issuedAt: input.issuedAt ? new Date(input.issuedAt) : null,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      });
      await sellerVerificationRepository.recordEvent(state.case.id, sellerId, "document_uploaded", { documentId: document.id, requirementCode: input.requirementCode });
      return res.status(201).json(await sellerVerificationService.status(sellerId));
    } catch (error) {
      if (stored) await sellerDocumentStorage.remove(stored.storageKey);
      return handleError(error, res);
    }
  });

  app.post("/api/seller/verification/submit", isAuthenticated, async (req, res) => {
    const sellerId = await requireSeller(req, res, deps);
    if (!sellerId) return;
    try { return res.json(await sellerVerificationService.submit(sellerId)); } catch (error) { return handleError(error, res); }
  });

  app.get("/api/operator/seller-verifications", isAuthenticated, requireAdminPermission("verification.view"), async (req, res) => {
    const requested = typeof req.query.status === "string" ? req.query.status.split(",").filter(Boolean) : undefined;
    return res.json({ cases: await sellerVerificationRepository.listQueue(requested) });
  });

  app.get("/api/operator/seller-verifications/:sellerId", isAuthenticated, requireAdminPermission("verification.view"), async (req, res) => {
    return res.json(await safeOperatorStatus(req.params.sellerId));
  });

  app.get("/api/operator/seller-verification-documents/:documentId", isAuthenticated, requireAdminPermission("verification.view"), async (req, res) => {
    const document = await sellerVerificationRepository.getDocumentById(req.params.documentId);
    if (!document?.storageKey) return res.status(404).json({ error: "Document not found" });
    const data = await sellerDocumentStorage.read(document.storageKey);
    res.setHeader("Content-Type", document.contentType);
    res.setHeader("Content-Disposition", `inline; filename="${document.originalFileName.replace(/[\r\n\"]/g, "_")}"`);
    res.setHeader("Cache-Control", "no-store, private");
    return res.send(data);
  });

  app.post("/api/operator/seller-verifications/:caseId/review", isAuthenticated, requireAdminPermission("verification.review"), async (req, res) => {
    try {
      const input = adminVerificationReviewInputSchema.parse(req.body);
      const requiredPermission = input.decision === "verified" ? "verification.approve" : input.decision === "rejected" ? "verification.reject" : "verification.review";
      if (!req.adminAccess?.permissions.includes(requiredPermission)) {
        return res.status(403).json({ error: "Access denied", code: "ADMIN_PERMISSION_REQUIRED", permission: requiredPermission });
      }
      const result = await reviewAdminVerification(req.params.caseId, {
        userId: deps.getUserId(req)!,
        access: req.adminAccess!,
        requestId: req.get("x-request-id") ?? null,
      }, input);
      return res.json(await safeOperatorStatus(result.sellerId));
    } catch (error) { return handleError(error, res); }
  });
}
