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
  nearestArea: string | null;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestChattogramArea(
  lat: number,
  lng: number,
  maxDistanceKm = 20
): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let bestArea: string | null = null;
  let bestDist = Infinity;

  for (const item of CHATTOGRAM_AREA_COORDS) {
    const d = haversineKm(lat, lng, item.lat, item.lng);
    if (d < bestDist) {
      bestDist = d;
      bestArea = item.area;
    }
  }

  return bestDist <= maxDistanceKm ? bestArea : null;
}

export function requestBrowserLocation(): Promise<DetectedLocation | null> {
  if (typeof window === 'undefined' || !('geolocation' in navigator)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        resolve({
          lat,
          lng,
          nearestArea: findNearestChattogramArea(lat, lng),
        });
      },
      () => {
        resolve(null);
      },
      {
        enableHighAccuracy: false,
        timeout: 10_000,
        maximumAge: 300_000,
      }
    );
  });
}
