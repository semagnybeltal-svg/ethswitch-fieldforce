const ALLOWED_MAP_HOSTS = [
  'google.com',
  'maps.google.com',
  'maps.app.goo.gl',
  'goo.gl',
  'openstreetmap.org',
];

export function hasValidCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    return false;
  }
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  if (Math.abs(nLat) > 90 || Math.abs(nLng) > 180) return false;
  if (nLat === 0 && nLng === 0) return false;
  return true;
}

/**
 * Only returns a verified external map URL (Google Maps or OpenStreetMap).
 * Rejects relative paths or app URLs so clicking a map link can never 404.
 */
export function getSafeGoogleMapsUrl(
  rawMapsUrl: string | null | undefined,
  lat: number | null | undefined,
  lng: number | null | undefined
): string | null {
  if (rawMapsUrl && rawMapsUrl.trim()) {
    try {
      const parsed = new URL(rawMapsUrl.trim());
      const host = parsed.hostname.toLowerCase();
      const isHttp = parsed.protocol === 'https:' || parsed.protocol === 'http:';
      const isTrustedMapHost = ALLOWED_MAP_HOSTS.some(
        (allowed) => host === allowed || host.endsWith(`.${allowed}`)
      );
      if (isHttp && isTrustedMapHost) {
        return parsed.toString();
      }
    } catch {
      // Fall through to coordinate-based Google Maps URL
    }
  }

  if (hasValidCoordinates(lat, lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${Number(lat)},${Number(lng)}`;
  }

  return null;
}

/**
 * Generates an OpenStreetMap embedded iframe URL centered on the exact GPS pin.
 */
export function getOsmEmbedUrl(lat: number, lng: number): string {
  const delta = 0.005;
  const minLng = (lng - delta).toFixed(6);
  const minLat = (lat - delta).toFixed(6);
  const maxLng = (lng + delta).toFixed(6);
  const maxLat = (lat + delta).toFixed(6);
  return `https://www.openstreetmap.org/export/embed.html?bbox=${minLng}%2C${minLat}%2C${maxLng}%2C${maxLat}&layer=mapnik&marker=${lat}%2C${lng}`;
}