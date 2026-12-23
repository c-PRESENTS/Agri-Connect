import type {
  SellerVerificationRequirement,
} from "@shared/schema";
import { getName } from "country-list";

export const SELLER_REQUIREMENTS_VERSION = "2026-12-jurisdiction-1";
export const SELLER_VERIFICATION_COUNTRIES = ["GB", "IN"] as const;

type RequirementContext = {
  country: string;
  entityType: string;
  primaryActivities?: string[];
};

const baseRequirements: SellerVerificationRequirement[] = [
  {
    code: "business_profile",
    label: "Business profile",
    description: "Legal name, contact information and registered operating address.",
    kind: "profile",
    required: true,
  },
  {
    code: "authorized_representative",
    label: "Authorized representative",
    description: "The person authorized to manage this seller account.",
    kind: "person",
    required: true,
  },
  {
    code: "representative_identity",
    label: "Representative identity",
    description: "Government-issued photo identity document for the authorized representative.",
    kind: "document",
    required: true,
    acceptedDocumentTypes: ["passport", "driving_licence", "national_identity_card"],
  },
  {
    code: "address_evidence",
    label: "Address evidence",
    description: "A recent bank statement, utility bill or official address document.",
    kind: "document",
    required: true,
    acceptedDocumentTypes: ["utility_bill", "bank_statement", "government_letter"],
  },
  {
    code: "bank_account_proof",
    label: "Bank account ownership",
    description: "Evidence that the payout account belongs to the seller or legal entity.",
    kind: "document",
    required: true,
    acceptedDocumentTypes: ["bank_statement", "cancelled_cheque", "bank_letter"],
  },
];

function ownershipRequirement(entityType: string): SellerVerificationRequirement[] {
  if (["individual", "sole_proprietor"].includes(entityType)) return [];
  return [{
    code: "business_controllers",
    label: "Directors, partners and beneficial owners",
    description: "Add at least one director, partner, controller or beneficial owner.",
    kind: "person",
    required: true,
  }];
}

function indiaRequirements(context: RequirementContext): SellerVerificationRequirement[] {
  const foodActivity = (context.primaryActivities ?? []).some((activity) =>
    ["food", "processed_food", "dairy", "meat", "food_retail"].includes(activity),
  );
  return [
    {
      code: "business_registration_number",
      label: "Business registration number",
      description: "Registration number for a registered company, partnership, cooperative or nonprofit.",
      kind: "profile",
      required: ["company", "partnership", "cooperative", "nonprofit"].includes(context.entityType),
    },
    {
      code: "pan",
      label: "PAN",
      description: "Permanent Account Number for the individual or legal entity.",
      kind: "tax_id",
      required: true,
    },
    {
      code: "pan_evidence",
      label: "PAN evidence",
      description: "PAN card or official PAN allotment evidence.",
      kind: "document",
      required: true,
      acceptedDocumentTypes: ["pan_card", "pan_allotment_letter"],
    },
    {
      code: "gstin",
      label: "GSTIN",
      description: "Required when the seller is GST registered or legally required to register.",
      kind: "tax_id",
      required: false,
      condition: "Required when GST registration applies",
    },
    {
      code: "gst_registration",
      label: "GST registration certificate",
      description: "Upload when a GSTIN has been provided.",
      kind: "document",
      required: false,
      acceptedDocumentTypes: ["gst_registration_certificate"],
      condition: "Required when GSTIN is provided",
    },
    {
      code: "business_registration",
      label: "Business formation evidence",
      description: "Registration or formation evidence for the selected business type.",
      kind: "document",
      required: !["individual", "sole_proprietor"].includes(context.entityType),
      acceptedDocumentTypes: ["incorporation_certificate", "partnership_deed", "cooperative_registration"],
    },
    {
      code: "fssai",
      label: "FSSAI registration or licence",
      description: "Required for activities that fall within food-business licensing scope.",
      kind: "document",
      required: foodActivity,
      acceptedDocumentTypes: ["fssai_registration", "fssai_licence"],
      condition: "Required for applicable food businesses",
    },
  ];
}

function ukRequirements(context: RequirementContext): SellerVerificationRequirement[] {
  return [
    {
      code: "business_registration_number",
      label: "Companies House registration number",
      description: "Registration number for a company, partnership or registered nonprofit.",
      kind: "profile",
      required: ["company", "partnership", "nonprofit"].includes(context.entityType),
    },
    {
      code: "formation_evidence",
      label: "Business formation evidence",
      description: "Certificate of incorporation or other registration evidence.",
      kind: "document",
      required: ["company", "partnership", "nonprofit"].includes(context.entityType),
      acceptedDocumentTypes: ["incorporation_certificate", "partnership_registration", "charity_registration"],
    },
    {
      code: "vat",
      label: "VAT registration number",
      description: "Provide if the business has a VAT registration.",
      kind: "tax_id",
      required: false,
      condition: "Only for VAT-registered businesses",
    },
  ];
}

export function sellerRequirements(context: RequirementContext): {
  supported: boolean;
  version: string;
  requirements: SellerVerificationRequirement[];
} {
  const country = context.country.toUpperCase();
  const supported = Boolean(getName(country)) && SELLER_VERIFICATION_COUNTRIES.includes(country as typeof SELLER_VERIFICATION_COUNTRIES[number]);
  const countryRequirements = country === "IN"
    ? indiaRequirements(context)
    : country === "GB"
      ? ukRequirements(context)
      : [];
  const version = country === "IN" ? "seller-in-2026-12-1" : country === "GB" ? "seller-gb-2026-12-1" : SELLER_REQUIREMENTS_VERSION;
  return {
    supported,
    version,
    requirements: supported ? [...baseRequirements, ...ownershipRequirement(context.entityType), ...countryRequirements] : [],
  };
}

export function sellerVerificationProviderAvailability(country: string) {
  const requirements = sellerRequirements({ country, entityType: "individual" });
  if (!requirements.supported) {
    return [{
      provider: "manual",
      status: "unavailable" as const,
      reason: "Seller verification is not configured for this jurisdiction.",
    }];
  }
  return [{
    provider: "manual",
    status: "available" as const,
    reason: "Manual document review is available. No external verification provider is enabled.",
  }];
}
