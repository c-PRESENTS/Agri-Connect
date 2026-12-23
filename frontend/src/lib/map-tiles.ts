export const OPENSTREETMAP_TILE_URL =
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export const OPENSTREETMAP_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export const MAP_TILE_REFERRER_POLICY = "strict-origin-when-cross-origin" as const;

export function getOpenStreetMapTileUrl(zoom: number, x: number, y: number) {
  return `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;
}
