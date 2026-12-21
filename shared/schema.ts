import { z } from "zod";

// Re-export auth-related tables and types so the rest of the app can keep
// importing from "@shared/schema". The canonical users + sessions tables live
// in shared/models/auth.ts.
export * from "./models/auth";
export * from "./models/student";
export * from "./models/commerce";
export * from "./models/payments";
export * from "./models/payment-operations";
export * from "./models/community";
export * from "./models/organisations";
export * from "./models/admin-portal";
export * from "./models/admin-user-management";
export * from "./models/product-moderation";
export * from "./models/catalog-categories";
export * from "./models/admin-employees";
export * from "./models/organisation-control-centre";
export * from "./models/messaging";
export * from "./models/user-addresses";
export * from "./models/seller-verification";
export * from "./models/logistics-collaboration";
export * from "./models/regional-marketplace";
export * from "./models/service-activity";

// Categories
export interface Category {
  id: string;
  name: string;
  icon: string;
  imageUrl?: string;
  subcategories: Subcategory[];
  buyerVisible?: boolean;
  sellerOnly?: boolean;
}

export interface Subcategory {
  id: string;
  name: string;
  parentId: string;
  buyerVisible?: boolean;
  imageUrl?: string;
}

// Government Scheme Application
export interface SchemeApplication {
  id: string;
  userId: string;
  userName: string;
  schemeId: string;
  schemeName: string;
  status: "submitted" | "under_review" | "approved" | "rejected";
  submittedAt: string;
  farmerName: string;
  landArea: string;
  location: string;
  phone: string;
  documents: string[];
}

// Land listing extended types
export interface LandSaleListing {
  id: string;
  ownerName: string;
  title: string;
  description: string;
  area: number;
  areaUnit: "acres" | "hectares";
  location: string;
  latitude: number;
  longitude: number;
  soilType: string;
  pricePerAcre: number;
  totalPrice: number;
  waterAccess: boolean;
  powerConnection: boolean;
  roadAccess: boolean;
  images: string[];
  isVerified: boolean;
}

export interface LandInvestmentListing {
  id: string;
  title: string;
  description: string;
  location: string;
  latitude: number;
  longitude: number;
  area: number;
  areaUnit: "acres" | "hectares";
  minimumInvestment: number;
  projectedReturn: number;
  duration: string;
  currentInvestors: number;
  maxInvestors: number;
  cropType: string;
  images: string[];
}

export interface CommunityPlotListing {
  id: string;
  title: string;
  description: string;
  location: string;
  latitude: number;
  longitude: number;
  plotSize: number;
  plotSizeUnit: "sqm" | "acres";
  monthlyFee: number;
  availableSlots: number;
  totalSlots: number;
  cropsGrown: string[];
  amenities: string[];
  images: string[];
}

export const shareCareUrgencySchema = z.enum(["urgent", "medium", "safe"]);
export const shareCareSourceTypeSchema = z.enum(["restaurant", "home", "retail", "production", "event"]);
export const shareCareListingStatusSchema = z.enum(["available", "reserved", "claimed", "expired", "cancelled"]);

export interface ShareCareListing {
  id: string;
  donorId?: string;
  donor: string;
  donorIsVerified: boolean;
  sourceType: z.infer<typeof shareCareSourceTypeSchema>;
  name: string;
  category: string;
  qty: number;
  unit: string;
  isFree: boolean;
  price: number;
  currency: "GBP";
  location: string;
  latitude: number;
  longitude: number;
  emoji: string;
  urgency: z.infer<typeof shareCareUrgencySchema>;
  status: z.infer<typeof shareCareListingStatusSchema>;
  expiresAt: string;
  expiresIn: string;
  createdAt: string;
  postedAgo: string;
  dietaryTags: string[];
}

export interface ShareCareDonorSummary {
  donorId: string;
  donorName: string;
  donorIsVerified: boolean;
  listingsShared: number;
  activeListings: number;
  quantityOffered: number;
}

export interface ShareCareSummary {
  community: {
    totalListings: number;
    activeListings: number;
    totalDonors: number;
    quantityOffered: number;
    reservations: number;
  };
  viewer: {
    listingsShared: number;
    activeListings: number;
    quantityOffered: number;
    reservations: number;
  } | null;
  leaderboard: ShareCareDonorSummary[];
}

export const createShareCareListingSchema = z.object({
  sourceType: shareCareSourceTypeSchema,
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80),
  quantity: z.number().int().positive().max(10_000),
  unit: z.string().trim().min(1).max(40),
  isFree: z.boolean(),
  price: z.number().nonnegative().max(1_000_000).default(0),
  location: z.string().trim().max(200).optional(),
  emoji: z.string().trim().min(1).max(20).default("🎁"),
  urgency: shareCareUrgencySchema.default("safe"),
  expiresInHours: z.number().positive().max(24 * 30),
  dietaryTags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
}).superRefine((value, context) => {
  if (value.isFree && value.price !== 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["price"], message: "Free listings must have a zero price." });
  }
  if (!value.isFree && value.price <= 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["price"], message: "Add a price or mark the listing as free." });
  }
});

export const updateShareCareListingSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  category: z.string().trim().min(2).max(80).optional(),
  quantity: z.number().int().positive().max(10_000).optional(),
  unit: z.string().trim().min(1).max(40).optional(),
  status: shareCareListingStatusSchema.optional(),
  urgency: shareCareUrgencySchema.optional(),
  expiresInHours: z.number().positive().max(24 * 30).optional(),
  dietaryTags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
});

// Products
export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  currency?: string;
  unit: string;
  stock: number;
  categoryId: string;
  subcategoryId: string;
  farmerId: string;
  farmerName: string;
  farmerAvatar: string;
  farmerRating: number;
  farmerIsOnline?: boolean;
  farmerIsVerified?: boolean;
  farmerLocation: string;
  farmerLatitude: number;
  farmerLongitude: number;
  farmerLocationType?: "business" | "farm" | "warehouse";
  distance?: number;
  images: string[];
  isOrganic: boolean;
  isFeatured: boolean;
  isFreshPick?: boolean;
  rating: number;
  reviewCount: number;
  createdAt: string;
  dietaryTags?: string[];
  publicationStatus?: "draft" | "published" | "suspended";
  publicationReason?: string;
  moderationStatus?: import("./models/product-moderation").ProductModerationStatus;
  moderationReason?: string;
  moderationVersion?: number;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  updatedAt?: string;
  isPubliclyVisible?: boolean;
  regionId?: string;
  regionName?: string;
  localFulfilmentEligible?: boolean;
  qualityGrade?: "A" | "B" | "C";
}

export interface HomeProductRecommendations {
  location: {
    label: string;
    latitude: number;
    longitude: number;
  };
  nearbyRadiusKm: number;
  freshnessWindowDays: number;
  freshPicks: Product[];
  featuredProducts: Product[];
}

export interface InsertProduct {
  name: string;
  description: string;
  price: number;
  currency?: string;
  unit: string;
  stock: number;
  categoryId: string;
  subcategoryId: string;
  farmerId: string;
  images: string[];
  isOrganic?: boolean;
  regionId?: string;
  qualityGrade?: "A" | "B" | "C";
}

// Cart
export type PurchaseMode = "one-time" | "subscribe";
export type SubFrequency = "weekly" | "biweekly" | "monthly";

export interface CartItem {
  id: string;
  productId: string;
  product: Product;
  quantity: number;
  unitPrice?: number;
  purchaseMode?: PurchaseMode;
  subFrequency?: SubFrequency;
}

export interface Cart {
  items: CartItem[];
  total: number;
}

// Orders
// Day 16 uses the basic lifecycle below. The legacy values remain accepted so
// existing Stripe and shipment records continue to render correctly.
export const basicOrderStatusSchema = z.enum([
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
]);
export type BasicOrderStatus = z.infer<typeof basicOrderStatusSchema>;
export type LegacyOrderStatus = "order_placed" | "payment_confirmed" | "out_for_delivery";
export type OrderStatus = BasicOrderStatus | LegacyOrderStatus;

export interface OrderStatusHistory {
  status: OrderStatus;
  timestamp: string;
  note?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  buyerId: string;
  buyerName?: string;
  buyerEmail?: string;
  items: OrderItem[];
  /** Actual currency charged or collected for this order. */
  currency?: string;
  pricingSnapshot?: {
    settlementCurrency: string;
    rateBaseCurrency: string;
    rateSource: string;
    providerUpdatedAt?: string;
    fetchedAt: string;
    stale: boolean;
    settlementMinorDigits?: number;
  };
  taxSnapshot?: {
    status: string;
    jurisdiction: string;
    ruleVersion: string;
    basis: string;
    rate: number | null;
    currency: string;
    amountMinor: string;
    responsibility: string;
    sellerCountries: string[];
    destinationCountry: string;
    productCategories: string[];
    transactionType: string;
    effectiveFrom: string;
    source: string;
    calculatedAt: string;
  };
  status: OrderStatus;
  statusHistory: OrderStatusHistory[];
  total: number;
  subtotal: number;
  tax: number;
  deliveryFee: number;
  /** Sum of per-farmer carrier shipping prices (Phase-2 cart→shipping). 0 when not used. */
  shippingTotal?: number;
  deliveryAddress: string;
  deliveryMethod: "standard" | "express" | "pickup";
  paymentMethod: "manual" | "stripe" | "paypal" | "razorpay" | "upi" | "card" | "cod";
  paymentStatus: "pending" | "manual" | "paid" | "failed" | "refunded";
  paymentProvider?: "stripe" | "paypal" | "razorpay";
  paymentReference?: string;
  paymentTransactionId?: string;
  stripeSessionId?: string;
  stripePaymentIntentId?: string;
  estimatedDelivery?: string;
  trackingNumber?: string;
  carrier?: string;
  trackingUrl?: string;
  refundId?: string;
  stockRestored?: boolean;
  /** Per-farmer shipping selections, keyed by farmerId (set during checkout). */
  shippingChoices?: Record<string, { partnerId: string; service: ShipServiceType }>;
  /** Structured drop address captured at checkout — used to auto-create shipments after payment. */
  deliveryAddressStruct?: {
    name: string;
    phone: string;
    email?: string;
    line1: string;
    line2?: string;
    city: string;
    county?: string;
    postcode: string;
    country: string;
  };
  createdAt: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  productImage?: string;
  quantity: number;
  price: number;
  originalPrice?: number;
  originalCurrency?: string;
  settlementLineTotalMinor?: string;
  appliedRate?: number;
  rateSource?: string;
  rateTimestamp?: string;
  originalMinorDigits?: number;
  settlementMinorDigits?: number;
  farmerId: string;
  farmerName: string;
}

export const reorderOrderSchema = z.object({
  productIds: z.array(z.string().min(1)).min(1).max(100).optional(),
  action: z.enum(["validate", "add_available"]).default("validate"),
});

export type ReorderItemStatus =
  | "available"
  | "added"
  | "limited_stock"
  | "out_of_stock"
  | "unavailable"
  | "own_product"
  | "unsupported_currency"
  | "add_failed";

export interface ReorderItemResult {
  productId: string;
  productName: string;
  originalProductName: string;
  productImage?: string;
  requestedQuantity: number;
  quantityToAdd: number;
  availableStock?: number;
  existingCartQuantity: number;
  originalPrice: number;
  currentPrice?: number;
  originalSellerId: string;
  originalSellerName: string;
  currentSellerId?: string;
  currentSellerName?: string;
  status: ReorderItemStatus;
  canAdd: boolean;
  requiresConfirmation: boolean;
  changes: string[];
  message: string;
}

export interface ReorderOrderResult {
  orderId: string;
  action: "validate" | "add_available";
  requestedItemCount: number;
  availableItemCount: number;
  unavailableItemCount: number;
  addedItemCount: number;
  addedQuantity: number;
  requiresConfirmation: boolean;
  allAvailable: boolean;
  items: ReorderItemResult[];
}

// Reviews
export interface Review {
  id: string;
  productId: string;
  buyerId: string;
  buyerName: string;
  buyerAvatar?: string;
  orderId: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface InsertReview {
  productId: string;
  orderId: string;
  rating: number;
  comment: string;
}

export const insertReviewSchema = z.object({
  productId: z.string().min(1),
  orderId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().min(1).max(2000),
});

const genericProductPlaceholderSignatures = [
  "photo-1540420828642-fca2c5c18abe",
] as const;

const sellerProductImageSchema = z.string().url().refine(
  (imageUrl) => !genericProductPlaceholderSignatures.some((signature) => imageUrl.includes(signature)),
  { message: "Use a genuine image of the product instead of a generic placeholder." },
);

export const insertProductSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().min(1).max(5000),
  price: z.number().nonnegative(),
  currency: z.string().regex(/^[A-Za-z]{3}$/, "Use a three-letter ISO 4217 currency code.").transform((value) => value.toUpperCase()).optional(),
  unit: z.string().min(1).max(40),
  stock: z.number().int().nonnegative(),
  categoryId: z.string().min(1),
  subcategoryId: z.string().min(1),
  images: z.array(sellerProductImageSchema).min(1, "Add at least one genuine product image.").max(10),
  isOrganic: z.boolean().optional(),
  regionId: z.string().uuid().optional(),
  opportunityId: z.string().uuid().optional(),
  qualityGrade: z.enum(["A", "B", "C"]).optional(),
});

export const cartItemInputSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive().max(999),
  unitPrice: z.number().nonnegative().optional(),
  purchaseMode: z.enum(["one-time", "subscribe"]).optional(),
  subFrequency: z.enum(["weekly", "biweekly", "monthly"]).optional(),
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().positive().max(999),
});

export interface SupportTicket {
  id: string;
  userId?: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  encryptedMessage?: {
    version: "agriconnect-e2e-v1";
    keyId: string;
    wrappedKey: string;
    iv: string;
    ciphertext: string;
  };
  status: "open" | "resolved";
  createdAt: string;
}

export const encryptedSupportMessageSchema = z.object({
  version: z.literal("agriconnect-e2e-v1"),
  keyId: z.string().min(1).max(160),
  wrappedKey: z.string().min(32).max(16_384),
  iv: z.string().min(8).max(128),
  ciphertext: z.string().min(16).max(16_384),
});

export const supportTicketSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email().max(200),
  topic: z.string().min(1).max(40),
  message: z.string().min(10).max(5000).optional(),
  encryptedMessage: encryptedSupportMessageSchema.optional(),
}).superRefine((value, context) => {
  if (!value.message && !value.encryptedMessage) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "A message is required" });
  }
  if (value.message && value.encryptedMessage) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Submit either plaintext or encrypted content, not both" });
  }
});

export const schemeApplicationSchema = z.object({
  schemeId: z.string().min(1).max(100),
  schemeName: z.string().min(1).max(200),
  farmerName: z.string().min(1).max(120),
  landArea: z.string().max(60).optional().default(""),
  location: z.string().max(200).optional().default(""),
  phone: z.string().max(40).optional().default(""),
});

export const shipServiceTypeSchema = z.enum(["same_day", "next_day", "standard", "express", "scheduled", "freight", "cold_chain", "milk_run"]);

export const deliveryAddressStructSchema = z.object({
  name: z.string().min(1).max(120),
  phone: z.string().min(5).max(40),
  email: z.string().email().optional(),
  line1: z.string().min(1).max(200),
  line2: z.string().max(200).optional(),
  city: z.string().min(1).max(120),
  county: z.string().max(120).optional(),
  postcode: z.string().min(1).max(20),
  country: z.string().regex(/^[A-Za-z]{2}$/, "Country must be ISO-2 code").transform((s) => s.toUpperCase()),
});

export const createOrderSchema = z.object({
  items: z.array(z.object({
    productId: z.string().min(1),
    productName: z.string().min(1),
    productImage: z.string().optional(),
    quantity: z.number().int().positive(),
    price: z.number().nonnegative(),
    farmerId: z.string().min(1),
    farmerName: z.string().min(1),
  })).min(1),
  deliveryAddress: z.string().min(1).max(500),
  paymentMethod: z.enum(["manual", "upi", "card", "cod", "stripe", "paypal", "razorpay"]),
  deliveryMethod: z.enum(["standard", "express", "pickup"]),
  /** Optional per-farmer shipping selections from cart → shipping handoff. */
  shippingChoices: z.record(z.string(), z.object({
    partnerId: z.string().min(1),
    service: shipServiceTypeSchema,
  })).optional(),
  /** Optional structured drop address (required when shippingChoices is set). */
  deliveryAddressStruct: deliveryAddressStructSchema.optional(),
});

export const cartCheckoutSchema = z.object({
  deliveryAddress: z.string().min(1).max(500),
  deliveryMethod: z.enum(["standard", "express", "pickup"]).default("standard"),
  shippingChoices: z.record(z.string(), z.object({
    partnerId: z.string().min(1),
    service: shipServiceTypeSchema,
  })).optional(),
  deliveryAddressStruct: deliveryAddressStructSchema.optional(),
}).refine(
  (data) => !data.shippingChoices || !!data.deliveryAddressStruct,
  { message: "Delivery details are required when shipping is selected", path: ["deliveryAddressStruct"] },
);

export const cartShippingQuotesRequestSchema = z.object({
  drop: deliveryAddressStructSchema,
});

// Farmer dashboard
export interface FarmerStats {
  totalEarnings: number;
  todayOrders: number;
  pendingOrders: number;
  totalProducts: number;
  averageRating: number;
}

export interface LocalNeed {
  id: string;
  productName: string;
  quantity: number;
  unit: string;
  priceRange: string;
  location: string;
  latitude: number;
  longitude: number;
  urgency: "high" | "medium" | "low";
  buyerName: string;
  buyerType: "restaurant" | "retailer" | "individual" | "processor" | "school" | "hospital";
  timePosted: string;
  description?: string;
  deadline?: string;
  category?: string;
  status: "active" | "closed";
  createdAt: string;
}

export interface LocalNeedPost {
  productName: string;
  quantity: number;
  unit: string;
  priceRange: string;
  location?: string;
  urgency: "high" | "medium" | "low";
  buyerType: "restaurant" | "retailer" | "individual" | "processor" | "school" | "hospital";
  description?: string;
  deadline?: string;
}

export const localNeedPostSchema = z.object({
  productName: z.string().trim().min(1).max(160),
  quantity: z.coerce.number().positive().max(1_000_000),
  unit: z.string().trim().min(1).max(40).default("kg"),
  priceRange: z.string().trim().max(120).default("Negotiable"),
  location: z.string().trim().max(200).optional(),
  urgency: z.enum(["high", "medium", "low"]).default("medium"),
  buyerType: z.enum(["restaurant", "retailer", "individual", "processor", "school", "hospital"]).default("individual"),
  description: z.string().trim().max(2_000).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  category: z.string().trim().max(80).optional(),
});

export interface DrawnShape {
  id: string;
  type: "polygon" | "rectangle" | "circle";
  coordinates: [number, number][];
  label?: string;
  area?: number;
  color?: string;
  createdAt: string;
}

export interface DemandAlert {
  id: string;
  productName: string;
  quantity: string;
  priceRange: string;
  unit: string;
  urgency: "high" | "medium" | "low";
  location: string;
  timePosted: string;
  buyerType?: string;
}

// Region/Currency
export interface Region {
  code: string;
  name: string;
  currency: string;
  currencySymbol: string;
  flag: string;
  language?: string;
  languageCode?: string;
  timezone?: string;
  phonePrefix?: string;
  continent?: "africa" | "asia" | "europe" | "north-america" | "south-america" | "oceania";
  isPopular?: boolean;
}

// AI Detection result
export interface AIDetectionResult {
  productName: string;
  confidence: number;
  suggestedCategory: string;
  suggestedSubcategory: string;
  estimatedQuantity: string;
  qualityGrade: "A" | "B" | "C";
  suggestedPrice: number;
  unit: string;
}

// Search filters
export interface ProductFilters {
  categoryId?: string;
  subcategoryId?: string;
  minPrice?: number;
  maxPrice?: number;
  distance?: number;
  rating?: number;
  isOrganic?: boolean;
  inStock?: boolean;
  sortBy?: "price_asc" | "price_desc" | "rating" | "distance" | "newest";
  search?: string;
  dietaryTags?: string[];
  qualityGrade?: "A" | "B" | "C";
}

// Logistics Partners
export interface LogisticsPartner {
  id: string;
  name: string;
  type: "international" | "national" | "hyperlocal" | "cold-chain" | "freight";
  coverage: string;
  rating: number;
  deliveryCount: number;
  features: string[];
  priceRange: string;
  deliveryTime: string;
  coldChain: boolean;
  tracking: boolean;
  insurance: boolean;
}

export interface ShipmentTracking {
  id: string;
  orderId: string;
  partnerId: string;
  status: "pickup_scheduled" | "picked_up" | "quality_check" | "in_transit" | "hub_sorting" | "out_for_delivery" | "delivered";
  currentLocation?: string;
  temperature?: number;
  eta?: string;
  timeline: TrackingEvent[];
}

export interface TrackingEvent {
  status: string;
  timestamp: string;
  location?: string;
  details?: string;
}

// Land Leasing
export interface LandListing {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerPhone?: string;
  title: string;
  description: string;
  type: "agricultural" | "irrigated" | "government" | "specialty" | "short-term";
  area: number;
  areaUnit: "acres" | "hectares";
  location: string;
  latitude: number;
  longitude: number;
  soilType: string;
  topography: "flat" | "gentle-slope" | "hilly";
  condition: "barren" | "fallow" | "cultivated";
  waterSources: string[];
  infrastructure: string[];
  rentPerMonth: number;
  deposit: number;
  minLeaseDuration: number;
  permissions: string[];
  images: string[];
  isVerified: boolean;
  isAvailable: boolean;
  rating: number;
  reviewCount: number;
  createdAt: string;
}

export interface InsertLandListing {
  ownerId: string;
  title: string;
  description: string;
  type: LandListing["type"];
  area: number;
  areaUnit: "acres" | "hectares";
  location: string;
  latitude: number;
  longitude: number;
  soilType: string;
  topography: LandListing["topography"];
  condition: LandListing["condition"];
  waterSources: string[];
  infrastructure: string[];
  rentPerMonth: number;
  deposit: number;
  minLeaseDuration: number;
  permissions: string[];
  images: string[];
}

// Milk Run Logistics
export interface MilkRunPickup {
  time: string;
  farmer: string;
  items: string;
  location: string;
  status: "pending" | "completed" | "in-progress";
}

export interface MilkRunDelivery {
  time: string;
  buyer: string;
  items: string;
  location: string;
  status: "pending" | "completed" | "in-progress";
}

export interface MilkRunRoute {
  id: string;
  name: string;
  vehicle: string;
  vehicleNumber: string;
  driver: string;
  driverPhone: string;
  capacity: number;
  capacityUnit: string;
  usedCapacity: number;
  temperature: number | null;
  pickups: MilkRunPickup[];
  deliveries: MilkRunDelivery[];
  costPerFarmer: number;
  individualCost: number;
  savings: number;
  efficiency: number;
  carbonReduction: number;
  totalTime: string;
  status: "pending" | "in-progress" | "completed";
}

export interface UrgentOrder {
  id: string;
  buyer: string;
  product: string;
  quantity: number;
  unit: string;
  deliveryBy: string;
  location: string;
  revenue: number;
  status: "pending" | "accepted" | "completed";
}

export interface GovernmentLandProgram {
  id: string;
  name: string;
  description: string;
  acresAvailable: number;
  subsidizedRent: number;
  leaseTerm: string;
  benefits: string[];
  eligibility: string[];
}

export interface LeaseAgreement {
  id: string;
  landId: string;
  lesseeId: string;
  lesseeName: string;
  startDate: string;
  endDate: string;
  monthlyRent: number;
  depositPaid: number;
  status: "active" | "pending" | "expired" | "terminated";
  payments: LeasePayment[];
  activityLog: LeaseActivity[];
}

export interface LeasePayment {
  id: string;
  month: string;
  amount: number;
  status: "paid" | "pending" | "overdue";
  paidDate?: string;
}

export interface LeaseActivity {
  id: string;
  date: string;
  description: string;
  type: "payment" | "activity" | "inspection" | "document";
}

// =====================================================================
// Shipping / Logistics (Phase 1)
// =====================================================================
export type ShipmentStatus =
  | "quote_pending"
  | "booked"
  | "assigned"
  | "picked_up"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "exception"
  | "cancelled";

export type ShipServiceType = "same_day" | "next_day" | "standard" | "express" | "scheduled" | "freight" | "cold_chain" | "milk_run";

export interface ShipAddress {
  name: string;
  phone: string;
  email?: string;
  line1: string;
  line2?: string;
  city: string;
  postcode: string;
  country: string;
  lat?: number;
  lng?: number;
}

export interface ShipmentItem {
  name: string;
  category?: string;
  quantity: number;
  weightKg: number;
  coldChain?: boolean;
  fragile?: boolean;
  declaredValue?: number;
}

export interface ShipQuote {
  id: string;
  partnerId: string;
  partnerName: string;
  partnerLogo?: string;
  service: ShipServiceType;
  price: number;
  currency: string;
  etaHours: number;
  etaWindow: string;
  coldChain: boolean;
  co2Kg: number;
  rating: number;
  notes?: string;
  routeType?: "domestic" | "cross_border";
  rateType?: "indicative";
  expiresAt: string;
}

export interface ShipmentEvent {
  id: string;
  shipmentId: string;
  ts: string;
  status: ShipmentStatus;
  location?: string;
  lat?: number;
  lng?: number;
  note?: string;
  source: "system" | "partner_api" | "driver_app" | "manual" | "blockchain";
  blockchainTxHash?: string;
}

export interface Shipment {
  id: string;
  trackingId: string;
  orderId?: string;
  senderId: string;
  receiverId?: string;
  partnerId: string;
  partnerName: string;
  service: ShipServiceType;
  pickup: ShipAddress;
  drop: ShipAddress;
  items: ShipmentItem[];
  distanceKm: number;
  weightKg: number;
  price: number;
  currency: string;
  status: ShipmentStatus;
  eta?: string;
  carrierTrackingNumber?: string;
  pickupWindow?: string;
  notes?: string;
  blockchainTxHash?: string;
  notifyEmail?: string;
  notifyWhatsapp?: string;
  // Adapter / 3rd-party carrier handoff
  externalId?: string;            // Carrier's own consignment id
  externalTrackingNumber?: string; // Tracking number to print on label
  externalTrackingUrl?: string;    // Carrier-hosted tracking link
  labelUrl?: string;               // PDF label download URL
  adapterName?: string;            // e.g. "royal-mail", "dpd", "mock"
  createdAt: string;
  updatedAt: string;
}

const shipAddressSchema = z.object({
  name: z.string().min(1).max(120),
  phone: z.string().min(5).max(40),
  email: z.string().email().optional(),
  line1: z.string().min(1).max(200),
  line2: z.string().max(200).optional(),
  city: z.string().min(1).max(100),
  postcode: z.string().min(2).max(20),
  country: z.string().regex(/^[A-Z]{2}$/, "Country must be an ISO-2 code (e.g. GB, US, IN)"),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

const shipmentItemSchema = z.object({
  name: z.string().min(1).max(120),
  category: z.string().max(60).optional(),
  quantity: z.number().int().positive(),
  weightKg: z.number().positive().max(5000),
  coldChain: z.boolean().optional(),
  fragile: z.boolean().optional(),
  declaredValue: z.number().nonnegative().optional(),
});

export const quoteShipmentSchema = z.object({
  pickup: shipAddressSchema,
  drop: shipAddressSchema,
  items: z.array(shipmentItemSchema).min(1).max(50),
  service: shipServiceTypeSchema.optional(),
  pickupWindow: z.string().max(120).optional(),
});

export const bookShipmentSchema = quoteShipmentSchema.extend({
  quoteId: z.string().min(1),
  orderId: z.string().optional(),
  notes: z.string().max(500).optional(),
  notifyEmail: z.string().email().optional(),
  notifyWhatsapp: z.string().max(40).optional(),
});

export type QuoteShipmentInput = z.infer<typeof quoteShipmentSchema>;
export type BookShipmentInput = z.infer<typeof bookShipmentSchema>;

// Dietary Tags
export interface DietaryTag {
  id: string;
  name: string;
  icon: string;
  description: string;
  category: "diet" | "allergy" | "health" | "lifestyle";
}

export const DIETARY_TAGS: DietaryTag[] = [
  { id: "keto", name: "Keto", icon: "Flame", description: "Low-carb, high-fat diet friendly", category: "diet" },
  { id: "vegan", name: "Vegan", icon: "Leaf", description: "No animal products", category: "diet" },
  { id: "vegetarian", name: "Vegetarian", icon: "Carrot", description: "No meat products", category: "diet" },
  { id: "paleo", name: "Paleo", icon: "Bone", description: "Paleolithic diet friendly", category: "diet" },
  { id: "mediterranean", name: "Mediterranean", icon: "Fish", description: "Mediterranean diet staples", category: "diet" },
  { id: "whole30", name: "Whole30", icon: "Apple", description: "Clean eating compliant", category: "diet" },
  { id: "high-protein", name: "High Protein", icon: "Dumbbell", description: "Gym & bodybuilding friendly", category: "lifestyle" },
  { id: "gluten-free", name: "Gluten-Free", icon: "WheatOff", description: "No gluten containing ingredients", category: "allergy" },
  { id: "dairy-free", name: "Dairy-Free", icon: "MilkOff", description: "No dairy products", category: "allergy" },
  { id: "nut-free", name: "Nut-Free", icon: "Ban", description: "No tree nuts or peanuts", category: "allergy" },
  { id: "diabetic", name: "Diabetic-Friendly", icon: "Heart", description: "Low glycemic, blood sugar friendly", category: "health" },
  { id: "heart-healthy", name: "Heart Healthy", icon: "HeartPulse", description: "Low sodium, heart-healthy", category: "health" },
  { id: "organic", name: "Organic", icon: "Sprout", description: "Certified organic product", category: "lifestyle" },
  { id: "ayurvedic", name: "Ayurvedic", icon: "Sparkles", description: "Traditional Ayurvedic foods", category: "lifestyle" },
];
