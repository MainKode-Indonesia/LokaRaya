import type {Destination, ItineraryTravelMode} from '../types/travel';
import {hasValidDestinationCoords} from './maps';

export type RoutingProviderId = 'openrouteservice';

export interface RouteLegSummary {
  fromTitle: string;
  toTitle: string;
  distanceMeters: number;
  durationMillis: number;
}

export interface RouteResult {
  provider: RoutingProviderId;
  distanceMeters: number;
  durationMillis: number;
  /** LatLng tuples [lat, lng] ready for Leaflet Polyline */
  coordinates: [number, number][];
  legs: RouteLegSummary[];
}

export type RouteErrorCode =
  | 'NOT_CONFIGURED'
  | 'UNSUPPORTED_MODE'
  | 'QUOTA_EXCEEDED'
  | 'NO_ROUTE_FOUND'
  | 'INVALID_STOPS'
  | 'PROVIDER_ERROR';

export interface RouteComputationOutcome {
  ok: boolean;
  route: RouteResult | null;
  errorCode?: RouteErrorCode;
  message?: string;
}

export function mapTravelModeToOrsProfile(
  mode: ItineraryTravelMode
): 'driving-car' | 'cycling-regular' | 'foot-walking' | null {
  switch (mode) {
    case 'DRIVING':
    case 'TWO_WHEELER':
      return 'driving-car';
    case 'CYCLING':
      return 'cycling-regular';
    case 'WALKING':
      return 'foot-walking';
    case 'TRANSIT':
      return null;
    default:
      return 'driving-car';
  }
}

export function formatDurationId(ms: number): string {
  if (!ms || ms <= 0) return '—';
  const totalMinutes = Math.round(ms / 60000);
  if (totalMinutes < 60) return `${totalMinutes} mnt`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} jam ${mins} mnt` : `${hours} jam`;
}

export function formatDistanceKm(meters: number): string {
  if (!meters || meters <= 0) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

// Client-side memoized cache keyed by rounded coordinates + mode to prevent redundant calls
const clientRouteCache = new Map<string, RouteComputationOutcome>();

function buildRouteCacheKey(stops: Destination[], mode: ItineraryTravelMode): string {
  const coordsPart = stops
    .map((s) => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`)
    .join('|');
  return `${mode}::${coordsPart}`;
}

export function clearRouteCache(): void {
  clientRouteCache.clear();
}

export async function calculateItineraryRoute(
  stops: Destination[],
  travelMode: ItineraryTravelMode,
  options?: {signal?: AbortSignal; forceRefresh?: boolean}
): Promise<RouteComputationOutcome> {
  const validStops = stops.filter(hasValidDestinationCoords);
  if (validStops.length < 2) {
    return {
      ok: false,
      route: null,
      errorCode: 'INVALID_STOPS',
      message:
        stops.length >= 2
          ? 'Sebagian destinasi belum memiliki koordinat peta yang valid.'
          : 'Pilih minimal 2 destinasi dengan koordinat valid untuk menghitung rute.',
    };
  }

  const profile = mapTravelModeToOrsProfile(travelMode);
  if (!profile) {
    return {
      ok: false,
      route: null,
      errorCode: 'UNSUPPORTED_MODE',
      message:
        'Mode transportasi umum belum didukung oleh OpenRouteService. Pilih Mobil, Motor, atau Jalan Kaki untuk perhitungan rute jalan.',
    };
  }

  const cacheKey = buildRouteCacheKey(validStops, travelMode);
  if (!options?.forceRefresh && clientRouteCache.has(cacheKey)) {
    return clientRouteCache.get(cacheKey)!;
  }

  try {
    const res = await fetch('/api/routing', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      signal: options?.signal,
      body: JSON.stringify({
        profile,
        stops: validStops.map((s) => ({
          title: s.title,
          lat: s.lat,
          lng: s.lng,
        })),
      }),
    });

    const data = (await res.json()) as {
      route?: RouteResult;
      errorCode?: RouteErrorCode;
      error?: string;
    };

    if (!res.ok || !data.route) {
      const outcome: RouteComputationOutcome = {
        ok: false,
        route: null,
        errorCode: data.errorCode || 'PROVIDER_ERROR',
        message:
          data.error ||
          'Perhitungan rute sementara tidak tersedia. Marker dan urutan itinerary tetap dapat digunakan.',
      };
      // Cache non-configured or deterministic no-route outcomes briefly; avoid caching transient 5xx
      if (outcome.errorCode === 'NOT_CONFIGURED' || outcome.errorCode === 'NO_ROUTE_FOUND') {
        clientRouteCache.set(cacheKey, outcome);
      }
      return outcome;
    }

    const successOutcome: RouteComputationOutcome = {
      ok: true,
      route: data.route,
    };
    clientRouteCache.set(cacheKey, successOutcome);
    return successOutcome;
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      route: null,
      errorCode: 'PROVIDER_ERROR',
      message:
        'Perhitungan rute sementara tidak tersedia karena gangguan jaringan. Marker dan urutan itinerary tetap aktif.',
    };
  }
}
