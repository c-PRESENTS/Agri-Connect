import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { User } from "@shared/schema";
import { regions } from "@/lib/categories";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useCurrency } from "@/contexts/currency-context";
import { hasValidCoordinates } from "@/lib/public-map-location";

const REGION_SOURCE_KEY = "agriconnect-region-source";
const LIVE_LOCATION_STORAGE_KEY = "agriconnect-live-location-v1";
export const LIVE_LOCATION_EVENT = "agriconnect-live-location-changed";

export type LiveLocationStatus =
  | "idle"
  | "requesting"
  | "active"
  | "denied"
  | "unavailable";

export interface LiveLocation {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  heading: number | null;
  speed: number | null;
  label: string;
  countryCode: string | null;
  updatedAt: string;
  source: "device" | "profile" | "manual";
}

interface LiveLocationContextValue {
  location: LiveLocation | null;
  status: LiveLocationStatus;
  isTracking: boolean;
  error: string | null;
  refresh(): void;
  setManualLocation(location: Pick<LiveLocation, "latitude" | "longitude" | "label" | "countryCode"> & {
    city?: string;
    region?: string;
    postalCode?: string | null;
  }): void;
  startTracking(): void;
  stopTracking(): void;
}

const LiveLocationContext = createContext<LiveLocationContextValue | null>(null);

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const radius = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function readStoredDeviceLocation(): LiveLocation | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(LIVE_LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LiveLocation>;
    if (!hasValidCoordinates(parsed.latitude, parsed.longitude)) return null;
    return {
      latitude: parsed.latitude as number,
      longitude: parsed.longitude as number,
      accuracyMeters: typeof parsed.accuracyMeters === "number" && Number.isFinite(parsed.accuracyMeters) ? parsed.accuracyMeters : null,
      heading: typeof parsed.heading === "number" && Number.isFinite(parsed.heading) ? parsed.heading : null,
      speed: typeof parsed.speed === "number" && Number.isFinite(parsed.speed) ? parsed.speed : null,
      label: typeof parsed.label === "string" && parsed.label.trim() ? parsed.label.trim() : "Current device location",
      countryCode: typeof parsed.countryCode === "string" && parsed.countryCode.trim() ? parsed.countryCode.trim().toUpperCase() : null,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
      source: parsed.source === "manual" ? "manual" : "device",
    };
  } catch {
    return null;
  }
}

function writeStoredDeviceLocation(value: LiveLocation | null): void {
  if (typeof window === "undefined") return;
  try {
    if (value && (value.source === "device" || value.source === "manual")) {
      window.sessionStorage.setItem(LIVE_LOCATION_STORAGE_KEY, JSON.stringify(value));
    } else {
      window.sessionStorage.removeItem(LIVE_LOCATION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function profileFallback(user: User | null): LiveLocation | null {
  if (
    !user?.location ||
    !hasValidCoordinates(user.latitude, user.longitude)
  ) return null;
  return {
    latitude: user.latitude as number,
    longitude: user.longitude as number,
    accuracyMeters: null,
    heading: null,
    speed: null,
    label: user.location,
    countryCode: null,
    updatedAt: user.updatedAt?.toString() ?? new Date().toISOString(),
    source: "profile",
  };
}

function normalizeServerLocation(
  value: unknown,
  extras?: { heading?: number | null; speed?: number | null },
): LiveLocation | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (!hasValidCoordinates(candidate.latitude, candidate.longitude)) return null;

  const accuracyMeters = typeof candidate.accuracyMeters === "number" &&
    Number.isFinite(candidate.accuracyMeters) &&
    candidate.accuracyMeters >= 0
    ? candidate.accuracyMeters
    : null;

  return {
    latitude: candidate.latitude as number,
    longitude: candidate.longitude as number,
    accuracyMeters,
    heading: extras?.heading ?? null,
    speed: extras?.speed ?? null,
    label: typeof candidate.label === "string" && candidate.label.trim()
      ? candidate.label.trim()
      : "Current device location",
    countryCode: typeof candidate.countryCode === "string" && candidate.countryCode.trim()
      ? candidate.countryCode.trim().toUpperCase()
      : null,
    updatedAt: typeof candidate.updatedAt === "string" && candidate.updatedAt
      ? candidate.updatedAt
      : new Date().toISOString(),
    source: "device",
  };
}

export function LiveLocationProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const { setRegion } = useCurrency();
  const queryClient = useQueryClient();
  const [location, setLocation] = useState<LiveLocation | null>(() => readStoredDeviceLocation());
  const [status, setStatus] = useState<LiveLocationStatus>(() => (readStoredDeviceLocation() ? "active" : "idle"));
  const [isTracking, setIsTracking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastAutoCheckRef = useRef<string | null>(null);
  const latestLocationRef = useRef<LiveLocation | null>(location);
  const watchIdRef = useRef<number | null>(null);
  const lastGeocodeRef = useRef<{ lat: number; lng: number; at: number } | null>(null);
  const lastInvalidatedRef = useRef<{ lat: number; lng: number; at: number } | null>(null);

  const applyLocation = useCallback((next: LiveLocation, options?: { invalidate?: boolean }) => {
    latestLocationRef.current = next;
    setLocation(next);
    setStatus("active");
    setError(null);
    writeStoredDeviceLocation(next);
    window.dispatchEvent(new CustomEvent(LIVE_LOCATION_EVENT, { detail: next }));

    if (
      next.countryCode &&
      localStorage.getItem(REGION_SOURCE_KEY) !== "manual"
    ) {
      const region = regions.find((candidate) => candidate.code === next.countryCode);
      if (region) {
        setRegion(region, "live-location");
      }
    }

    const now = Date.now();
    const lastInv = lastInvalidatedRef.current;
    const movedEnough = !lastInv || haversineKm(lastInv.lat, lastInv.lng, next.latitude, next.longitude) >= 0.5;
    if (options?.invalidate !== false && (movedEnough || now - (lastInv?.at ?? 0) > 60_000)) {
      lastInvalidatedRef.current = { lat: next.latitude, lng: next.longitude, at: now };
      void queryClient.invalidateQueries({
        predicate: (query) => {
          const key = String(query.queryKey[0] ?? "");
          return key.startsWith("/api/products") ||
            key.startsWith("/api/local-needs") ||
            key.startsWith("/api/marketplace/search");
        },
      });
    }
  }, [queryClient, setRegion]);

  const syncPosition = useCallback(async (position: GeolocationPosition) => {
    const { latitude, longitude, accuracy, heading, speed } = position.coords;
    if (!hasValidCoordinates(latitude, longitude)) {
      setStatus("unavailable");
      setError("The browser returned an invalid location. Please refresh and try again.");
      return;
    }

    const validHeading = typeof heading === "number" && Number.isFinite(heading) && heading >= 0 ? heading : null;
    const validSpeed = typeof speed === "number" && Number.isFinite(speed) && speed >= 0 ? speed : null;
    const validAccuracy = typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null;

    const prev = latestLocationRef.current;
    const preservedLabel = prev?.source === "device" && prev.label !== "Current device location"
      ? prev.label
      : "Current device location";
    const preservedCountry = prev?.source === "device" ? prev.countryCode : null;

    const localLocation: LiveLocation = {
      latitude,
      longitude,
      accuracyMeters: validAccuracy,
      heading: validHeading,
      speed: validSpeed,
      label: preservedLabel,
      countryCode: preservedCountry,
      updatedAt: new Date().toISOString(),
      source: "device",
    };
    applyLocation(localLocation);

    const now = Date.now();
    const lastGeo = lastGeocodeRef.current;
    const movedForGeocode = !lastGeo || haversineKm(lastGeo.lat, lastGeo.lng, latitude, longitude) >= 0.25;
    const needsLabel = preservedLabel === "Current device location" || !preservedCountry;
    if (!needsLabel && !movedForGeocode && now - (lastGeo?.at ?? 0) < 60_000) {
      return;
    }
    lastGeocodeRef.current = { lat: latitude, lng: longitude, at: now };

    if (isAuthenticated) {
      try {
        const response = await apiRequest("PUT", "/api/auth/live-location", {
          latitude,
          longitude,
          accuracyMeters: validAccuracy,
        });
        const serverLocation = normalizeServerLocation(await response.json(), {
          heading: validHeading,
          speed: validSpeed,
        });
        if (serverLocation) applyLocation(serverLocation, { invalidate: false });
      } catch {
        setError("Live location is active locally but could not be synchronized.");
      }
      return;
    }

    try {
      const response = await fetch(`/api/location/reverse?lat=${encodeURIComponent(latitude)}&lng=${encodeURIComponent(longitude)}`);
      if (!response.ok) return;
      const resolved = await response.json();
      const guestLocation = normalizeServerLocation(
        { ...resolved, latitude, longitude, accuracyMeters: validAccuracy },
        { heading: validHeading, speed: validSpeed },
      );
      if (guestLocation) applyLocation(guestLocation, { invalidate: false });
    } catch {
      // Keep local coordinates active even if reverse-geocoding is temporarily unavailable
    }
  }, [applyLocation, isAuthenticated]);

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null && "geolocation" in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
    setIsTracking(false);
  }, []);

  const handleGeolocationError = useCallback((geolocationError: GeolocationPositionError) => {
    const fallback = latestLocationRef.current?.source === "device" || latestLocationRef.current?.source === "manual"
      ? latestLocationRef.current
      : profileFallback(user);
    if (geolocationError.code === geolocationError.PERMISSION_DENIED) {
      stopWatch();
      latestLocationRef.current = fallback;
      setLocation(fallback);
      if (fallback?.source !== "manual") writeStoredDeviceLocation(null);
      setStatus("denied");
      setError("Location permission was denied. Enable location access in your browser to track your exact position.");
      window.dispatchEvent(new CustomEvent(LIVE_LOCATION_EVENT, { detail: fallback }));
      return;
    }
    latestLocationRef.current = fallback;
    setLocation(fallback);
    setStatus(fallback ? "active" : "unavailable");
    setError(
      fallback
        ? "GPS signal temporarily weak — showing last known location."
        : "Live location is unavailable right now. Check GPS/location settings and try again.",
    );
  }, [stopWatch, user]);

  const beginLiveTracking = useCallback(() => {
    if (!("geolocation" in navigator)) {
      const fallback = profileFallback(user);
      latestLocationRef.current = fallback;
      setLocation(fallback);
      setStatus("unavailable");
      setIsTracking(false);
      setError("This browser does not support live GPS location.");
      window.dispatchEvent(new CustomEvent(LIVE_LOCATION_EVENT, { detail: fallback }));
      return;
    }

    setStatus((current) => (current === "active" ? "active" : "requesting"));
    setError(null);

    // Immediate high-accuracy fix for instant snap-to-location
    navigator.geolocation.getCurrentPosition(
      (position) => void syncPosition(position),
      handleGeolocationError,
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
    );

    // Start continuous watchPosition for real-time Google-Maps-style tracking
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => void syncPosition(position),
      handleGeolocationError,
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 5_000 },
    );
    setIsTracking(true);
  }, [handleGeolocationError, syncPosition, user]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && "geolocation" in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (isLoading) return;
    const identityKey = isAuthenticated && user ? user.id : "guest";
    if (lastAutoCheckRef.current === identityKey) return;
    lastAutoCheckRef.current = identityKey;

    const stored = readStoredDeviceLocation();
    const fallback = stored ?? profileFallback(user);
    if (stored?.source === "manual") {
      latestLocationRef.current = stored;
      setLocation(stored);
      setStatus("active");
      window.dispatchEvent(new CustomEvent(LIVE_LOCATION_EVENT, { detail: stored }));
      return;
    }
    if (!("geolocation" in navigator)) {
      latestLocationRef.current = fallback;
      setLocation(fallback);
      setStatus(fallback ? "active" : "unavailable");
      return;
    }

    if (fallback) {
      latestLocationRef.current = fallback;
      setLocation(fallback);
      setStatus("active");
      window.dispatchEvent(new CustomEvent(LIVE_LOCATION_EVENT, { detail: fallback }));
    }

    if (!navigator.permissions?.query) {
      return;
    }

    let active = true;
    void navigator.permissions.query({ name: "geolocation" as PermissionName }).then((permission) => {
      if (!active) return;
      if (permission.state === "granted") {
        beginLiveTracking();
      } else if (permission.state === "denied") {
        setStatus("denied");
        setError("Location permission was denied. Enable location access in your browser to track your exact position.");
      }
    }).catch(() => {
      // Ignore Permissions API errors
    });
    return () => {
      active = false;
    };
  }, [beginLiveTracking, isAuthenticated, isLoading, user]);

  const refresh = useCallback(() => {
    beginLiveTracking();
  }, [beginLiveTracking]);

  const startTracking = useCallback(() => {
    beginLiveTracking();
  }, [beginLiveTracking]);

  const stopTracking = useCallback(() => {
    stopWatch();
  }, [stopWatch]);

  const setManualLocation = useCallback((selected: Pick<LiveLocation, "latitude" | "longitude" | "label" | "countryCode"> & {
    city?: string;
    region?: string;
    postalCode?: string | null;
  }) => {
    if (!hasValidCoordinates(selected.latitude, selected.longitude)) return;
    stopWatch();
    const next: LiveLocation = {
      ...selected,
      accuracyMeters: null,
      heading: null,
      speed: null,
      countryCode: selected.countryCode?.toUpperCase() ?? null,
      updatedAt: new Date().toISOString(),
      source: "manual",
    };
    applyLocation(next);
    const countryRegion = next.countryCode && regions.find((candidate) => candidate.code === next.countryCode);
    if (countryRegion) setRegion(countryRegion, "manual");
    if (isAuthenticated && next.countryCode) {
      const labelParts = next.label.split(",").map((part) => part.trim()).filter(Boolean);
      void apiRequest("PATCH", "/api/auth/profile", {
        preferredCountryCode: next.countryCode,
        preferredCity: selected.city ?? (countryRegion ? null : labelParts[0] ?? null),
        preferredRegion: selected.region ?? null,
        preferredPostalCode: selected.postalCode ?? null,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
      }).catch(() => {
        setError("Location is active for this session, but your account preference could not be saved.");
      });
    }
  }, [applyLocation, isAuthenticated, setRegion, stopWatch]);

  const value = useMemo<LiveLocationContextValue>(() => ({
    location,
    status,
    isTracking,
    error,
    refresh,
    setManualLocation,
    startTracking,
    stopTracking,
  }), [error, isTracking, location, refresh, setManualLocation, startTracking, status, stopTracking]);

  return <LiveLocationContext.Provider value={value}>{children}</LiveLocationContext.Provider>;
}

export function useLiveLocation(): LiveLocationContextValue {
  const context = useContext(LiveLocationContext);
  if (!context) throw new Error("useLiveLocation must be used inside LiveLocationProvider");
  return context;
}
