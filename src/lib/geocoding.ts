export interface GeocodingSuggestion {
  id: string;
  displayName: string;
  title: string;
  address: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
}

/**
 * Optional, admin-only geocoding lookup via backend proxy (/api/geocode -> OSM Nominatim).
 * Never required for destination curation; fails gracefully if unavailable.
 */
export async function searchAdminGeocode(
  query: string,
  adminToken: string,
  signal?: AbortSignal
): Promise<{results: GeocodingSuggestion[]; error?: string}> {
  const trimmed = query.trim();
  if (trimmed.length < 3 || !adminToken) {
    return {results: []};
  }

  try {
    const url = `/api/geocode?q=${encodeURIComponent(trimmed)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
      signal,
    });

    const data = (await res.json()) as {
      results?: GeocodingSuggestion[];
      error?: string;
    };

    if (!res.ok) {
      return {
        results: [],
        error: data.error || 'Pencarian alamat opsional sementara tidak tersedia.',
      };
    }

    return {
      results: Array.isArray(data.results) ? data.results : [],
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      results: [],
      error: 'Gagal menghubungi layanan geocoding opsional. Anda tetap dapat mengklik peta secara langsung.',
    };
  }
}
