import type {Destination, HolidayCategory} from '../types/travel';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export const DEFAULT_INDONESIA_CENTER: LatLngPoint = {
  lat: -2.5489,
  lng: 118.0149,
};

export const DEFAULT_JAVA_BALI_CENTER: LatLngPoint = {
  lat: -7.55,
  lng: 111.5,
};

/**
 * Checks whether coordinates are valid, finite, and non-sentinel (0, 0).
 * Legacy or imported destinations without coordinates should not receive fake values.
 */
export function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

export function hasValidDestinationCoords(dest: Pick<Destination, 'lat' | 'lng'>): boolean {
  return isValidCoordinate(dest.lat, dest.lng);
}

/**
 * External coordinate-based navigation URLs (zero Google Maps API dependency).
 */
export function getOpenStreetMapViewUrl(lat: number, lng: number, zoom = 15): string {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=${zoom}/${lat.toFixed(6)}/${lng.toFixed(6)}`;
}

export function getOpenStreetMapDirectionsUrl(
  toLat: number,
  toLng: number,
  fromLat?: number,
  fromLng?: number
): string {
  if (
    typeof fromLat === 'number' &&
    typeof fromLng === 'number' &&
    isValidCoordinate(fromLat, fromLng)
  ) {
    return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${fromLat.toFixed(6)}%2C${fromLng.toFixed(6)}%3B${toLat.toFixed(6)}%2C${toLng.toFixed(6)}`;
  }
  return `https://www.openstreetmap.org/directions?to=${toLat.toFixed(6)}%2C${toLng.toFixed(6)}`;
}

export function getDeviceNavigationGeoUri(lat: number, lng: number, label?: string): string {
  const safeLabel = encodeURIComponent((label || 'Destinasi Wisata').slice(0, 80));
  return `geo:${lat.toFixed(6)},${lng.toFixed(6)}?q=${lat.toFixed(6)},${lng.toFixed(6)}(${safeLabel})`;
}

export function getCategoryMarkerTheme(category: HolidayCategory): {
  bg: string;
  border: string;
  label: string;
} {
  switch (category) {
    case 'pantai':
      return {bg: '#0284c7', border: '#075985', label: 'Pantai'};
    case 'pegunungan':
      return {bg: '#0f766e', border: '#115e59', label: 'Alam'};
    case 'budaya':
      return {bg: '#b45309', border: '#78350f', label: 'Budaya'};
    case 'kuliner':
      return {bg: '#e11d48', border: '#9f1239', label: 'Kuliner'};
    case 'keluarga':
      return {bg: '#7c3aed', border: '#5b21b6', label: 'Keluarga'};
    case 'petualangan':
      return {bg: '#059669', border: '#065f46', label: 'Petualang'};
    default:
      return {bg: '#0f172a', border: '#334155', label: 'Wisata'};
  }
}

export function haversineMeters(a: LatLngPoint, b: LatLngPoint): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.sqrt(h));
}
