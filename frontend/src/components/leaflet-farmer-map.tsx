import "leaflet/dist/leaflet.css";
import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from "react-leaflet";
import L from "leaflet";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Star, Package, MapPin, Wifi, Map, Mountain, Globe,
  Satellite, Navigation, Plus, X, Users, ShoppingBag,
  BarChart3, Flame, Clock, Phone, CheckCircle2, AlertCircle,
  Locate, AlertTriangle, Landmark, ZoomIn, ZoomOut, Maximize2,
} from "lucide-react";
import { resolveProductImageForProduct } from "@/lib/product-images";
import { getPublicLocationLabel, hasValidCoordinates, hasValidPublicCoordinates } from "@/lib/public-map-location";
import type { Product, LocalNeed } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useCurrency } from "@/contexts/currency-context";
import { useLiveLocation } from "@/contexts/live-location-context";
import { getRegionMapCenter } from "@/lib/region-detection";
import { useMapLandListings } from "@/hooks/use-map-land-listings";
import {
  MAP_TILE_REFERRER_POLICY,
  OPENSTREETMAP_ATTRIBUTION,
  OPENSTREETMAP_TILE_URL,
} from "@/lib/map-tiles";

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
});

const HYBRID_LABELS_URL =
  "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";

const TILE_LAYERS = {
  standard: { url: OPENSTREETMAP_TILE_URL, attribution: OPENSTREETMAP_ATTRIBUTION, icon: Map },
  satellite: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attribution: "© Esri", icon: Satellite },
  terrain: { url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", attribution: "© OpenTopoMap", icon: Mountain },
  hybrid: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attribution: "© Esri", icon: Globe },
} as const;

type LayerKey = keyof typeof TILE_LAYERS;

interface FarmerMarker {
  id: string; name: string; avatar: string;
  latitude: number; longitude: number;
  isOnline: boolean; productCount: number; rating: number;
  products: string[]; location: string; totalStock: number;
  topProduct?: Product;
}

export interface LeafletFarmerMapProps {
  products: Product[];
  onFarmerClick?: (farmerId: string) => void;
  height?: string;
  showControls?: boolean;
  initialZoom?: number;
  center?: [number, number];
  tileStyle?: LayerKey;
  showLayerSwitcher?: boolean;
  showHeatmap?: boolean;
  mapOverlays?: { farmers?: boolean; needs?: boolean; heatmap?: boolean; land?: boolean };
  /** When set, the map flies to this farmer and opens their popup. Used to
   *  sync external selection (e.g. clicking a row in the seller list) with
   *  the map view. */
  selectedFarmerId?: string | null;
}

const makeFarmerIcon = (isOnline: boolean, selected: boolean = false) => L.divIcon({
  html: `<div style="width:${selected ? 32 : 22}px;height:${selected ? 32 : 22}px;border-radius:50%;background:${isOnline ? "linear-gradient(135deg,#22c55e,#16a34a)" : "linear-gradient(135deg,#9ca3af,#6b7280)"};border:${selected ? 2.5 : 2}px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.3),0 0 0 ${selected ? 4 : 2}px ${selected ? "rgba(59,130,246,0.45)" : isOnline ? "rgba(34,197,94,0.2)" : "rgba(156,163,175,0.2)"}${selected ? ",0 0 14px rgba(59,130,246,0.6)" : ""};display:flex;align-items:center;justify-content:center;cursor:pointer;position:relative;${selected ? "animation:selectedPulse 1.6s ease-out infinite;" : ""}"><svg width="${selected ? 14 : 10}" height="${selected ? 14 : 10}" viewBox="0 0 24 24" fill="white"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>${isOnline ? `<div style="position:absolute;top:-1px;right:-1px;width:${selected ? 8 : 7}px;height:${selected ? 8 : 7}px;border-radius:50%;background:#22c55e;border:1.5px solid white;"></div>` : ""}</div>`,
  className: "",
  iconSize: [22, 22],
  iconAnchor: [11, 22],
  popupAnchor: [0, -24],
});

const makeLandIcon = () => L.divIcon({
  html: `<div style="width:24px;height:24px;border-radius:8px;background:linear-gradient(135deg,#059669,#10b981);border:2px solid white;box-shadow:0 3px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:white;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg></div>`,
  className: "",
  iconSize: [24, 24],
  iconAnchor: [12, 24],
  popupAnchor: [0, -26],
});

const makeNeedIcon = (urgency: string) => {
  const colors = { high: "#ef4444", medium: "#f59e0b", low: "#22c55e" };
  const color = colors[urgency as keyof typeof colors] || "#6b7280";
  return L.divIcon({
    html: `<div style="width:20px;height:20px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.25);display:flex;align-items:center;justify-content:center;position:relative;"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>${urgency === "high" ? '<div style="position:absolute;top:-2px;right:-2px;width:7px;height:7px;border-radius:50%;background:#ef4444;border:1.5px solid white;animation:pulse 1.5s infinite;"></div>' : ""}</div>`,
    className: "",
    iconSize: [20, 20],
    iconAnchor: [10, 20],
    popupAnchor: [0, -22],
  });
};

const makeUserLocationIcon = (heading?: number | null) => L.divIcon({
  html: `
    <div style="position:relative;width:20px;height:20px;">
      <div style="position:absolute;inset:0;border-radius:50%;background:rgba(59,130,246,0.2);animation:userPulse 2s ease-out infinite;"></div>
      <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:11px;height:11px;border-radius:50%;background:#3b82f6;border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>
      ${heading != null ? `<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-100%) rotate(${heading}deg);transform-origin:50% 100%;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:10px solid #3b82f6;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.3));"></div>` : ""}
    </div>
  `,
  className: "",
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

const distanceKm = (from: [number, number], to: [number, number]) => {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const latitudeDelta = toRadians(to[0] - from[0]);
  const longitudeDelta = toRadians(to[1] - from[1]);
  const value = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(from[0])) * Math.cos(toRadians(to[0])) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(value)));
};

const toValidLatLng = (latitude: unknown, longitude: unknown): [number, number] | null =>
  hasValidCoordinates(latitude, longitude) ? [latitude as number, longitude as number] : null;

function moveMapWhenReady(
  map: L.Map,
  position: [number, number],
  zoom: number,
  onMoved?: () => void,
): () => void {
  if (!hasValidCoordinates(position[0], position[1]) || !Number.isFinite(zoom)) {
    return () => undefined;
  }

  const container = map.getContainer();
  const safeZoom = Math.min(19, Math.max(1, zoom));
  let animationFrame: number | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let cancelled = false;
  let moved = false;

  const move = (): boolean => {
    if (cancelled || moved || !container.isConnected) return false;
    const bounds = container.getBoundingClientRect();
    if (
      !Number.isFinite(bounds.width) ||
      !Number.isFinite(bounds.height) ||
      bounds.width <= 0 ||
      bounds.height <= 0
    ) return false;

    moved = true;
    resizeObserver?.disconnect();
    if (fallbackTimer != null) clearTimeout(fallbackTimer);
    map.stop();
    map.invalidateSize({ animate: false, pan: false });
    map.setView(position, safeZoom, { animate: false });
    onMoved?.();
    return true;
  };

  animationFrame = window.requestAnimationFrame(() => {
    animationFrame = null;
    if (move()) return;

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        if (move()) resizeObserver?.disconnect();
      });
      resizeObserver.observe(container);
      return;
    }

    fallbackTimer = setTimeout(() => {
      fallbackTimer = null;
      move();
    }, 250);
  });

  return () => {
    cancelled = true;
    if (animationFrame != null) window.cancelAnimationFrame(animationFrame);
    if (fallbackTimer != null) clearTimeout(fallbackTimer);
    resizeObserver?.disconnect();
  };
}

function MapController({ flyTo }: { flyTo: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (!flyTo) return;
    return moveMapWhenReady(map, flyTo, 14);
  }, [flyTo, map]);
  return null;
}

function RegionCenterController({
  regionCode,
  center,
  preserveCurrentLocation,
}: {
  regionCode: string;
  center: [number, number];
  preserveCurrentLocation: boolean;
}) {
  const map = useMap();
  const lastRegionCode = useRef(regionCode);
  useEffect(() => {
    if (lastRegionCode.current === regionCode) return;
    lastRegionCode.current = regionCode;
    if (!preserveCurrentLocation) map.setView(center, map.getZoom(), { animate: true });
  }, [center, map, preserveCurrentLocation, regionCode]);
  return null;
}

function AutoFitDataController({
  points,
  disabled,
  fitVersion,
}: {
  points: [number, number][];
  disabled: boolean;
  fitVersion: number;
}) {
  const map = useMap();
  const hasAutoFittedRef = useRef(false);
  const lastFitVersionRef = useRef(0);

  useEffect(() => {
    const manualFit = fitVersion > lastFitVersionRef.current;
    if (manualFit) lastFitVersionRef.current = fitVersion;
    if (!manualFit && (disabled || hasAutoFittedRef.current)) return;
    if (points.length === 0) return;

    hasAutoFittedRef.current = true;
    const container = map.getContainer();
    const bounds = container.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    map.invalidateSize({ animate: false, pan: false });
    if (points.length === 1) {
      map.setView(points[0], 10, { animate: manualFit });
    } else {
      map.fitBounds(L.latLngBounds(points), { animate: manualFit, padding: [36, 36], maxZoom: 11 });
    }
  }, [disabled, fitVersion, map, points]);

  return null;
}

function ZoomActionBridge({ mapInstanceRef }: { mapInstanceRef: React.MutableRefObject<L.Map | null> }) {
  const map = useMap();
  useEffect(() => {
    mapInstanceRef.current = map;
    return () => {
      if (mapInstanceRef.current === map) mapInstanceRef.current = null;
    };
  }, [map, mapInstanceRef]);
  return null;
}

function SelectedFarmerController({
  selectedId,
  lat,
  lng,
  markerRefs,
}: {
  selectedId: string | null;
  lat: number | null;
  lng: number | null;
  markerRefs: React.MutableRefObject<Record<string, L.Marker | null>>;
}) {
  const map = useMap();
  const lastIdRef = useRef<string | null>(null);
  useEffect(() => {
    const selectedPosition = toValidLatLng(lat, lng);
    if (!selectedId || !selectedPosition) {
      lastIdRef.current = null;
      return;
    }
    if (lastIdRef.current === selectedId) return;
    lastIdRef.current = selectedId;
    const currentZoom = map.getZoom();
    const targetZoom = Number.isFinite(currentZoom) ? Math.max(currentZoom, 11) : 11;
    let popupTimer: ReturnType<typeof setTimeout> | null = null;
    const cancelMove = moveMapWhenReady(map, selectedPosition, targetZoom, () => {
      popupTimer = setTimeout(() => {
        const marker = markerRefs.current[selectedId];
        if (marker && !marker.isPopupOpen()) marker.openPopup();
      }, 250);
    });
    return () => {
      cancelMove();
      if (popupTimer != null) clearTimeout(popupTimer);
    };
  }, [selectedId, lat, lng, map, markerRefs]);
  return null;
}

function InvalidateSizeOnMount() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    let frame: number | null = null;

    const syncMapToContainer = () => {
      if (frame != null) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = null;
        const bounds = container.getBoundingClientRect();
        if (bounds.width > 0 && bounds.height > 0) {
          map.invalidateSize({ animate: false, pan: false });
        }
      });
    };

    syncMapToContainer();
    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(syncMapToContainer)
      : null;
    observer?.observe(container);

    const fallback = setTimeout(syncMapToContainer, 500);
    return () => {
      observer?.disconnect();
      clearTimeout(fallback);
      if (frame != null) window.cancelAnimationFrame(frame);
    };
  }, [map]);
  return null;
}

export function LeafletFarmerMap({
  products, onFarmerClick,
  height = "100%",
  showControls = true,
  initialZoom = 7,
  center: requestedCenter,
  tileStyle = "standard",
  showLayerSwitcher = true,
  mapOverlays,
  selectedFarmerId,
}: LeafletFarmerMapProps) {
  const { t } = useTranslation();
  const { format, region } = useCurrency();
  const {
    location: liveLocation,
    status: liveLocationStatus,
    error: liveLocationError,
    refresh: refreshLiveLocation,
  } = useLiveLocation();
  const markersRef = useRef<Record<string, L.Marker>>({});
  const mapInstanceRef = useRef<L.Map | null>(null);
  const [fitVersion, setFitVersion] = useState(0);
  const [activeLayer, setActiveLayer] = useState<LayerKey>(tileStyle);

  useEffect(() => {
    if (tileStyle) {
      setActiveLayer(tileStyle);
    }
  }, [tileStyle]);
  const layerLabel = (key: LayerKey) => t(`map.layer_${key}`);
  const [_showFarmers, _setShowFarmers] = useState(true);
  const [_showNeeds, _setShowNeeds] = useState(true);
  const [_showHeatmap, _setShowHeatmap] = useState(false);
  const [_showLand, _setShowLand] = useState(false);
  const showFarmers = mapOverlays !== undefined ? (mapOverlays.farmers ?? true) : _showFarmers;
  const showNeeds = mapOverlays !== undefined ? (mapOverlays.needs ?? false) : _showNeeds;
  const showHeatmap = mapOverlays !== undefined ? (mapOverlays.heatmap ?? false) : _showHeatmap;
  const showLand = mapOverlays !== undefined ? (mapOverlays.land ?? false) : _showLand;
  const {
    listings: landListings,
    isLoading: landListingsLoading,
    isError: landListingsError,
  } = useMapLandListings();
  const [userPos, setUserPos] = useState<[number, number] | null>(null);
  const [userAccuracy, setUserAccuracy] = useState<number | null>(null);
  const [flyTo, setFlyTo] = useState<[number, number] | null>(null);
  const locating = liveLocationStatus === "requesting";
  const hasDeviceLocation = liveLocation?.source === "device";
  const [nearbyOnly, setNearbyOnly] = useState(false);
  const locateError = liveLocationError;
  const [postPanel, setPostPanel] = useState(false);
  const [form, setForm] = useState({ productName: "", quantity: "", unit: "kg", priceRange: "", addressLine: "", city: "Chelmsford", postcode: "", location: "Chelmsford", urgency: "medium" as "high" | "medium" | "low", buyerType: "individual" as any, buyerName: "", description: "" });
  const [postSuccess, setPostSuccess] = useState<LocalNeed | null>(null);

  useEffect(() => {
    if (!liveLocation) {
      setUserPos(null);
      setUserAccuracy(null);
      setFlyTo(null);
      return;
    }
    const latlng = toValidLatLng(liveLocation.latitude, liveLocation.longitude);
    if (!latlng) {
      setUserPos(null);
      setUserAccuracy(null);
      setFlyTo(null);
      return;
    }
    setUserPos(latlng);
    setUserAccuracy(
      typeof liveLocation.accuracyMeters === "number" &&
      Number.isFinite(liveLocation.accuracyMeters) &&
      liveLocation.accuracyMeters >= 0
        ? liveLocation.accuracyMeters
        : null,
    );
    setFlyTo(latlng);
  }, [liveLocation]);

  const { data: localNeeds = [], refetch } = useQuery<LocalNeed[]>({
    queryKey: ["/api/local-needs"],
  });

  const postNeed = useMutation({
    mutationFn: (data: typeof form) => apiRequest("POST", "/api/local-needs", data),
    onSuccess: async (res) => {
      const created = await res.json();
      setPostSuccess(created);
      setPostPanel(false);
      setForm({ productName: "", quantity: "", unit: "kg", priceRange: "", addressLine: "", city: "Chelmsford", postcode: "", location: "Chelmsford", urgency: "medium", buyerType: "individual", buyerName: "", description: "" });
      refetch();
      const createdPosition = toValidLatLng(created.latitude, created.longitude);
      if (createdPosition) setFlyTo(createdPosition);
      setTimeout(() => setPostSuccess(null), 5000);
    },
  });

  const handleLocate = () => {
    refreshLiveLocation();
  };

  const farmerMarkers: FarmerMarker[] = products.reduce((acc, product) => {
    if (!product.farmerId || !product.farmerName || product.farmerIsVerified !== true) return acc;
    if (!hasValidPublicCoordinates(product.farmerLatitude, product.farmerLongitude)) return acc;
    const existing = acc.find(m => m.id === product.farmerId);
    if (existing) {
      if (!existing.products.includes(product.name)) {
        existing.products.push(product.name);
        existing.productCount++;
        existing.totalStock += product.stock;
      }
    } else {
      acc.push({
        id: product.farmerId,
        name: product.farmerName.trim(),
        avatar: product.farmerAvatar || "",
        latitude: product.farmerLatitude,
        longitude: product.farmerLongitude,
        isOnline: product.farmerIsOnline === true,
        productCount: 1,
        rating: Number.isFinite(product.farmerRating) ? product.farmerRating : 0,
        products: [product.name],
        location: getPublicLocationLabel(product.farmerLocation),
        totalStock: product.stock,
        topProduct: product,
      });
    }
    return acc;
  }, [] as FarmerMarker[]);

  const unmappedFarmerCount = Math.max(
    0,
    new Set(
      products
        .filter(
          (p) =>
            p.farmerId &&
            p.farmerName &&
            p.farmerIsVerified === true,
        )
        .map((product) => product.farmerId),
    ).size - farmerMarkers.length,
  );
  const mappableLocalNeeds = localNeeds.filter((need) =>
    hasValidCoordinates(need.latitude, need.longitude),
  );
  const visibleFarmerMarkers = nearbyOnly && userPos
    ? farmerMarkers.filter((farmer) => distanceKm(userPos, [farmer.latitude, farmer.longitude]) <= 50)
    : farmerMarkers;
  const onlineFarmers = visibleFarmerMarkers.filter(f => f.isOnline).length;
  const currentTile = TILE_LAYERS[activeLayer];
  const center = requestedCenter ?? getRegionMapCenter(region);
  const safeCenter = toValidLatLng(center[0], center[1]) ?? [52.3, -1.0] as [number, number];
  const safeInitialZoom = Number.isFinite(initialZoom)
    ? Math.min(19, Math.max(1, initialZoom))
    : 7;

  return (
    <div style={{ width: "100%", height }} className="relative select-none">

      {/* ── TOP TOOLBAR OVERLAY ── */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-[1000] flex items-center gap-1.5 flex-wrap pointer-events-none">

        {/* Layer switcher */}
        {showLayerSwitcher && (
          <div className="flex gap-0.5 bg-background/96 backdrop-blur-md border border-border/60 rounded-xl p-0.5 shadow-lg pointer-events-auto">
            {(Object.entries(TILE_LAYERS) as [LayerKey, typeof TILE_LAYERS[LayerKey]][]).map(([key, layer]) => {
              const Icon = layer.icon;
              return (
                <button key={key} onClick={() => setActiveLayer(key)} data-testid={`map-layer-${key}`}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[9px] font-bold uppercase tracking-wide transition-all ${activeLayer === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>
                  <Icon className="h-3 w-3" />
                  <span className="hidden sm:inline">{layerLabel(key)}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Spacer */}
        <div className="flex-1 pointer-events-none" />

        {/* Overlay toggles — hidden when externally controlled */}
        <div className={`flex gap-1 pointer-events-auto ${mapOverlays !== undefined ? "hidden" : ""}`}>
          <button onClick={() => _setShowFarmers(v => !v)} data-testid="toggle-farmers"
            className={`flex items-center gap-1 px-2 py-1.5 rounded-xl text-[9px] font-bold border shadow-sm transition-all backdrop-blur-md ${showFarmers ? "bg-green-100 border-green-300 text-green-700 dark:bg-green-900/60 dark:border-green-600 dark:text-green-300" : "bg-background/90 border-border/60 text-muted-foreground"}`}>
            <Users className="h-3 w-3" />
            <span className="hidden sm:inline">{t("map.tab_farmers")}</span>
          </button>
          <button onClick={() => _setShowNeeds(v => !v)} data-testid="toggle-needs"
            className={`flex items-center gap-1 px-2 py-1.5 rounded-xl text-[9px] font-bold border shadow-sm transition-all backdrop-blur-md ${showNeeds ? "bg-amber-100 border-amber-300 text-amber-700 dark:bg-amber-900/60 dark:border-amber-600 dark:text-amber-300" : "bg-background/90 border-border/60 text-muted-foreground"}`}>
            <ShoppingBag className="h-3 w-3" />
            <span className="hidden sm:inline">{t("map.needs_label")} ({localNeeds.length})</span>
          </button>
          <button onClick={() => _setShowHeatmap(v => !v)} data-testid="toggle-heatmap"
            className={`flex items-center gap-1 px-2 py-1.5 rounded-xl text-[9px] font-bold border shadow-sm transition-all backdrop-blur-md ${showHeatmap ? "bg-red-100 border-red-300 text-red-700 dark:bg-red-900/60 dark:border-red-600 dark:text-red-300" : "bg-background/90 border-border/60 text-muted-foreground"}`}>
            <BarChart3 className="h-3 w-3" />
            <span className="hidden sm:inline">{t("map.heatmap_legend")}</span>
          </button>
          <button onClick={() => _setShowLand(v => !v)} data-testid="toggle-land"
            aria-pressed={showLand}
            className={`flex items-center gap-1 px-2 py-1.5 rounded-xl text-[9px] font-bold border shadow-sm transition-all backdrop-blur-md ${showLand ? "bg-emerald-100 border-emerald-300 text-emerald-700 dark:bg-emerald-900/60 dark:border-emerald-600 dark:text-emerald-300" : "bg-background/90 border-border/60 text-muted-foreground"}`}>
            <Landmark className="h-3 w-3" />
            <span className="hidden sm:inline">{t("map.land_listings", "Land")} ({landListings.length})</span>
          </button>
        </div>
      </div>

      {/* Geolocation error toast */}
      {locateError && (
        <div
          className="absolute top-14 left-1/2 -translate-x-1/2 z-[1100] bg-red-50 dark:bg-red-950/90 border border-red-300 dark:border-red-700 text-red-800 dark:text-red-200 px-3 py-1.5 rounded-lg shadow-lg text-[11px] font-medium flex items-center gap-1.5 max-w-[90%]"
          data-testid="toast-locate-error"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{locateError}</span>
        </div>
      )}

      {/* ── RIGHT SIDE BUTTONS ── */}
      {showControls && (
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 z-[1000] flex flex-col gap-1.5">
          {/* One location request feeds every map through the shared context. */}
          <button
            onClick={handleLocate}
            data-testid="btn-locate-me"
            className={`w-9 h-9 flex items-center justify-center rounded-xl backdrop-blur-md border shadow-md transition-all relative ${
              hasDeviceLocation
                ? "bg-blue-600 text-white border-blue-500 hover:bg-blue-700"
                : "bg-white/95 text-slate-800 border-slate-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 dark:bg-slate-900/95 dark:text-slate-100 dark:border-slate-700"
            }`}
            title={t("map.my_location")}
          >
            {locating ? (
              <Navigation className="h-4 w-4 animate-spin text-blue-500" />
            ) : (
              <Locate className="h-4 w-4" />
            )}
            {hasDeviceLocation && (
              <span className="absolute -top-0.5 -right-0.5 inline-flex h-2.5 w-2.5">
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-500 ring-2 ring-background" />
              </span>
            )}
          </button>
          <button
            onClick={() => setNearbyOnly((current) => !current)}
            disabled={!userPos}
            data-testid="btn-located-filter"
            className={`w-9 h-9 flex items-center justify-center rounded-xl backdrop-blur-md border shadow-md transition-all ${
              nearbyOnly ? "bg-blue-600 text-white border-blue-500" : "bg-white/95 text-slate-800 border-slate-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 dark:bg-slate-900/95 dark:text-slate-100 dark:border-slate-700"
            } disabled:cursor-not-allowed disabled:opacity-50`}
            title={userPos ? "Show public farm markers within 50 km" : "Locate yourself to filter nearby public farm markers"}
          >
            <MapPin className="h-4 w-4" />
          </button>
          {/* Zoom in / out */}
          <button
            onClick={() => mapInstanceRef.current?.zoomIn()}
            data-testid="btn-zoom-in"
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/95 text-slate-800 backdrop-blur-md border border-slate-300 shadow-md hover:bg-slate-100 dark:bg-slate-900/95 dark:text-slate-100 dark:border-slate-700 transition-all"
            title="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            onClick={() => mapInstanceRef.current?.zoomOut()}
            data-testid="btn-zoom-out"
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/95 text-slate-800 backdrop-blur-md border border-slate-300 shadow-md hover:bg-slate-100 dark:bg-slate-900/95 dark:text-slate-100 dark:border-slate-700 transition-all"
            title="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          {/* Post a Need */}
          <button onClick={() => setPostPanel(true)} data-testid="btn-post-need"
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-primary text-primary-foreground border border-primary/50 shadow-md hover:bg-primary/90 transition-all"
            title={t("map.post_a_need")}>
            <Plus className="h-4 w-4" />
          </button>
          {/* Fit all mapped sellers */}
          <button onClick={() => setFitVersion((v) => v + 1)} data-testid="btn-fit-all"
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/95 text-emerald-700 backdrop-blur-md border border-slate-300 shadow-md hover:bg-emerald-50 hover:border-emerald-300 dark:bg-slate-900/95 dark:text-emerald-300 dark:border-slate-700 transition-all"
            title="Fit all mapped sellers">
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ── MAP ── */}
      <MapContainer center={safeCenter} zoom={safeInitialZoom} style={{ width: "100%", height: "100%" }} zoomControl={false} scrollWheelZoom={false}>
        <TileLayer key={activeLayer} url={currentTile.url} attribution={currentTile.attribution} referrerPolicy={MAP_TILE_REFERRER_POLICY} maxZoom={19} />
        {activeLayer === "hybrid" && (
          <TileLayer key="hybrid-labels" url={HYBRID_LABELS_URL} attribution="© Esri" maxZoom={19} />
        )}
        <ZoomActionBridge mapInstanceRef={mapInstanceRef} />
        <MapController flyTo={flyTo} />
        <AutoFitDataController
          points={visibleFarmerMarkers.map((f) => [f.latitude, f.longitude] as [number, number])}
          disabled={Boolean(liveLocation || requestedCenter || selectedFarmerId)}
          fitVersion={fitVersion}
        />
        <RegionCenterController regionCode={region.code} center={getRegionMapCenter(region)} preserveCurrentLocation={Boolean(liveLocation || requestedCenter || visibleFarmerMarkers.length > 0)} />
        <InvalidateSizeOnMount />
        {(() => {
          const selF = selectedFarmerId ? farmerMarkers.find((m) => m.id === selectedFarmerId) : null;
          return (
            <SelectedFarmerController
              selectedId={selectedFarmerId ?? null}
              lat={selF?.latitude ?? null}
              lng={selF?.longitude ?? null}
              markerRefs={markersRef}
            />
          );
        })()}

        {/* Heatmap circles */}
        {showHeatmap && visibleFarmerMarkers.map(f => (
          <Circle key={`heat-${f.id}`} center={[f.latitude, f.longitude]} radius={f.totalStock * 10}
            pathOptions={{ color: f.totalStock > 150 ? "#22c55e" : f.totalStock > 80 ? "#f59e0b" : "#ef4444", fillColor: f.totalStock > 150 ? "#22c55e" : f.totalStock > 80 ? "#f59e0b" : "#ef4444", fillOpacity: 0.12, weight: 1.5, opacity: 0.45 }} />
        ))}

        {/* Farmer markers */}
        {showFarmers && visibleFarmerMarkers.map(farmer => (
          <Marker
            key={farmer.id}
            position={[farmer.latitude, farmer.longitude]}
            icon={makeFarmerIcon(farmer.isOnline, farmer.id === selectedFarmerId)}
            ref={(ref) => {
              if (ref) markersRef.current[farmer.id] = ref;
              else delete markersRef.current[farmer.id];
            }}
          >
            <Popup minWidth={240} maxWidth={280}>
              <div className="p-0.5">
                <div className="flex items-center gap-2.5 mb-2">
                  <div className="relative">
                    {farmer.avatar ? (
                      <img src={farmer.avatar} alt={farmer.name} className="w-10 h-10 rounded-full border-2 border-primary/20" />
                    ) : (
                      <div className="w-10 h-10 rounded-full border-2 border-primary/20 bg-muted flex items-center justify-center text-xs font-bold">{farmer.name.slice(0, 1).toUpperCase()}</div>
                    )}
                    <div className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${farmer.isOnline ? "bg-green-500" : "bg-gray-400"}`} />
                  </div>
                  <div>
                    <div className="font-bold text-sm">{farmer.name}</div>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin className="h-3 w-3" />{farmer.location}
                    </div>
                    <div className="flex items-center gap-1 mt-0.5">
                      <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
                      <span className="text-xs font-semibold">{farmer.rating.toFixed(1)}</span>
                      <span className="text-xs text-muted-foreground">· {farmer.productCount} {t("map.products_short")}</span>
                    </div>
                  </div>
                </div>
                {farmer.topProduct && (
                  <div className="mb-2 rounded-lg overflow-hidden border bg-muted/20">
                    <img src={resolveProductImageForProduct(farmer.topProduct).src} alt={farmer.topProduct.name} className="w-full h-16 object-cover" />
                    <div className="px-2 py-1 flex items-center justify-between">
                      <span className="text-[11px] font-medium truncate">{farmer.topProduct.name}</span>
                      <Badge className="text-[9px] bg-primary/10 text-primary border-none">{format(farmer.topProduct.price, { sourceCurrency: farmer.topProduct.currency || "GBP" })}/{farmer.topProduct.unit}</Badge>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-1 mb-2">
                  {farmer.products.slice(0, 3).map((p, i) => (
                    <span key={i} className="text-[9px] px-1.5 py-0.5 bg-muted rounded text-muted-foreground">{p.length > 14 ? p.slice(0, 14) + "…" : p}</span>
                  ))}
                  {farmer.products.length > 3 && <span className="text-[9px] px-1.5 py-0.5 bg-muted rounded text-muted-foreground">{t("map.more_products", { count: farmer.products.length - 3 })}</span>}
                </div>
                <div className="flex gap-1.5 text-xs text-muted-foreground mb-2">
                  <Package className="h-3.5 w-3.5" />
                  <span>{farmer.totalStock} units</span>
                  <span>·</span>
                  <Wifi className={`h-3.5 w-3.5 ${farmer.isOnline ? "text-green-500" : ""}`} />
                  <span className={farmer.isOnline ? "text-green-600 font-medium" : ""}>{farmer.isOnline ? t("map.online_status") : t("map.offline_status")}</span>
                </div>
                <div className="flex gap-1.5">
                  <button onClick={() => onFarmerClick?.(farmer.id)}
                    className="flex-1 bg-primary text-primary-foreground text-xs font-bold py-1.5 rounded-lg hover:bg-primary/90 transition-colors">
                    {t("map.view_all_products")}
                  </button>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${farmer.latitude},${farmer.longitude}${userPos ? `&origin=${userPos[0]},${userPos[1]}` : ""}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                    title="Get directions"
                  >
                    <Navigation className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Demand/Need markers */}
        {showNeeds && mappableLocalNeeds.map(need => (
          <Marker key={need.id} position={[need.latitude, need.longitude]} icon={makeNeedIcon(need.urgency)}>
            <Popup minWidth={230} maxWidth={270}>
              <div className="p-0.5">
                <div className="flex items-center gap-2 mb-2">
                  <div className={`h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0 ${need.urgency === "high" ? "bg-red-100 text-red-600" : need.urgency === "medium" ? "bg-amber-100 text-amber-600" : "bg-green-100 text-green-600"}`}>
                    <ShoppingBag className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm truncate">{need.productName}</div>
                    <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <MapPin className="h-3 w-3" />{need.location}
                    </div>
                  </div>
                  <Badge className={`text-[9px] uppercase font-bold border-none ${need.urgency === "high" ? "bg-red-100 text-red-700" : need.urgency === "medium" ? "bg-amber-100 text-amber-700" : "bg-green-100 text-green-700"}`}>
                    {need.urgency}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-1 mb-2 text-[10px]">
                  <div className="bg-muted/40 rounded-md p-1.5"><span className="text-muted-foreground">Qty:</span> <span className="font-semibold">{need.quantity} {need.unit}</span></div>
                  <div className="bg-muted/40 rounded-md p-1.5"><span className="text-muted-foreground">Price:</span> <span className="font-semibold text-primary">{need.priceRange}</span></div>
                  <div className="bg-muted/40 rounded-md p-1.5 col-span-2"><span className="text-muted-foreground">Buyer:</span> <span className="font-semibold">{need.buyerName}</span></div>
                </div>
                {need.description && <p className="text-[10px] text-muted-foreground mb-2 leading-relaxed">{need.description}</p>}
                <div className="flex items-center gap-1 text-[9px] text-muted-foreground mb-2">
                  <Clock className="h-3 w-3" />{need.timePosted}
                  {need.deadline && <><span className="mx-1">·</span><AlertTriangle className="h-3 w-3 text-amber-500" />Due {need.deadline}</>}
                </div>
                <a
                  href="/map"
                  className="w-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold py-1.5 rounded-lg transition-colors flex items-center justify-center gap-1"
                >
                  <Phone className="h-3 w-3" /> {t("map.respond_to_need")}
                </a>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Land & Lots markers */}
        {showLand && landListings.map(land => (
          <Marker key={`${land.category}-${land.id}`} position={[land.latitude, land.longitude]} icon={makeLandIcon()}>
            <Popup minWidth={230} maxWidth={270}>
              <div className="p-0.5">
                <div className="flex items-center justify-between mb-1.5">
                  <Badge className="text-[9px] bg-emerald-600 text-white font-bold uppercase">{land.category}</Badge>
                  <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                    {format(land.amount, { sourceCurrency: "GBP" })}
                    {land.amountKind === "monthly" ? "/mo" : land.amountKind === "minimum" ? " min." : ""}
                  </span>
                </div>
                <div className="font-bold text-sm leading-snug mb-1">{land.title}</div>
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground mb-1">
                  <MapPin className="h-3 w-3 text-emerald-600" />
                  <span>{land.location}</span>
                  <span>·</span>
                  <span className="font-bold text-foreground">{land.areaLabel}</span>
                </div>
                <div className="text-[10px] text-muted-foreground line-clamp-2 mb-2">
                  {land.description}
                </div>
                {land.facts.length > 0 && (
                  <div className="space-y-0.5 border-t pt-1.5 text-[10px] text-muted-foreground">
                    {land.facts.map((fact) => <div key={fact}>{fact}</div>)}
                  </div>
                )}
              </div>
            </Popup>
          </Marker>
        ))}

        {/* User location: GPS accuracy halo + pulsing dot */}
        {userPos && userAccuracy && userAccuracy < 5000 && (
          <Circle
            center={userPos}
            radius={userAccuracy}
            pathOptions={{
              color: "#3b82f6",
              fillColor: "#3b82f6",
              fillOpacity: 0.12,
              weight: 1,
              opacity: 0.5,
            }}
          />
        )}
        {userPos && (
          <Marker position={userPos} icon={makeUserLocationIcon(liveLocation?.heading)}>
            <Popup>
              <div className="text-xs font-bold flex items-center gap-1.5 mb-1">
                <Locate className="h-3.5 w-3.5 text-blue-500" />
                {t("map.your_current_location")}
              </div>
              {liveLocation?.label && (
                <div className="text-[11px] font-medium text-foreground mb-0.5">{liveLocation.label}</div>
              )}
              {userAccuracy && (
                <div className="text-[10px] text-muted-foreground">
                  {t("map.accuracy", { value: Math.round(userAccuracy) })}
                </div>
              )}
            </Popup>
          </Marker>
        )}
      </MapContainer>

      {showLand && landListingsError && (
        <div role="status" className="absolute left-1/2 top-14 z-[1100] -translate-x-1/2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-800 shadow-lg dark:border-red-700 dark:bg-red-950 dark:text-red-200">
          {t("map.land_listings_load_failed", "Land listings could not be loaded. Try again shortly.")}
        </div>
      )}
      {showLand && !landListingsLoading && !landListingsError && landListings.length === 0 && (
        <div role="status" className="absolute left-1/2 top-14 z-[1100] -translate-x-1/2 rounded-lg border border-border bg-background/95 px-3 py-2 text-[11px] font-medium text-muted-foreground shadow-lg">
          {t("map.no_land_listings", "No land listings with public map locations are available.")}
        </div>
      )}

      {/* ── BOTTOM STATUS BAR ── */}
      {showControls && (
        <div className="absolute bottom-2.5 left-2.5 z-[1000] flex items-center gap-1.5">
          <div className="bg-background/95 backdrop-blur-md border border-border/60 rounded-xl px-2.5 py-1.5 shadow-md text-[10px] flex items-center gap-2">
            <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" /><span className="font-bold text-green-700 dark:text-green-400">{onlineFarmers}</span><span className="text-muted-foreground">{t("map.online_status")}</span></div>
            <span className="text-border/80">·</span>
            <div className="flex items-center gap-1"><ShoppingBag className="h-3 w-3 text-amber-500" /><span className="font-bold text-amber-600 dark:text-amber-400">{localNeeds.length}</span><span className="text-muted-foreground">{t("map.needs_label")}</span></div>
          </div>
        </div>
      )}

      {showControls && unmappedFarmerCount > 0 && (
        <div className="absolute bottom-2.5 left-2.5 z-[1000] translate-y-10 sm:translate-y-0 sm:left-auto sm:right-2.5 sm:bottom-12 max-w-[230px] rounded-lg border border-border/60 bg-background/95 px-2 py-1.5 text-[10px] text-muted-foreground shadow-md" data-testid="map-location-fallback">
          {unmappedFarmerCount} seller {unmappedFarmerCount === 1 ? "location is" : "locations are"} not mapped because public coordinates are unavailable. Location not specified.
        </div>
      )}

      {/* Active layer badge — hidden on mobile */}
      {showControls && (
        <div className="absolute bottom-2.5 right-2.5 z-[1000] hidden sm:block">
          <div className="bg-background/95 backdrop-blur-md border border-border/60 rounded-xl px-2 py-1.5 shadow-md flex items-center gap-1.5">
            {(() => { const Icon = TILE_LAYERS[activeLayer].icon; return <Icon className="h-3 w-3 text-primary" />; })()}
            <span className="text-[9px] font-bold text-primary uppercase tracking-wide">{layerLabel(activeLayer)}</span>
          </div>
        </div>
      )}

      {/* ── POST A NEED PANEL ── */}
      {postPanel && (
        <div className="absolute inset-0 z-[2000] flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="bg-background border border-border rounded-2xl shadow-2xl p-5 w-[320px] max-h-[85%] overflow-y-auto mx-3">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-black text-foreground">{t("map.post_a_need")}</h3>
                <p className="text-[10px] text-muted-foreground">{t("map.post_need_desc")}</p>
              </div>
              <button onClick={() => setPostPanel(false)} className="h-7 w-7 rounded-lg bg-muted flex items-center justify-center hover:bg-muted/80">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.product_needed")}</label>
                <input
                  value={form.productName}
                  onChange={e => setForm(f => ({ ...f, productName: e.target.value }))}
                  placeholder={t("map.product_needed_placeholder")}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary"
                  data-testid="input-product-name"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.quantity")}</label>
                  <input
                    type="number"
                    value={form.quantity}
                    onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))}
                    placeholder="100"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary"
                    data-testid="input-quantity"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.unit")}</label>
                  <select value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary">
                    {["kg", "liter", "units", "bunch", "box", "tonne"].map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.address_line")}</label>
                <input
                  value={form.addressLine}
                  onChange={e => setForm(f => ({ ...f, addressLine: e.target.value }))}
                  placeholder={t("map.address_placeholder")}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary"
                  data-testid="input-address-line"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.city_town")}</label>
                  <input
                    value={form.city}
                    onChange={e => {
                      const city = e.target.value;
                      const loc = [form.addressLine, city, form.postcode].filter(Boolean).join(", ");
                      setForm(f => ({ ...f, city, location: loc || city }));
                    }}
                    placeholder={t("map.city_placeholder")}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary"
                    data-testid="input-city"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.postcode")}</label>
                  <input
                    value={form.postcode}
                    onChange={e => {
                      const postcode = e.target.value;
                      const loc = [form.addressLine, form.city, postcode].filter(Boolean).join(", ");
                      setForm(f => ({ ...f, postcode, location: loc || form.city }));
                    }}
                    placeholder="CM1 1AA"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary"
                    data-testid="input-postcode"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.price_range")}</label>
                <input
                  value={form.priceRange}
                  onChange={e => setForm(f => ({ ...f, priceRange: e.target.value }))}
                  placeholder={t("map.price_range_placeholder")}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary"
                  data-testid="input-price-range"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.your_name_business")}</label>
                <input
                  value={form.buyerName}
                  onChange={e => setForm(f => ({ ...f, buyerName: e.target.value }))}
                  placeholder={t("map.your_name_placeholder")}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary"
                  data-testid="input-buyer-name"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.urgency")}</label>
                  <select value={form.urgency} onChange={e => setForm(f => ({ ...f, urgency: e.target.value as any }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary" data-testid="select-urgency">
                    <option value="high">{t("map.urgency_high")}</option>
                    <option value="medium">{t("map.urgency_medium")}</option>
                    <option value="low">{t("map.urgency_low")}</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.buyer_type")}</label>
                  <select value={form.buyerType} onChange={e => setForm(f => ({ ...f, buyerType: e.target.value as any }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary" data-testid="select-buyer-type">
                    <option value="individual">Individual</option>
                    <option value="restaurant">Restaurant</option>
                    <option value="retailer">Retailer</option>
                    <option value="school">School</option>
                    <option value="hospital">Hospital</option>
                    <option value="processor">Processor</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1 block">{t("map.description")}</label>
                <textarea
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  placeholder={t("map.any_requirements")}
                  rows={2}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:border-primary resize-none"
                  data-testid="input-description"
                />
              </div>

              <Button
                onClick={() => postNeed.mutate(form)}
                disabled={!form.productName || !form.quantity || !form.city || postNeed.isPending}
                className="w-full h-9 text-xs font-bold bg-primary hover:bg-primary/90 rounded-xl"
                data-testid="btn-submit-need"
              >
                {postNeed.isPending ? t("map.posting") : t("map.post_to_live_map")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── POST SUCCESS TOAST ── */}
      {postSuccess && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[2000] bg-green-600 text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-xs font-bold animate-in slide-in-from-top-2">
          <CheckCircle2 className="h-4 w-4" />
          {t("map.posted_successfully", { location: postSuccess.location })}
          <button onClick={() => setPostSuccess(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
    </div>
  );
}
