import React, {useCallback, useEffect, useState} from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import {MapPin, Navigation, Star} from 'lucide-react';
import {
  DEFAULT_INDONESIA_CENTER,
  getGoogleMapsApiKey,
  GMP_ATTRIBUTION_ID,
} from '../lib/maps';
import {
  formatIdr,
  getCategoryLabel,
  type Destination,
  type LivePlaceResult,
} from '../types/travel';

interface ReviewAggregate {
  avg: number;
  count: number;
}

interface ExploreMapProps {
  destinations: Destination[];
  livePlaces?: LivePlaceResult[];
  reviewStats?: Record<string, ReviewAggregate>;
  selectedDestinationId?: string | null;
  onSelectDestination?: (destination: Destination) => void;
  onSelectLivePlace?: (place: LivePlaceResult) => void;
  pickMode?: boolean;
  pickedCoords?: {lat: number; lng: number} | null;
  onPickCoordinate?: (lat: number, lng: number) => void;
  heightClass?: string;
}

function useAdvancedMarkerRef() {
  const [marker, setMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const refCallback = useCallback(
    (m: google.maps.marker.AdvancedMarkerElement | null) => {
      setMarker(m);
    },
    []
  );
  return [refCallback, marker] as const;
}

const DestinationMarker: React.FC<{
  destination: Destination;
  isSelected: boolean;
  stats?: ReviewAggregate;
  onOpenDetail?: (dest: Destination) => void;
}> = ({destination, isSelected, stats, onOpenDetail}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    if (isSelected) {
      setInfoOpen(true);
    }
  }, [isSelected]);

  const pinColors = isSelected
    ? {background: '#0f766e', borderColor: '#134e4a', glyphColor: '#ffffff'}
    : {background: '#0f172a', borderColor: '#334155', glyphColor: '#f8fafc'};

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{lat: destination.lat, lng: destination.lng}}
        title={destination.title}
        onClick={() => setInfoOpen(true)}
      >
        <Pin
          background={pinColors.background}
          borderColor={pinColors.borderColor}
          glyphColor={pinColors.glyphColor}
          scale={isSelected ? 1.25 : 1}
        />
      </AdvancedMarker>
      {infoOpen && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={260}
          onCloseClick={() => setInfoOpen(false)}
        >
          <div className="p-1 text-slate-900 space-y-1.5">
            <div className="text-[11px] font-medium text-teal-800">
              {getCategoryLabel(destination.category)} · {destination.city}
            </div>
            <h4 className="text-sm font-semibold leading-snug text-slate-900">
              {destination.title}
            </h4>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
              <span className="font-mono font-medium text-slate-900">
                {formatIdr(destination.estimatedCostIdr)}/hari
              </span>
              {stats && stats.count > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <Star className="w-3 h-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                  {stats.avg.toFixed(1)} ({stats.count})
                </span>
              ) : (
                <span>Belum ada ulasan</span>
              )}
            </div>
            {onOpenDetail && (
              <button
                type="button"
                onClick={() => onOpenDetail(destination)}
                className="mt-1 w-full px-2.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors cursor-pointer"
              >
                Lihat Detail
              </button>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

const LivePlaceMarker: React.FC<{
  place: LivePlaceResult;
  onSelect?: (place: LivePlaceResult) => void;
}> = ({place, onSelect}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{lat: place.lat, lng: place.lng}}
        title={place.displayName}
        onClick={() => setInfoOpen(true)}
      >
        <Pin
          background="#d97706"
          borderColor="#92400e"
          glyphColor="#ffffff"
          scale={0.95}
        />
      </AdvancedMarker>
      {infoOpen && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={250}
          onCloseClick={() => setInfoOpen(false)}
        >
          <div className="p-1 text-slate-900 space-y-1.5">
            <div className="text-[11px] font-medium text-amber-800">
              Google Places
            </div>
            <h4 className="text-sm font-semibold leading-snug text-slate-900">
              {place.displayName}
            </h4>
            <p className="text-xs text-slate-600 line-clamp-2">
              {place.formattedAddress}
            </p>
            {place.rating && (
              <div className="text-xs text-slate-700 tabular-nums">
                Rating Google: {place.rating.toFixed(1)} ({place.userRatingCount ?? 0})
              </div>
            )}
            {onSelect && (
              <button
                type="button"
                onClick={() => onSelect(place)}
                className="w-full px-2.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors cursor-pointer"
              >
                Lihat Tempat Ini
              </button>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

const CameraController: React.FC<{
  destinations: Destination[];
  selectedDestinationId?: string | null;
  pickedCoords?: {lat: number; lng: number} | null;
}> = ({destinations, selectedDestinationId, pickedCoords}) => {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    if (pickedCoords) {
      map.panTo(pickedCoords);
      if ((map.getZoom() ?? 5) < 12) {
        map.setZoom(13);
      }
      return;
    }

    if (selectedDestinationId) {
      const found = destinations.find((d) => d.id === selectedDestinationId);
      if (found) {
        map.panTo({lat: found.lat, lng: found.lng});
        map.setZoom(12);
        return;
      }
    }

    if (destinations.length > 0 && typeof google !== 'undefined' && google.maps?.LatLngBounds) {
      const bounds = new google.maps.LatLngBounds();
      destinations.forEach((dest) => {
        bounds.extend({lat: dest.lat, lng: dest.lng});
      });
      map.fitBounds(bounds, 56);
    }
  }, [map, destinations, selectedDestinationId, pickedCoords]);

  return null;
};

const ExploreMapInner: React.FC<ExploreMapProps> = ({
  destinations,
  livePlaces = [],
  reviewStats = {},
  selectedDestinationId,
  onSelectDestination,
  onSelectLivePlace,
  pickMode = false,
  pickedCoords = null,
  onPickCoordinate,
  heightClass = 'h-[480px]',
}) => {
  const isLoaded = useApiIsLoaded();
  const status = useApiLoadingStatus();

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div
        className={`${heightClass} w-full rounded-xl border border-slate-200 bg-slate-100 flex flex-col items-center justify-center p-6 text-center space-y-2`}
      >
        <MapPin className="w-7 h-7 text-slate-400" aria-hidden="true" />
        <p className="text-sm font-medium text-slate-700">
          Peta Google Maps tidak dapat dimuat saat ini
        </p>
        <p className="text-xs text-slate-500 max-w-sm">
          Pastikan API key Google Maps telah dikonfigurasi atau kuota harian belum tercapai.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`${heightClass} w-full relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100`}
    >
      {!isLoaded && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-100 text-xs font-medium text-slate-500">
          Memuat peta interaktif Google Maps...
        </div>
      )}
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={pickedCoords ?? DEFAULT_INDONESIA_CENTER}
        defaultZoom={pickedCoords ? 12 : 5}
        gestureHandling="greedy"
        mapTypeControl={false}
        streetViewControl={false}
        internalUsageAttributionIds={[GMP_ATTRIBUTION_ID]}
        style={{width: '100%', height: '100%'}}
        onClick={(ev) => {
          if (pickMode && onPickCoordinate && ev.detail.latLng) {
            onPickCoordinate(ev.detail.latLng.lat, ev.detail.latLng.lng);
          }
        }}
      >
        <CameraController
          destinations={destinations}
          selectedDestinationId={selectedDestinationId}
          pickedCoords={pickedCoords}
        />

        {destinations.map((dest) => (
          <DestinationMarker
            key={dest.id}
            destination={dest}
            isSelected={selectedDestinationId === dest.id}
            stats={reviewStats[dest.id]}
            onOpenDetail={onSelectDestination}
          />
        ))}

        {livePlaces.map((place) => (
          <LivePlaceMarker
            key={place.placeId}
            place={place}
            onSelect={onSelectLivePlace}
          />
        ))}

        {pickMode && pickedCoords && (
          <AdvancedMarker position={pickedCoords} title="Titik Lokasi Dipilih">
            <Pin background="#0f766e" borderColor="#115e59" glyphColor="#ffffff" />
          </AdvancedMarker>
        )}
      </GoogleMap>

      {pickMode && (
        <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 flex items-center gap-1.5 shadow-sm pointer-events-none">
          <Navigation className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
          Klik area peta untuk menetapkan koordinat destinasi
        </div>
      )}
    </div>
  );
};

export const ExploreMap: React.FC<ExploreMapProps> = (props) => {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    return (
      <div
        className={`${props.heightClass ?? 'h-[480px]'} w-full rounded-xl border border-slate-200 bg-slate-100 flex flex-col items-center justify-center p-6 text-center space-y-2`}
      >
        <MapPin className="w-7 h-7 text-slate-400" aria-hidden="true" />
        <p className="text-sm font-medium text-slate-700">
          Kunci API Google Maps belum aktif di environment ini
        </p>
        <p className="text-xs text-slate-500 max-w-sm">
          Aktifkan Google Maps Platform pada pengaturan applet atau muat ulang server agar peta interaktif tampil.
        </p>
      </div>
    );
  }
  return <ExploreMapInner {...props} />;
};
