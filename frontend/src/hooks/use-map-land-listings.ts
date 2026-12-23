import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  CommunityPlotListing,
  LandInvestmentListing,
  LandSaleListing,
} from "@shared/schema";
import { hasValidPublicCoordinates } from "@/lib/public-map-location";

export interface MapLandListing {
  id: string;
  category: "sale" | "investment" | "community";
  title: string;
  description: string;
  location: string;
  latitude: number;
  longitude: number;
  areaLabel: string;
  amount: number;
  amountKind: "total" | "minimum" | "monthly";
  facts: string[];
}

interface LandListingsResponse {
  sale?: LandSaleListing[];
  investment?: LandInvestmentListing[];
  community?: CommunityPlotListing[];
}

export function normalizeMapLandListings(
  response?: LandListingsResponse,
): MapLandListing[] {
  if (!response) return [];

  const saleListings: MapLandListing[] = (response.sale ?? [])
    .filter((listing) => hasValidPublicCoordinates(listing.latitude, listing.longitude))
    .map((listing) => ({
      id: listing.id,
      category: "sale",
      title: listing.title,
      description: listing.description,
      location: listing.location,
      latitude: listing.latitude,
      longitude: listing.longitude,
      areaLabel: `${listing.area} ${listing.areaUnit}`,
      amount: listing.totalPrice,
      amountKind: "total",
      facts: [
        listing.soilType,
        listing.waterAccess ? "Water access" : "",
        listing.powerConnection ? "Power connection" : "",
        listing.roadAccess ? "Road access" : "",
        listing.isVerified ? "Verified listing" : "",
      ].filter(Boolean),
    }));

  const investmentListings: MapLandListing[] = (response.investment ?? [])
    .filter((listing) => hasValidPublicCoordinates(listing.latitude, listing.longitude))
    .map((listing) => ({
      id: listing.id,
      category: "investment",
      title: listing.title,
      description: listing.description,
      location: listing.location,
      latitude: listing.latitude,
      longitude: listing.longitude,
      areaLabel: `${listing.area} ${listing.areaUnit}`,
      amount: listing.minimumInvestment,
      amountKind: "minimum",
      facts: [
        listing.cropType ? `Crop: ${listing.cropType}` : "",
        Number.isFinite(listing.projectedReturn) ? `Projected return: ${listing.projectedReturn}%` : "",
        listing.duration ? `Duration: ${listing.duration}` : "",
        `${listing.currentInvestors} of ${listing.maxInvestors} investors`,
      ].filter(Boolean),
    }));

  const communityListings: MapLandListing[] = (response.community ?? [])
    .filter((listing) => hasValidPublicCoordinates(listing.latitude, listing.longitude))
    .map((listing) => ({
      id: listing.id,
      category: "community",
      title: listing.title,
      description: listing.description,
      location: listing.location,
      latitude: listing.latitude,
      longitude: listing.longitude,
      areaLabel: `${listing.plotSize} ${listing.plotSizeUnit}`,
      amount: listing.monthlyFee,
      amountKind: "monthly",
      facts: [
        `${listing.availableSlots} of ${listing.totalSlots} spaces available`,
        listing.cropsGrown.length ? `Crops: ${listing.cropsGrown.join(", ")}` : "",
        listing.amenities.length ? `Amenities: ${listing.amenities.join(", ")}` : "",
      ].filter(Boolean),
    }));

  return [...saleListings, ...investmentListings, ...communityListings];
}

export function useMapLandListings() {
  const query = useQuery<LandListingsResponse>({
    queryKey: ["/api/land-listings"],
    staleTime: 30_000,
  });
  const listings = useMemo(
    () => normalizeMapLandListings(query.data),
    [query.data],
  );

  return { ...query, listings };
}
