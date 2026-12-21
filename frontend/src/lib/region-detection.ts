import type { Region } from "@shared/schema";

const TZ_TO_COUNTRY: Record<string, string> = {
  "Europe/London": "GB", "Europe/Dublin": "IE", "Europe/Paris": "FR",
  "Europe/Berlin": "DE", "Europe/Madrid": "ES", "Europe/Rome": "IT",
  "Europe/Amsterdam": "NL", "Europe/Brussels": "BE", "Europe/Lisbon": "PT",
  "Europe/Vienna": "AT", "Europe/Zurich": "CH", "Europe/Stockholm": "SE",
  "Europe/Oslo": "NO", "Europe/Copenhagen": "DK", "Europe/Helsinki": "FI",
  "Europe/Warsaw": "PL", "Europe/Athens": "GR", "Europe/Moscow": "RU",
  "Europe/Kyiv": "UA", "Europe/Kiev": "UA", "Europe/Prague": "CZ",
  "Europe/Bucharest": "RO", "Europe/Budapest": "HU",
  "America/New_York": "US", "America/Chicago": "US", "America/Denver": "US",
  "America/Los_Angeles": "US", "America/Phoenix": "US",
  "America/Toronto": "CA", "America/Vancouver": "CA",
  "America/Mexico_City": "MX", "America/Sao_Paulo": "BR",
  "America/Argentina/Buenos_Aires": "AR",
  "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Dubai": "AE",
  "Asia/Tokyo": "JP", "Asia/Shanghai": "CN", "Asia/Singapore": "SG",
  "Asia/Hong_Kong": "HK", "Asia/Seoul": "KR", "Asia/Bangkok": "TH",
  "Asia/Jakarta": "ID", "Asia/Manila": "PH", "Asia/Karachi": "PK",
  "Asia/Dhaka": "BD", "Asia/Riyadh": "SA",
  "Africa/Lagos": "NG", "Africa/Nairobi": "KE", "Africa/Johannesburg": "ZA",
  "Africa/Cairo": "EG", "Africa/Casablanca": "MA",
  "Australia/Sydney": "AU", "Australia/Melbourne": "AU", "Pacific/Auckland": "NZ",
};

export function detectRegionFromBrowser(regionList: Region[]): Region | undefined {
  try {
    const locale = typeof navigator === "undefined" ? "" : navigator.language;
    const countryFromLocale = locale.split("-")[1]?.toUpperCase();
    if (countryFromLocale) {
      const byLocale = regionList.find((region) => region.code === countryFromLocale);
      if (byLocale) return byLocale;
    }

    if (typeof Intl === "undefined") return undefined;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const byTimezone = regionList.find((region) => region.timezone === timezone);
    if (byTimezone) return byTimezone;
    const countryFromTimezone = TZ_TO_COUNTRY[timezone];
    return countryFromTimezone
      ? regionList.find((region) => region.code === countryFromTimezone)
      : undefined;
  } catch {
    return undefined;
  }
}

const COUNTRY_MAP_CENTERS: Record<string, [number, number]> = {
  GB: [54, -2], IE: [53.4, -8], FR: [46.5, 2.5], DE: [51.2, 10.4],
  ES: [40, -4], IT: [42.8, 12.8], NL: [52.2, 5.3], BE: [50.8, 4.5],
  PT: [39.5, -8], CH: [46.8, 8.2], SE: [62, 15], NO: [61, 8],
  DK: [56, 10], FI: [64, 26], PL: [52, 19], GR: [39, 22],
  IN: [22.5, 79], US: [39.8, -98.5], CA: [56, -106], MX: [23, -102],
  AE: [24.3, 54.4], SA: [24, 45], NG: [9, 8], KE: [0.2, 37.9],
  ZA: [-29, 24], EG: [26.8, 30.8], BR: [-10, -52], AR: [-34, -64],
  CL: [-30, -71], CO: [4, -73], PE: [-9, -75], AU: [-25, 134],
  NZ: [-41, 174], JP: [36, 138], CN: [35, 103], SG: [1.35, 103.8],
  KR: [36.5, 127.8], TH: [15, 101], ID: [-2, 118], PH: [12, 122],
  PK: [30, 70], BD: [24, 90], GH: [7.9, -1], TZ: [-6, 35],
  UG: [1.4, 32.3], ET: [9, 40], MA: [32, -5], RU: [60, 100],
};

const CONTINENT_MAP_CENTERS: Record<NonNullable<Region["continent"]>, [number, number]> = {
  africa: [0, 20],
  asia: [30, 90],
  europe: [54, 15],
  "north-america": [40, -100],
  "south-america": [-15, -60],
  oceania: [-20, 140],
};

export function getRegionMapCenter(region: Region): [number, number] {
  return COUNTRY_MAP_CENTERS[region.code] ??
    CONTINENT_MAP_CENTERS[region.continent ?? "europe"];
}
