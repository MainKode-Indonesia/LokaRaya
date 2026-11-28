import React, {useEffect, useMemo, useRef, useState} from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {MarkerClusterGroup} from 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import markerIcon2xUrl from 'leaflet/dist/images/marker-icon-2x.png';
import markerIconUrl from 'leaflet/dist/images/marker-icon.png';
import markerShadowUrl from 'leaflet/dist/images/marker-shadow.png';
import {
  MapContainer,
  Polyline,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import {
  AlertTriangle,
  Crosshair,
  MapPin,
  Maximize2,
  Navigation,
  RefreshCw,
} from 'lucide-react';
import {
  DEFAULT_INDONESIA_CENTER,
  getCategoryMarkerTheme,
  getOpenStreetMapViewUrl,
  hasValidDestinationCoords,
  isValidCoordinate,
} from '../../lib/maps';
import {getTileProviderConfig, type TileTheme} from '../../lib/tileProviders';
import {
  formatIdr,
  getCategoryLabel,
  type Destination,
} from '../../types/travel';

// Ensure Leaflet default marker icons resolve cleanly in Vite production builds
delete (L.Icon.Default.prototype as unknown as {_getIconUrl?: unknown})._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2xUrl,
  iconUrl: markerIconUrl,
  shadowUrl: markerShadowUrl,
});

export interface MapReviewAggregate {
  avg: number;
  count: number;
}

export interface LokaRayaMapProps {
  destinations?: Destination[];
  reviewStats?: Record<string, MapReviewAggregate>;
  selectedDestinationId?: string | null;
  onSelectDestination?: (destination: Destination) => void;
  enableClustering?: boolean;
  /** Ordered itinerary stops (renders numbered 1..N markers) */
  routeStops?: Destination[];
  /** Road/trail coordinates [lat, lng] returned by routing provider */
  routeCoordinates?: [number, number][];
  /** Optional subtle dashed sequence line when routing is unavailable */
  showStopConnector?: boolean;
  /** Interactive coordinate selection mode for Admin form */
  pickMode?: boolean;
  pickedCoords?: {lat: number; lng: number} | null;
  onPickCoordinate?: (lat: number, lng: number) => void;
  /** Visual & layout controls */
  heightClass?: string;
  theme?: TileTheme;
  emptyTitle?: string;
  emptyDescription?: string;
  showUserLocationButton?: boolean;
  fitBoundsOnFilterChange?: boolean;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createCategoryPinIcon(
  destination: Destination,
  isSelected: boolean
): L.DivIcon {
  const theme = getCategoryMarkerTheme(destination.category);
  const size = isSelected ? 36 : 30;
  const ring = isSelected
    ? 'box-shadow: 0 0 0 4px rgba(15, 118, 110, 0.28), 0 6px 14px rgba(15, 23, 42, 0.35);'
    : 'box-shadow: 0 4px 10px rgba(15, 23, 42, 0.28);';

  const html = `
    <div style="
      width: ${size}px;
      height: ${size}px;
      border-radius: 9999px 9999px 9999px 0;
      transform: rotate(-45deg);
      background: ${isSelected ? '#0f766e' : theme.bg};
      border: 2.5px solid #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      ${ring}
    ">
      <span style="
        width: ${isSelected ? 10 : 8}px;
        height: ${isSelected ? 10 : 8}px;
        border-radius: 9999px;
        background: #ffffff;
        transform: rotate(45deg);
      "></span>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'lokaraya-category-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 4],
    tooltipAnchor: [0, -size / 2],
  });
}

function createNumberedStopIcon(index: number): L.DivIcon {
  const html = `
    <div style="
      width: 30px;
      height: 30px;
      border-radius: 9999px;
      background: #0f766e;
      color: #ffffff;
      border: 2.5px solid #ffffff;
      font-family: var(--font-mono), monospace;
      font-size: 12px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(15, 118, 110, 0.42);
    ">${index + 1}</div>
  `;
  return L.divIcon({
    html,
    className: 'lokaraya-stop-marker',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
    tooltipAnchor: [0, -16],
  });
}

function createPickedPinIcon(): L.DivIcon {
  const html = `
    <div style="
      width: 34px;
      height: 34px;
      border-radius: 9999px 9999px 9999px 0;
      transform: rotate(-45deg);
      background: #0f766e;
      border: 3px solid #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 0 0 4px rgba(15, 118, 110, 0.25), 0 6px 14px rgba(15, 23, 42, 0.35);
    ">
      <span style="
        width: 10px;
        height: 10px;
        border-radius: 9999px;
        background: #ffffff;
        transform: rotate(45deg);
      "></span>
    </div>
  `;
  return L.divIcon({
    html,
    className: 'lokaraya-picked-marker',
    iconSize: [34, 34],
    iconAnchor: [17, 34],
    tooltipAnchor: [0, -24],
  });
}

function buildPopupContentNode(
  dest: Destination,
  stats: MapReviewAggregate | undefined,
  onSelect?: (destination: Destination) => void,
  stopIndex?: number
): HTMLElement {
  const container = document.createElement('div');
  container.className = 'space-y-1.5 text-slate-900';

  const prefix = stopIndex !== undefined ? `Perhentian #${stopIndex + 1} · ` : '';
  const ratingText =
    stats && stats.count > 0
      ? `★ ${stats.avg.toFixed(1)} (${stats.count})`
      : 'Belum ada ulasan';

  container.innerHTML = `
    <div style="font-size:11px;font-weight:600;color:#115e59;">
      ${escapeHtml(prefix + getCategoryLabel(dest.category))} · ${escapeHtml(dest.city)}
    </div>
    <div style="font-size:13px;font-weight:700;line-height:1.3;color:#0f172a;">
      ${escapeHtml(dest.title)}
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:#475569;">
      <span style="font-family:var(--font-mono),monospace;font-weight:600;color:#0f172a;">
        ${escapeHtml(formatIdr(dest.estimatedCostIdr))}/hari
      </span>
      <span>${escapeHtml(ratingText)}</span>
    </div>
  `;

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.gap = '6px';
  actions.style.marginTop = '6px';

  if (onSelect) {
    const detailBtn = document.createElement('button');
    detailBtn.type = 'button';
    detailBtn.textContent = 'Lihat Detail';
    detailBtn.style.cssText =
      'flex:1;padding:6px 10px;font-size:11px;font-weight:600;color:#ffffff;background:#0f766e;border:none;border-radius:6px;cursor:pointer;';
    detailBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onSelect(dest);
    });
    actions.appendChild(detailBtn);
  }

  const osmLink = document.createElement('a');
  osmLink.href = getOpenStreetMapViewUrl(dest.lat, dest.lng);
  osmLink.target = '_blank';
  osmLink.rel = 'noopener noreferrer';
  osmLink.textContent = 'OSM';
  osmLink.title = 'Buka di OpenStreetMap';
  osmLink.style.cssText =
    'padding:6px 8px;font-size:11px;font-weight:600;color:#334155;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:6px;text-decoration:none;display:inline-flex;align-items:center;';
  actions.appendChild(osmLink);

  container.appendChild(actions);
  return container;
}

const ClusteredDestinationsLayer: React.FC<{
  destinations: Destination[];
  reviewStats: Record<string, MapReviewAggregate>;
  selectedDestinationId?: string | null;
  onSelectDestination?: (destination: Destination) => void;
  enableClustering: boolean;
}> = ({
  destinations,
  reviewStats,
  selectedDestinationId,
  onSelectDestination,
  enableClustering,
}) => {
  const map = useMap();
  const onSelectRef = useRef(onSelectDestination);
  onSelectRef.current = onSelectDestination;

  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const clusterGroupRef = useRef<MarkerClusterGroup | L.LayerGroup | null>(null);

  useEffect(() => {
    const useCluster = enableClustering && destinations.length > 1;

    const group: MarkerClusterGroup | L.LayerGroup = useCluster
      ? new (MarkerClusterGroup as unknown as new (
          options?: Record<string, unknown>
        ) => MarkerClusterGroup)({
          chunkedLoading: true,
          showCoverageOnHover: false,
          spiderfyOnMaxZoom: true,
          maxClusterRadius: 48,
          iconCreateFunction: (cluster: {getChildCount: () => number}) => {
            const count = cluster.getChildCount();
            const size = count >= 25 ? 42 : count >= 10 ? 36 : 32;
            const bg =
              count >= 25 ? '#0f172a' : count >= 10 ? '#115e59' : '#0f766e';
            return L.divIcon({
              html: `<div class="lokaraya-cluster-badge" style="width:${size}px;height:${size}px;background:${bg};font-size:${count >= 10 ? 12 : 11}px;">${count}</div>`,
              className: 'lokaraya-cluster-icon',
              iconSize: [size, size],
            });
          },
        })
      : L.layerGroup();

    const nextMarkers = new Map<string, L.Marker>();

    destinations.forEach((dest) => {
      const isSelected = selectedDestinationId === dest.id;
      const marker = L.marker([dest.lat, dest.lng], {
        icon: createCategoryPinIcon(dest, isSelected),
        zIndexOffset: isSelected ? 500 : 0,
      });

      marker.bindTooltip(dest.title, {
        direction: 'top',
        className: 'lokaraya-leaflet-tooltip',
        opacity: 0.96,
      });

      marker.bindPopup(
        () =>
          buildPopupContentNode(
            dest,
            reviewStats[dest.id],
            onSelectRef.current
          ),
        {
          className: 'lokaraya-leaflet-popup',
          maxWidth: 260,
        }
      );

      nextMarkers.set(dest.id, marker);
      group.addLayer(marker);
    });

    map.addLayer(group as unknown as L.Layer);
    clusterGroupRef.current = group;
    markersByIdRef.current = nextMarkers;

    return () => {
      map.removeLayer(group as unknown as L.Layer);
      if ('clearLayers' in group && typeof group.clearLayers === 'function') {
        group.clearLayers();
      }
      markersByIdRef.current.clear();
      clusterGroupRef.current = null;
    };
  }, [map, destinations, reviewStats, selectedDestinationId, enableClustering]);

  const lastFocusedIdRef = useRef<string | null>(null);

  // Focus & open popup only when selectedDestinationId itself changes
  useEffect(() => {
    if (!selectedDestinationId) {
      lastFocusedIdRef.current = null;
      return;
    }
    if (lastFocusedIdRef.current === selectedDestinationId) return;

    const marker = markersByIdRef.current.get(selectedDestinationId);
    if (!marker) return;

    lastFocusedIdRef.current = selectedDestinationId;
    const group = clusterGroupRef.current;
    if (group && 'zoomToShowLayer' in group && typeof group.zoomToShowLayer === 'function') {
      (
        group as unknown as {
          zoomToShowLayer: (layer: L.Marker, cb: () => void) => void;
        }
      ).zoomToShowLayer(marker, () => {
        marker.openPopup();
      });
    } else {
      map.setView(marker.getLatLng(), Math.max(map.getZoom(), 12), {
        animate: true,
      });
      marker.openPopup();
    }
  }, [map, selectedDestinationId]);

  return null;
};

const RouteStopsLayer: React.FC<{
  stops: Destination[];
  reviewStats: Record<string, MapReviewAggregate>;
  onSelectDestination?: (destination: Destination) => void;
}> = ({stops, reviewStats, onSelectDestination}) => {
  const map = useMap();
  const onSelectRef = useRef(onSelectDestination);
  onSelectRef.current = onSelectDestination;

  useEffect(() => {
    const group = L.layerGroup();

    stops.forEach((stop, idx) => {
      const marker = L.marker([stop.lat, stop.lng], {
        icon: createNumberedStopIcon(idx),
        zIndexOffset: 300 + idx,
      });

      marker.bindTooltip(`${idx + 1}. ${stop.title}`, {
        direction: 'top',
        className: 'lokaraya-leaflet-tooltip',
      });

      marker.bindPopup(
        () =>
          buildPopupContentNode(
            stop,
            reviewStats[stop.id],
            onSelectRef.current,
            idx
          ),
        {
          className: 'lokaraya-leaflet-popup',
          maxWidth: 260,
        }
      );

      group.addLayer(marker);
    });

    map.addLayer(group);
    return () => {
      map.removeLayer(group);
      group.clearLayers();
    };
  }, [map, stops, reviewStats]);

  return null;
};

const PickCoordinateLayer: React.FC<{
  pickedCoords: {lat: number; lng: number} | null;
  onPickCoordinate?: (lat: number, lng: number) => void;
}> = ({pickedCoords, onPickCoordinate}) => {
  const map = useMap();
  const onPickRef = useRef(onPickCoordinate);
  onPickRef.current = onPickCoordinate;
  const markerRef = useRef<L.Marker | null>(null);

  useMapEvents({
    click(e) {
      if (onPickRef.current) {
        onPickRef.current(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6))
        );
      }
    },
  });

  const lastAutoCenterRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pickedCoords || !isValidCoordinate(pickedCoords.lat, pickedCoords.lng)) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      lastAutoCenterRef.current = null;
      return;
    }

    const pos: L.LatLngExpression = [pickedCoords.lat, pickedCoords.lng];
    const coordKey = `${pickedCoords.lat.toFixed(6)},${pickedCoords.lng.toFixed(6)}`;
    if (!markerRef.current) {
      const marker = L.marker(pos, {
        icon: createPickedPinIcon(),
        draggable: true,
        zIndexOffset: 600,
      });
      marker.bindTooltip('Seret penanda atau klik peta untuk mengubah koordinat', {
        direction: 'top',
        className: 'lokaraya-leaflet-tooltip',
      });
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        onPickRef.current?.(
          Number(ll.lat.toFixed(6)),
          Number(ll.lng.toFixed(6))
        );
      });
      marker.addTo(map);
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(pos);
    }

    if (lastAutoCenterRef.current !== coordKey) {
      lastAutoCenterRef.current = coordKey;
      if (map.getZoom() < 10) {
        map.setView(pos, 12, {animate: true});
      } else {
        map.panTo(pos, {animate: true});
      }
    }
  }, [map, pickedCoords?.lat, pickedCoords?.lng]);

  useEffect(() => {
    return () => {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
    };
  }, [map]);

  return null;
};

const PickModeMapToolbar: React.FC<{
  onPickCoordinate?: (lat: number, lng: number) => void;
}> = ({onPickCoordinate}) => {
  const map = useMap();

  const handleResetIndonesiaView = () => {
    map.setView([DEFAULT_INDONESIA_CENTER.lat, DEFAULT_INDONESIA_CENTER.lng], 5, {
      animate: true,
    });
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        onPickCoordinate?.(lat, lng);
        map.setView([lat, lng], 13, {animate: true});
      },
      () => {
        // Silent fallback if denied; user can still click anywhere on map
      },
      {enableHighAccuracy: false, timeout: 8000, maximumAge: 60000}
    );
  };

  return (
    <div className="leaflet-top leaflet-right pointer-events-auto p-3 flex items-center gap-1.5">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleUseCurrentLocation();
        }}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-white/95 hover:bg-white text-slate-700 border border-slate-200 rounded-lg shadow-sm cursor-pointer"
      >
        <Crosshair className="w-3 h-3 text-teal-700" aria-hidden="true" />
        <span>Lokasi Saya</span>
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleResetIndonesiaView();
        }}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-white/95 hover:bg-white text-slate-700 border border-slate-200 rounded-lg shadow-sm cursor-pointer"
      >
        <span>Zoom Indonesia</span>
      </button>
    </div>
  );
};

function applyPointsBounds(map: L.Map, points: [number, number][]): void {
  if (points.length === 0) return;

  if (points.length === 1) {
    map.setView(points[0], 12, {animate: true});
    return;
  }

  const bounds = L.latLngBounds(points);
  if (bounds.isValid()) {
    if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
      map.setView(bounds.getCenter(), 12, {animate: true});
    } else {
      map.fitBounds(bounds, {padding: [48, 48], maxZoom: 14, animate: true});
    }
  }
}

const BoundsController: React.FC<{
  points: [number, number][];
  pointsSignature: string;
  selectedDestinationId?: string | null;
  pickMode: boolean;
  fitBoundsOnFilterChange: boolean;
}> = ({points, pointsSignature, selectedDestinationId, pickMode, fitBoundsOnFilterChange}) => {
  const map = useMap();
  const prevSignatureRef = useRef<string | null>(null);

  useEffect(() => {
    if (pickMode || !fitBoundsOnFilterChange) return;
    if (!pointsSignature || points.length === 0) {
      prevSignatureRef.current = pointsSignature;
      return;
    }

    if (prevSignatureRef.current === pointsSignature) return;

    const isInitialMount = prevSignatureRef.current === null;
    prevSignatureRef.current = pointsSignature;

    // On initial mount with a pre-selected destination, let the marker selection focus win;
    // whenever visible filter results update afterward, fitBounds to all visible markers.
    if (isInitialMount && selectedDestinationId) return;

    applyPointsBounds(map, points);
  }, [map, points, pointsSignature, selectedDestinationId, pickMode, fitBoundsOnFilterChange]);

  return null;
};

const FitAllBoundsButton: React.FC<{
  points: [number, number][];
}> = ({points}) => {
  const map = useMap();
  if (points.length === 0) return null;

  return (
    <div className="leaflet-top leaflet-right pointer-events-auto p-3 mr-[104px] sm:mr-[112px]">
      <button
        type="button"
        title="Sesuaikan peta untuk menampilkan semua marker"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          applyPointsBounds(map, points);
        }}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-white/95 hover:bg-white text-slate-700 border border-slate-200 rounded-lg shadow-sm cursor-pointer"
      >
        <Maximize2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
        <span className="hidden sm:inline">Semua Titik</span>
      </button>
    </div>
  );
};

const UserLocationLayer: React.FC<{
  userLocation: {lat: number; lng: number} | null;
}> = ({userLocation}) => {
  const map = useMap();

  useEffect(() => {
    if (!userLocation) return;
    const circle = L.circleMarker([userLocation.lat, userLocation.lng], {
      radius: 8,
      fillColor: '#0284c7',
      color: '#ffffff',
      weight: 2.5,
      fillOpacity: 1,
    });
    circle.bindTooltip('Lokasi Anda Saat Ini', {
      direction: 'top',
      className: 'lokaraya-leaflet-tooltip',
    });
    circle.addTo(map);
    map.setView([userLocation.lat, userLocation.lng], Math.max(map.getZoom(), 11), {
      animate: true,
    });
    return () => {
      map.removeLayer(circle);
    };
  }, [map, userLocation]);

  return null;
};

export const LokaRayaMap: React.FC<LokaRayaMapProps> = ({
  destinations = [],
  reviewStats = {},
  selectedDestinationId,
  onSelectDestination,
  enableClustering = true,
  routeStops = [],
  routeCoordinates = [],
  showStopConnector = false,
  pickMode = false,
  pickedCoords = null,
  onPickCoordinate,
  heightClass = 'h-[480px]',
  theme = 'light',
  emptyTitle = 'Belum Ada Titik Lokasi di Peta',
  emptyDescription = 'Tambahkan atau sesuaikan filter destinasi dengan koordinat valid untuk melihat penanda pada peta.',
  showUserLocationButton = true,
  fitBoundsOnFilterChange = true,
}) => {
  const tileConfig = useMemo(() => getTileProviderConfig(theme), [theme]);

  const validDestinations = useMemo(
    () => destinations.filter(hasValidDestinationCoords),
    [destinations]
  );
  const validRouteStops = useMemo(
    () => routeStops.filter(hasValidDestinationCoords),
    [routeStops]
  );

  const missingCoordsCount = useMemo(() => {
    const destMissing = destinations.length - validDestinations.length;
    const stopMissing = routeStops.length - validRouteStops.length;
    return destMissing + stopMissing;
  }, [
    destinations.length,
    validDestinations.length,
    routeStops.length,
    validRouteStops.length,
  ]);

  const boundsPoints = useMemo<[number, number][]>(() => {
    if (routeCoordinates.length > 1) return routeCoordinates;
    if (validRouteStops.length > 0) {
      return validRouteStops.map((s) => [s.lat, s.lng]);
    }
    return validDestinations.map((d) => [d.lat, d.lng]);
  }, [routeCoordinates, validRouteStops, validDestinations]);

  const pointsSignature = useMemo(() => {
    if (routeCoordinates.length > 1) {
      const first = routeCoordinates[0];
      const last = routeCoordinates[routeCoordinates.length - 1];
      return `route:${routeCoordinates.length}:${first[0].toFixed(5)},${first[1].toFixed(5)}->${last[0].toFixed(5)},${last[1].toFixed(5)}`;
    }
    if (validRouteStops.length > 0) {
      return `stops:${validRouteStops.map((s) => `${s.id}:${s.lat.toFixed(5)},${s.lng.toFixed(5)}`).join('|')}`;
    }
    return `dests:${validDestinations.map((d) => `${d.id}:${d.lat.toFixed(5)},${d.lng.toFixed(5)}`).join('|')}`;
  }, [routeCoordinates, validRouteStops, validDestinations]);

  const initialCenter = useMemo<[number, number]>(() => {
    if (pickedCoords && isValidCoordinate(pickedCoords.lat, pickedCoords.lng)) {
      return [pickedCoords.lat, pickedCoords.lng];
    }
    if (validRouteStops.length > 0) {
      return [validRouteStops[0].lat, validRouteStops[0].lng];
    }
    if (validDestinations.length > 0) {
      return [validDestinations[0].lat, validDestinations[0].lng];
    }
    return [DEFAULT_INDONESIA_CENTER.lat, DEFAULT_INDONESIA_CENTER.lng];
  }, [pickedCoords, validRouteStops, validDestinations]);

  const [mapReady, setMapReady] = useState(false);
  const [tilesLoaded, setTilesLoaded] = useState(false);
  const [tileErrorCount, setTileErrorCount] = useState(0);
  const [tileRetryKey, setTileRetryKey] = useState(0);
  const [userLocation, setUserLocation] = useState<{lat: number; lng: number} | null>(
    null
  );
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const hasTileFailure = tileErrorCount >= 4 && !tilesLoaded;
  const isEmpty =
    !pickMode && validDestinations.length === 0 && validRouteStops.length === 0;

  const handleRequestUserLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError('Browser Anda tidak mendukung fitur geolokasi.');
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        setLocating(false);
        setLocationError('Izin lokasi ditolak atau koordinat GPS tidak tersedia.');
      },
      {enableHighAccuracy: false, timeout: 8000, maximumAge: 60000}
    );
  };

  return (
    <div
      className={`${heightClass} w-full relative rounded-xl overflow-hidden border ${
        theme === 'dark'
          ? 'border-slate-700 bg-slate-900'
          : 'border-slate-200 bg-slate-100'
      }`}
    >
      {/* Map Loading State */}
      {!mapReady && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-slate-100/90 text-xs font-medium text-slate-600">
          <div className="w-5 h-5 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
          <span>Memuat peta interaktif OpenStreetMap...</span>
        </div>
      )}

      {/* Tile Provider Failure Fallback */}
      {hasTileFailure && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center p-6 text-center bg-slate-50/95 backdrop-blur-xs space-y-3">
          <AlertTriangle className="w-7 h-7 text-amber-600" aria-hidden="true" />
          <div className="space-y-1 max-w-sm">
            <p className="text-sm font-semibold text-slate-900">
              Peta dasar sementara tidak dapat dimuat
            </p>
            <p className="text-xs text-slate-600">
              Server tile {tileConfig.name} sedang lambat atau tidak terjangkau. Data destinasi Anda tetap aman.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setTileErrorCount(0);
              setTilesLoaded(false);
              setTileRetryKey((k) => k + 1);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Muat Ulang Peta
          </button>
        </div>
      )}

      {/* Empty State Overlay */}
      {mapReady && isEmpty && !hasTileFailure && (
        <div className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center p-4">
          <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-5 py-4 text-center max-w-xs shadow-sm space-y-1.5">
            <MapPin className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-xs font-semibold text-slate-900">{emptyTitle}</p>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {emptyDescription}
            </p>
          </div>
        </div>
      )}

      <MapContainer
        center={initialCenter}
        zoom={pickedCoords && isValidCoordinate(pickedCoords.lat, pickedCoords.lng) ? 12 : 5}
        minZoom={tileConfig.minZoom}
        maxZoom={tileConfig.maxZoom}
        scrollWheelZoom={true}
        whenReady={() => setMapReady(true)}
        className="w-full h-full"
      >
        <TileLayer
          key={`${tileConfig.id}-${tileRetryKey}`}
          url={tileConfig.url}
          attribution={tileConfig.attribution}
          minZoom={tileConfig.minZoom}
          maxZoom={tileConfig.maxZoom}
          maxNativeZoom={tileConfig.maxNativeZoom}
          subdomains={tileConfig.subdomains ?? 'abc'}
          detectRetina={tileConfig.detectRetina}
          updateWhenIdle={tileConfig.updateWhenIdle}
          updateWhenZooming={tileConfig.updateWhenZooming}
          keepBuffer={tileConfig.keepBuffer}
          eventHandlers={{
            load: () => {
              setTilesLoaded(true);
              setTileErrorCount(0);
            },
            tileerror: () => {
              setTileErrorCount((c) => c + 1);
            },
          }}
        />

        <BoundsController
          points={boundsPoints}
          pointsSignature={pointsSignature}
          selectedDestinationId={selectedDestinationId}
          pickMode={pickMode}
          fitBoundsOnFilterChange={fitBoundsOnFilterChange}
        />

        {showUserLocationButton && !pickMode && !hasTileFailure && boundsPoints.length > 1 && (
          <FitAllBoundsButton points={boundsPoints} />
        )}

        {validDestinations.length > 0 && (
          <ClusteredDestinationsLayer
            destinations={validDestinations}
            reviewStats={reviewStats}
            selectedDestinationId={selectedDestinationId}
            onSelectDestination={onSelectDestination}
            enableClustering={enableClustering}
          />
        )}

        {validRouteStops.length > 0 && (
          <RouteStopsLayer
            stops={validRouteStops}
            reviewStats={reviewStats}
            onSelectDestination={onSelectDestination}
          />
        )}

        {routeCoordinates.length > 1 && (
          <>
            <Polyline
              positions={routeCoordinates}
              pathOptions={{
                color: '#ffffff',
                weight: 8,
                opacity: 0.9,
              }}
            />
            <Polyline
              positions={routeCoordinates}
              pathOptions={{
                color: '#0f766e',
                weight: 4.5,
                opacity: 0.95,
              }}
            />
          </>
        )}

        {showStopConnector &&
          routeCoordinates.length === 0 &&
          validRouteStops.length > 1 && (
            <Polyline
              positions={validRouteStops.map((s): [number, number] => [s.lat, s.lng])}
              pathOptions={{
                color: '#0f766e',
                weight: 3,
                opacity: 0.65,
                dashArray: '6 8',
              }}
            />
          )}

        {pickMode && (
          <>
            <PickCoordinateLayer
              pickedCoords={pickedCoords}
              onPickCoordinate={onPickCoordinate}
            />
            <PickModeMapToolbar onPickCoordinate={onPickCoordinate} />
          </>
        )}

        <UserLocationLayer userLocation={userLocation} />
      </MapContainer>

      {/* Optional User Location Button */}
      {showUserLocationButton && !pickMode && !hasTileFailure && (
        <div className="absolute top-3 right-3 z-[400] flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={handleRequestUserLocation}
            disabled={locating}
            title="Pusatkan ke lokasi saya"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-white/95 hover:bg-white text-slate-700 border border-slate-200 rounded-lg shadow-sm cursor-pointer disabled:opacity-60"
          >
            <Crosshair
              className={`w-3.5 h-3.5 text-teal-700 ${locating ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">
              {locating ? 'Mencari...' : 'Lokasi Saya'}
            </span>
          </button>
          {locationError && (
            <span className="bg-white/95 border border-amber-200 text-amber-900 text-[10px] px-2.5 py-1 rounded-md shadow-xs max-w-[200px]">
              {locationError}
            </span>
          )}
        </div>
      )}

      {/* Missing Coordinates Info Badge */}
      {missingCoordsCount > 0 && !pickMode && (
        <div className="absolute bottom-7 left-3 z-[400] bg-amber-50/95 border border-amber-200 text-amber-900 rounded-lg px-2.5 py-1 text-[11px] font-medium shadow-xs pointer-events-none">
          {missingCoordsCount} destinasi belum memiliki koordinat peta
        </div>
      )}

      {/* Pick Mode Instruction */}
      {pickMode && (
        <div className="absolute bottom-7 left-3 z-[400] bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 flex items-center gap-1.5 shadow-sm pointer-events-none">
          <Navigation className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
          <span>Klik peta atau seret pin untuk menetapkan koordinat destinasi</span>
        </div>
      )}
    </div>
  );
};
