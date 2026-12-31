export interface AreaCoordinate {
  area: string;
  lat: number;
  lng: number;
}

export const CHATTOGRAM_AREA_COORDS: AreaCoordinate[] = [
  { area: 'Panchlaish', lat: 22.3622, lng: 91.8256 },
  { area: 'Chawkbazar', lat: 22.3575, lng: 91.8384 },
  { area: 'GEC Circle', lat: 22.3591, lng: 91.8214 },
  { area: 'Nasirabad', lat: 22.3662, lng: 91.8165 },
  { area: 'Khulshi', lat: 22.3614, lng: 91.8058 },
  { area: 'Agrabad', lat: 22.3249, lng: 91.8123 },
  { area: 'Halishahar', lat: 22.3338, lng: 91.7825 },
  { area: 'Probortok Circle', lat: 22.3563, lng: 91.8292 },
  { area: 'Sugandha R/A', lat: 22.3688, lng: 91.8266 },
  { area: 'Jamal Khan', lat: 22.3461, lng: 91.8331 },
  { area: 'Katalganj', lat: 22.3607, lng: 91.8342 },
  { area: 'Lalkhan Bazar', lat: 22.3497, lng: 91.8195 },
  { area: 'Mehedibag', lat: 22.3547, lng: 91.8254 },
  { area: 'Muradpur', lat: 22.3694, lng: 91.8318 },
];

export interface DetectedLocation {
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  nearestArea: string | null;
  distanceKm: number | null;
  capturedAtMs: number;
  capturedAtIso: string;
}

export type LocationPermissionStatus = 'granted' | 'denied' | 'unavailable';

export interface LocationRequestResult {
  location: DetectedLocation | null;
  status: LocationPermissionStatus;
}

const LOCATION_STORAGE_KEY = 'cmc_user_location_v1';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestChattogramAreaWithDistance(
  lat: number,
  lng: number,
  maxDistanceKm = 25
): { area: string | null; distanceKm: number | null } {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { area: null, distanceKm: null };
  }
  let bestArea: string | null = null;
  let bestDist = Infinity;

  for (const item of CHATTOGRAM_AREA_COORDS) {
    const d = haversineKm(lat, lng, item.lat, item.lng);
    if (d < bestDist) {
      bestDist = d;
      bestArea = item.area;
    }
  }

  if (bestDist <= maxDistanceKm) {
    return {
      area: bestArea,
      distanceKm: Math.round(bestDist * 10) / 10,
    };
  }
  return { area: null, distanceKm: null };
}

export function findNearestChattogramArea(
  lat: number,
  lng: number,
  maxDistanceKm = 25
): string | null {
  return findNearestChattogramAreaWithDistance(lat, lng, maxDistanceKm).area;
}

export function loadSavedLocation(): DetectedLocation | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      localStorage.getItem(LOCATION_STORAGE_KEY) || sessionStorage.getItem('cmc_user_location');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DetectedLocation>;
    if (typeof parsed.lat !== 'number' || typeof parsed.lng !== 'number') return null;
    const nearest = findNearestChattogramAreaWithDistance(parsed.lat, parsed.lng);
    const ts = typeof parsed.capturedAtMs === 'number' ? parsed.capturedAtMs : Date.now();
    return {
      lat: parsed.lat,
      lng: parsed.lng,
      accuracyMeters: typeof parsed.accuracyMeters === 'number' ? parsed.accuracyMeters : null,
      nearestArea: parsed.nearestArea ?? nearest.area,
      distanceKm: typeof parsed.distanceKm === 'number' ? parsed.distanceKm : nearest.distanceKm,
      capturedAtMs: ts,
      capturedAtIso:
        typeof parsed.capturedAtIso === 'string'
          ? parsed.capturedAtIso
          : new Date(ts).toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveDetectedLocation(loc: DetectedLocation): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(loc));
    sessionStorage.setItem('cmc_user_location', JSON.stringify(loc));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildGoogleMapsUrl(lat?: number | null, lng?: number | null): string {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    (lat === 0 && lng === 0)
  ) {
    return '';
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function formatCoordinates(lat?: number | null, lng?: number | null): string {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    (lat === 0 && lng === 0)
  ) {
    return '';
  }
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function isValidCoords(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function parseGoogleMapsCoords(raw: string): { lat: number; lng: number } | null {
  const input = raw.trim();
  if (!input) return null;

  const patterns = [
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|query|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/,
  ];

  for (const re of patterns) {
    const match = input.match(re);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (isValidCoords(lat, lng)) {
      return {
        lat: Math.round(lat * 1_000_000) / 1_000_000,
        lng: Math.round(lng * 1_000_000) / 1_000_000,
      };
    }
  }
  return null;
}

export function buildOsmEmbedUrl(lat?: number | null, lng?: number | null): string {
  if (!isValidCoords(lat, lng)) return '';
  const safeLat = lat as number;
  const safeLng = lng as number;
  const dLat = 0.004;
  const dLng = 0.006;
  const bbox = [
    (safeLng - dLng).toFixed(6),
    (safeLat - dLat).toFixed(6),
    (safeLng + dLng).toFixed(6),
    (safeLat + dLat).toFixed(6),
  ].join('%2C');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${safeLat.toFixed(6)}%2C${safeLng.toFixed(6)}`;
}

export function buildTuitionMapsUrl(params: {
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
  area?: string | null;
}): string {
  if (isValidCoords(params.lat, params.lng)) {
    return buildGoogleMapsUrl(params.lat, params.lng);
  }
  const query = [params.address?.trim(), params.area?.trim(), 'Chattogram']
    .filter(Boolean)
    .join(', ');
  if (!query) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function requestBrowserLocationWithStatus(
  highAccuracy = false
): Promise<LocationRequestResult> {
  if (typeof window === 'undefined' || !('geolocation' in navigator)) {
    return Promise.resolve({ location: null, status: 'unavailable' });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 1_000_000) / 1_000_000;
        const lng = Math.round(pos.coords.longitude * 1_000_000) / 1_000_000;
        const accuracyMeters = Number.isFinite(pos.coords.accuracy)
          ? Math.min(50000, Math.max(0, Math.round(pos.coords.accuracy)))
          : null;
        const nearest = findNearestChattogramAreaWithDistance(lat, lng);
        const capturedAtMs = Date.now();
        const location: DetectedLocation = {
          lat,
          lng,
          accuracyMeters,
          nearestArea: nearest.area,
          distanceKm: nearest.distanceKm,
          capturedAtMs,
          capturedAtIso: new Date(capturedAtMs).toISOString(),
        };
        saveDetectedLocation(location);
        resolve({ location, status: 'granted' });
      },
      (err) => {
        resolve({
          location: null,
          status: err?.code === err?.PERMISSION_DENIED ? 'denied' : 'unavailable',
        });
      },
      {
        enableHighAccuracy: highAccuracy,
        timeout: highAccuracy ? 12_000 : 10_000,
        maximumAge: highAccuracy ? 0 : 120_000,
      }
    );
  });
}

export async function requestBrowserLocation(): Promise<DetectedLocation | null> {
  const result = await requestBrowserLocationWithStatus(false);
  return result.location;
}
