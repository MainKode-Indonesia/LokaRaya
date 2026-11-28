import React, {useEffect, useState} from 'react';
import {useMapsLibrary} from '@vis.gl/react-google-maps';
import {Compass, ExternalLink, MapPin, PlusCircle, Search, Star} from 'lucide-react';
import {GMP_ATTRIBUTION_ID} from '../lib/maps';
import type {LivePlaceResult} from '../types/travel';

interface PlacesDiscoveryPanelProps {
  isAdmin: boolean;
  onPlacesLoaded: (places: LivePlaceResult[]) => void;
  onImportToCatalog?: (place: LivePlaceResult) => void;
  autoFetchOnMount?: boolean;
}

const PRESET_QUERIES = [
  'Destinasi wisata pantai dan alam Bali Lombok',
  'Wisata sejarah budaya Yogyakarta Jawa Tengah',
  'Wisata pegunungan dan kawah Jawa Timur Bandung',
  'Kuliner dan wisata keluarga populer Indonesia',
];

export const PlacesDiscoveryPanel: React.FC<PlacesDiscoveryPanelProps> = ({
  isAdmin,
  onPlacesLoaded,
  onImportToCatalog,
  autoFetchOnMount = false,
}) => {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState(PRESET_QUERIES[0]);
  const [results, setResults] = useState<LivePlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const runSearch = async (searchText: string) => {
    if (!placesLib || !searchText.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    setHasSearched(true);

    try {
      const request = {
        textQuery: searchText.trim(),
        fields: [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'rating',
          'userRatingCount',
          'photos',
          'googleMapsURI',
        ],
        language: 'id',
        region: 'id',
        maxResultCount: 6,
        internalUsageAttributionIds: [GMP_ATTRIBUTION_ID],
      };

      const {places} = await placesLib.Place.searchByText(request);
      const mapped: LivePlaceResult[] = (places ?? [])
        .filter((p) => p.location != null)
        .map((p) => {
          const firstPhoto = p.photos?.[0];
          const photoUrl = firstPhoto ? firstPhoto.getURI({maxWidth: 640}) : undefined;
          const photoAttribution = firstPhoto?.authorAttributions?.map((a) => ({
            displayName: a.displayName ?? 'Kontributor Google Maps',
            uri: a.uri ?? '',
          }));
          const attributions = p.attributions?.map((a) => ({
            provider: a.provider ?? 'Google Maps',
            providerURI: a.providerURI ?? '',
          }));

          return {
            placeId: p.id,
            displayName: p.displayName ?? 'Lokasi Wisata',
            formattedAddress: p.formattedAddress ?? '',
            lat: p.location!.lat(),
            lng: p.location!.lng(),
            rating: p.rating ?? undefined,
            userRatingCount: p.userRatingCount ?? undefined,
            photoUrl,
            photoAttribution,
            attributions,
            googleMapsURI: p.googleMapsURI ?? undefined,
          };
        });

      setResults(mapped);
      onPlacesLoaded(mapped);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setErrorMsg('Pencarian Google Places belum tersedia atau kuota API tercapai.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (autoFetchOnMount && placesLib && !hasSearched) {
      void runSearch(PRESET_QUERIES[0]);
    }
  }, [autoFetchOnMount, placesLib, hasSearched]);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Compass className="w-5 h-5 text-teal-700" aria-hidden="true" />
            Eksplorasi Lokasi Langsung via Google Places
          </h3>
          <p className="text-sm text-slate-600">
            Temukan destinasi wisata aktual beserta koordinat terverifikasi langsung dari Google Maps Platform.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query);
          }}
          className="flex items-center gap-2 w-full md:w-auto"
        >
          <div className="relative flex-1 md:w-72">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari tempat wisata (mis. Labuan Bajo)..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
          <button
            type="submit"
            disabled={!placesLib || loading}
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? 'Mencari...' : 'Cari Tempat'}
          </button>
        </form>
      </div>

      {/* Quick topic buttons */}
      <div className="flex flex-wrap items-center gap-2">
        {PRESET_QUERIES.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => {
              setQuery(preset);
              void runSearch(preset);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              query === preset
                ? 'bg-teal-50 border-teal-700 text-teal-800'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            {preset}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
          {errorMsg}
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-44 rounded-lg bg-slate-100 animate-pulse border border-slate-200"
            />
          ))}
        </div>
      )}

      {!loading && results.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {results.map((place) => (
            <div
              key={place.placeId}
              className="border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between bg-slate-50/40"
            >
              <div>
                {place.photoUrl ? (
                  <div className="relative aspect-[16/10] bg-slate-200 overflow-hidden">
                    <img
                      src={place.photoUrl}
                      alt={place.displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="aspect-[16/10] bg-slate-100 flex items-center justify-center text-slate-400">
                    <MapPin className="w-6 h-6" aria-hidden="true" />
                  </div>
                )}

                <div className="p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>Google Places</span>
                    {place.rating && (
                      <span className="inline-flex items-center gap-1 font-medium text-slate-800 tabular-nums">
                        <Star className="w-3 h-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                        {place.rating.toFixed(1)} ({place.userRatingCount ?? 0})
                      </span>
                    )}
                  </div>
                  <h4 className="text-sm font-semibold text-slate-900 line-clamp-1">
                    {place.displayName}
                  </h4>
                  <p className="text-xs text-slate-600 line-clamp-2">
                    {place.formattedAddress}
                  </p>

                  {/* Mandatory Google Maps Platform Attributions */}
                  {(place.photoAttribution?.length || place.attributions?.length) && (
                    <div className="pt-1 text-[11px] text-slate-500 truncate">
                      {place.photoAttribution?.[0] && (
                        <span>Foto: {place.photoAttribution[0].displayName}</span>
                      )}
                      {place.attributions?.[0] && (
                        <span> · Sumber: {place.attributions[0].provider}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-3.5 pb-3.5 pt-2 flex items-center gap-2 border-t border-slate-100">
                {isAdmin && onImportToCatalog && (
                  <button
                    type="button"
                    onClick={() => onImportToCatalog(place)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    Tambah ke Katalog
                  </button>
                )}
                {place.googleMapsURI && (
                  <a
                    href={place.googleMapsURI}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    Maps
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
