import { useEffect, useMemo } from "react";
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, Navigation } from "lucide-react";
import { MAP_TILE_REFERRER_POLICY } from "@/lib/map-tiles";
import { useLiveLocation } from "@/contexts/live-location-context";
import { useCurrency } from "@/contexts/currency-context";

export type MarketplaceMarker = {
  sellerId: string;
  sellerName: string;
  latitude: number;
  longitude: number;
  location: string;
  regionName?: string | null;
  organisationName?: string | null;
  locationType?: "business" | "farm" | "warehouse" | null;
  productCount: number;
  minimumPrice: number;
  currency?: string;
  rating: number;
  distance?: number;
  productIds: string[];
};

const sellerIcon = L.divIcon({
  className: "",
  html: '<div style="height:28px;width:28px;border-radius:999px;background:#16a34a;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,.3);display:grid;place-items:center;color:white;font-size:14px">●</div>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const liveUserIcon = L.divIcon({
  className: "",
  html: '<div style="height:20px;width:20px;border-radius:999px;background:#2563eb;border:3px solid white;box-shadow:0 0 0 5px rgba(37,99,235,.25)"></div>',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

function FitMarkers({ markers, fallback, userPos }: { markers: MarketplaceMarker[]; fallback: [number, number]; userPos: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (markers.length === 0) {
      map.setView(userPos ?? fallback, userPos ? 12 : 8);
      return;
    }
    const points: [number, number][] = markers.map((marker) => [marker.latitude, marker.longitude]);
    if (userPos) points.push(userPos);
    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
  }, [fallback, map, markers, userPos]);
  return null;
}

export function MarketplaceResultsMap({ markers, center, tileUrl, attribution, provider = "osm", googleMapsApiKey, onSellerSelect }: {
  markers: MarketplaceMarker[];
  center: [number, number];
  tileUrl: string;
  attribution: string;
  provider?: string;
  googleMapsApiKey?: string;
  onSellerSelect(sellerId: string): void;
}) {
  const { location: liveLocation, isTracking, refresh: refreshLiveLocation } = useLiveLocation();
  const { format } = useCurrency();
  const userPos: [number, number] | null = liveLocation ? [liveLocation.latitude, liveLocation.longitude] : null;
  const signature = useMemo(() => markers.map((marker) => `${marker.sellerId}:${marker.latitude}:${marker.longitude}`).join("|"), [markers]);
  if (provider === "google" && googleMapsApiKey) {
    return <GoogleMarketplaceMap markers={markers} center={center} apiKey={googleMapsApiKey} onSellerSelect={onSellerSelect} />;
  }
  return (
    <div className="relative h-full min-h-[300px] w-full">
      <button
        type="button"
        onClick={refreshLiveLocation}
        className={`absolute right-3 top-3 z-[1000] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold shadow-md backdrop-blur-md transition ${
          isTracking && liveLocation?.source === "device"
            ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700"
            : "border-border bg-background/95 text-foreground hover:bg-muted"
        }`}
        title="Track my exact current location"
      >
        <Crosshair className="h-3.5 w-3.5" />
        <span>{isTracking && liveLocation?.source === "device" ? "Live GPS" : "My Location"}</span>
      </button>
      <MapContainer center={center} zoom={8} className="h-full min-h-[300px] w-full" scrollWheelZoom>
        <TileLayer url={tileUrl} attribution={attribution} referrerPolicy={MAP_TILE_REFERRER_POLICY} />
        <FitMarkers key={signature} markers={markers} fallback={center} userPos={userPos} />
        {userPos && liveLocation?.accuracyMeters != null && liveLocation.accuracyMeters < 5000 && (
          <Circle center={userPos} radius={liveLocation.accuracyMeters} pathOptions={{ color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.14, weight: 1.5 }} />
        )}
        {userPos && (
          <Marker position={userPos} icon={liveUserIcon}>
            <Popup>
              <strong>Your location</strong><br />
              <span>{liveLocation?.label}</span>
            </Popup>
          </Marker>
        )}
        {markers.map((marker) => (
          <Marker key={marker.sellerId} position={[marker.latitude, marker.longitude]} icon={sellerIcon} eventHandlers={{ click: () => onSellerSelect(marker.sellerId) }}>
            <Popup>
              <div className="space-y-1 text-left text-xs">
                <button type="button" className="text-left" onClick={() => onSellerSelect(marker.sellerId)}>
                  <strong className="text-sm">{marker.sellerName}</strong><br />
                  {marker.organisationName && <span className="font-semibold text-emerald-700">{marker.organisationName}<br /></span>}
                  <span>{marker.locationType ? `${marker.locationType[0].toUpperCase()}${marker.locationType.slice(1)} · ` : ""}{marker.location}</span><br />
                  <span>{marker.productCount} matching {marker.productCount === 1 ? "product" : "products"} · from {format(marker.minimumPrice, { sourceCurrency: marker.currency || "GBP" })}</span>
                </button>
                <div className="pt-1">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${marker.latitude},${marker.longitude}${userPos ? `&origin=${userPos[0]},${userPos[1]}` : ""}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline"
                  >
                    <Navigation className="h-3 w-3" /> Directions
                  </a>
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}

let googleMapsLoader: Promise<void> | undefined;
function ensureGoogleMaps(apiKey: string): Promise<void> {
  const browser = window as typeof window & { google?: any };
  if (browser.google?.maps) return Promise.resolve();
  if (!googleMapsLoader) googleMapsLoader = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Google Maps failed to load"));
    document.head.appendChild(script);
  });
  return googleMapsLoader;
}

function GoogleMarketplaceMap({ markers, center, apiKey, onSellerSelect }: { markers: MarketplaceMarker[]; center: [number, number]; apiKey: string; onSellerSelect(sellerId: string): void }) {
  const id = useMemo(() => `marketplace-google-${Math.random().toString(36).slice(2)}`, []);
  useEffect(() => {
    let active = true;
    const createdMarkers: any[] = [];
    void ensureGoogleMaps(apiKey).then(() => {
      if (!active) return;
      const google = (window as typeof window & { google?: any }).google;
      const element = document.getElementById(id);
      if (!google?.maps || !element) return;
      const map = new google.maps.Map(element, { center: { lat: center[0], lng: center[1] }, zoom: 8, mapTypeControl: false, streetViewControl: false });
      const bounds = new google.maps.LatLngBounds();
      for (const marker of markers) {
        const position = { lat: marker.latitude, lng: marker.longitude };
        const instance = new google.maps.Marker({ map, position, title: marker.sellerName });
        instance.addListener("click", () => onSellerSelect(marker.sellerId));
        createdMarkers.push(instance);
        bounds.extend(position);
      }
      if (markers.length > 0) map.fitBounds(bounds, 36);
    }).catch(() => undefined);
    return () => { active = false; createdMarkers.forEach((marker) => marker.setMap(null)); };
  }, [apiKey, center, id, markers, onSellerSelect]);
  return <div id={id} className="h-full min-h-[300px] w-full" aria-label="Google marketplace map" />;
}
