const APP_ORIGIN = "https://agriconnect.invalid";

/**
 * Accept only same-origin path destinations for post-auth redirects.
 * URL parsing also normalizes backslashes, preventing paths such as "/\\host"
 * from being interpreted as an external origin by browsers.
 */
export function getSafeAppReturnPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) {
    return fallback;
  }

  try {
    const destination = new URL(value, APP_ORIGIN);
    if (destination.origin !== APP_ORIGIN) return fallback;
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return fallback;
  }
}
