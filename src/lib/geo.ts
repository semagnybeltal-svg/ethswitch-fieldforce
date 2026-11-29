import { APP_CONFIG } from '@/lib/config';

export type GeoOutcome =
  | { ok: true; latitude: number; longitude: number; accuracy: number }
  | { ok: false; code: string; message: string };

export function captureCurrentPosition(): Promise<GeoOutcome> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      resolve({ ok: false, code: 'UNSUPPORTED', message: 'Geolocation is not supported by this browser.' });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          ok: true,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            ok: false,
            code: 'PERMISSION_DENIED',
            message: 'Location permission denied. Click the lock icon in your browser bar, allow Location, and retry.',
          });
        } else {
          resolve({
            ok: false,
            code: 'UNAVAILABLE',
            message: 'Could not get GPS fix. Check location settings and try again.',
          });
        }
      },
      { enableHighAccuracy: true, timeout: APP_CONFIG.GEO_TIMEOUT_MS, maximumAge: 0 }
    );
  });
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  const km = meters / 1000;
  if (km >= 100) {
    return `${Math.round(km).toLocaleString()} km`;
  }
  return `${km.toFixed(1)} km`;
}

export function formatRadius(meters: number): string {
  if (meters < 1000) {
    return `${meters} m`;
  }
  const km = meters / 1000;
  return Number.isInteger(km) ? `${km.toLocaleString()} km` : `${km.toFixed(1)} km`;
}

/**
 * Returns today's date in Ethiopia time (Africa/Addis_Ababa) as YYYY-MM-DD.
 */
export function getEthiopiaDateISO(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' }).format(date);
}

/**
 * Extracts 24-hour clock hour & minute in Ethiopia time (Africa/Addis_Ababa).
 */
export function getEthiopiaClockParts(date: Date = new Date()): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Addis_Ababa',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return { hour, minute };
}

/**
 * Formats any timestamp in both standard 12-hour Gregorian time and Ethiopian time
 * (e.g., "09:00 AM · 3:00 Ethiopian").
 */
export function formatDualEthiopianClock(input: string | Date): {
  gregorian: string;
  ethiopian: string;
} {
  const d = typeof input === 'string' ? new Date(input) : input;
  const { hour, minute } = getEthiopiaClockParts(d);
  const pad = (n: number) => String(n).padStart(2, '0');

  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const gregorian = `${pad(h12)}:${pad(minute)} ${period}`;

  let ethHour = (hour + 6) % 12;
  if (ethHour === 0) ethHour = 12;
  const ethPeriod = hour >= 6 && hour < 18 ? 'Day' : 'Night';
  const ethiopian = `${ethHour}:${pad(minute)} Ethiopian (${ethPeriod})`;

  return { gregorian, ethiopian };
}