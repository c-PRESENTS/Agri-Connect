import type { Product, ProductFilters } from "@shared/schema";
import { storage } from "../storage";
import { haversineKm } from "../shipping/quote-engine";
import { regionalMarketplaceRepository } from "../repositories/regional-marketplace-repository";

type MarketplaceSearch = ProductFilters & {
  latitude?: number;
  longitude?: number;
  regionId?: string;
  quantity?: number;
  page?: number;
  pageSize?: number;
  scope?: "local" | "global";
  radiusKm?: number;
};

type EnrichedMarketplaceProduct = Product & {
  organisationId?: string | null;
  organisationName?: string | null;
};

export function isWithinMarketplaceRadius(
  distanceKm: number | undefined,
  radiusKm: number | undefined,
  hasPublicCoordinates: boolean,
): boolean {
  if (radiusKm == null) return true;
  return hasPublicCoordinates && distanceKm != null && Number.isFinite(distanceKm) && distanceKm <= radiusKm;
}

function sellerMarkers(products: EnrichedMarketplaceProduct[]) {
  const grouped = new Map<string, {
    sellerId: string;
    sellerName: string;
    latitude: number;
    longitude: number;
    location: string;
    regionName: string | null;
    organisationId: string | null;
    organisationName: string | null;
    locationType: "business" | "farm" | "warehouse" | null;
    isLocal: boolean;
    isOnline: boolean;
    productCount: number;
    minimumPrice: number;
    currency: string;
    rating: number;
    distance?: number;
    productIds: string[];
  }>();
  for (const product of products) {
    if (!Number.isFinite(product.farmerLatitude) || !Number.isFinite(product.farmerLongitude)
      || product.farmerLatitude < -90 || product.farmerLatitude > 90
      || product.farmerLongitude < -180 || product.farmerLongitude > 180
      || (product.farmerLatitude === 0 && product.farmerLongitude === 0)) continue;
    const current = grouped.get(product.farmerId);
    if (current) {
      current.productCount += 1;
      current.minimumPrice = Math.min(current.minimumPrice, product.price);
      if (product.localFulfilmentEligible) current.isLocal = true;
      if (product.farmerIsOnline) current.isOnline = true;
      if (!current.organisationName && product.organisationName) {
        current.organisationId = product.organisationId ?? null;
        current.organisationName = product.organisationName;
      }
        if (!current.locationType && product.farmerLocationType) current.locationType = product.farmerLocationType;
      if (current.productIds.length < 50) current.productIds.push(product.id);
    } else if (grouped.size < 200) {
      grouped.set(product.farmerId, {
        sellerId: product.farmerId,
        sellerName: product.farmerName,
        latitude: product.farmerLatitude,
        longitude: product.farmerLongitude,
        location: product.farmerLocation || product.regionName || "Location not specified",
        regionName: product.regionName ?? null,
        organisationId: product.organisationId ?? null,
        organisationName: product.organisationName ?? null,
        locationType: product.farmerLocationType ?? null,
        isLocal: Boolean(product.localFulfilmentEligible),
        isOnline: product.farmerIsOnline === true,
        productCount: 1,
        minimumPrice: product.price,
        currency: product.currency || "GBP",
        rating: product.farmerRating,
        distance: product.distance,
        productIds: [product.id],
      });
    }
  }
  return Array.from(grouped.values());
}

export class RegionalMarketplaceService {
  async search(input: MarketplaceSearch) {
    const page = Math.max(1, input.page ?? 1);
    const pageSize = Math.min(60, Math.max(1, input.pageSize ?? 24));
    const resolvedRegion = input.regionId
      ? (await regionalMarketplaceRepository.listRegions()).find((region) => region.id === input.regionId) ?? null
      : input.latitude != null && input.longitude != null
        ? await regionalMarketplaceRepository.resolveNearestOperationalRegion(input.latitude, input.longitude)
        : null;
    const effectiveRegionId = input.regionId ?? (resolvedRegion ? String(resolvedRegion.id) : undefined);
    let products = await storage.getProducts({
      categoryId: input.categoryId,
      subcategoryId: input.subcategoryId,
      search: input.search,
      isOrganic: input.isOrganic,
      inStock: true,
      rating: input.rating,
      minPrice: input.minPrice,
      maxPrice: input.maxPrice,
      qualityGrade: input.qualityGrade,
      sortBy: input.sortBy,
    });
    const eligibility = await regionalMarketplaceRepository.getEligibleProductRegions(products.map((product) => product.id));
    const enrichedProducts: EnrichedMarketplaceProduct[] = products.flatMap((product) => {
      const approved = eligibility.get(product.id);
      if (!approved || (input.quantity && product.stock < input.quantity)) return [];
      const hasPublicCoords = Number.isFinite(product.farmerLatitude) &&
        Number.isFinite(product.farmerLongitude) &&
        !(product.farmerLatitude === 0 && product.farmerLongitude === 0);
      const distance = input.latitude != null && input.longitude != null && hasPublicCoords
        ? Math.round(haversineKm({ lat: input.latitude, lng: input.longitude }, { lat: product.farmerLatitude, lng: product.farmerLongitude }) * 10) / 10
        : undefined;
      if (!isWithinMarketplaceRadius(distance, input.radiusKm, hasPublicCoords)) return [];
      const localFulfilmentEligible = approved.canFulfil && Boolean(effectiveRegionId && effectiveRegionId === approved.regionId);
      if (input.scope === "local" && !localFulfilmentEligible) return [];
      return [{
        ...product,
        regionId: approved.regionId,
        regionName: approved.regionName,
        organisationId: approved.organisationId,
        organisationName: approved.organisationName,
        distance,
        localFulfilmentEligible,
      }];
    });
    enrichedProducts.sort((a, b) => {
      if (a.localFulfilmentEligible !== b.localFulfilmentEligible) return a.localFulfilmentEligible ? -1 : 1;
      if (input.sortBy === "price_asc") return a.price - b.price;
      if (input.sortBy === "price_desc") return b.price - a.price;
      if (input.sortBy === "rating") return b.farmerRating - a.farmerRating;
      return (a.distance ?? Number.POSITIVE_INFINITY) - (b.distance ?? Number.POSITIVE_INFINITY);
    });
    const total = enrichedProducts.length;
    const start = (page - 1) * pageSize;
    const pageProducts = enrichedProducts.slice(start, start + pageSize);
    const localCount = enrichedProducts.filter((product) => product.localFulfilmentEligible).length;
    return {
      query: { categoryId: input.categoryId ?? null, subcategoryId: input.subcategoryId ?? null, search: input.search ?? "", regionId: effectiveRegionId ?? null, scope: input.scope ?? "global" },
      resolvedRegion,
      products: pageProducts,
      markers: sellerMarkers(enrichedProducts),
      pagination: { page, pageSize, total, pageCount: Math.ceil(total / pageSize) },
      summary: { localCount, globalCount: total - localCount },
    };
  }
}

export const regionalMarketplaceService = new RegionalMarketplaceService();
