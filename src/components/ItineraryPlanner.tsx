import React, {useEffect, useMemo, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Calendar,
  Car,
  Clock,
  Footprints,
  MapPin,
  Navigation,
  Plus,
  Route as RouteIcon,
  TrainFront,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_INDONESIA_CENTER,
  getGoogleMapsApiKey,
  GMP_ATTRIBUTION_ID,
} from '../lib/maps';
import {
  formatIdr,
  getCategoryLabel,
  type Destination,
  type ItineraryDay,
  type ItineraryTravelMode,
} from '../types/travel';

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
  isGeodesicFallback: boolean;
  legs: {
    fromTitle: string;
    toTitle: string;
    distanceMeters: number;
    durationMillis: number;
  }[];
}

interface ItineraryPlannerProps {
  user: User | null;
  destinations: Destination[];
  savedIds: string[];
  itineraryDays: ItineraryDay[];
  onCreateDay: (initialDestId?: string) => Promise<string>;
  onUpdateDay: (
    dayId: string,
    patch: {title?: string; notes?: string; destinationIds?: string[]}
  ) => Promise<void>;
  onDeleteDay: (dayId: string) => Promise<void>;
  onOpenDestination: (dest: Destination) => void;
  onRequestSignIn: () => void;
}

const TRAVEL_MODES: {
  value: ItineraryTravelMode;
  label: string;
  icon: React.FC<{className?: string}>;
}[] = [
  {value: 'DRIVING', label: 'Mobil', icon: Car},
  {value: 'TWO_WHEELER', label: 'Motor', icon: Navigation},
  {value: 'WALKING', label: 'Jalan Kaki', icon: Footprints},
  {value: 'TRANSIT', label: 'Transportasi Umum', icon: TrainFront},
];

function haversineMeters(
  a: {lat: number; lng: number},
  b: {lat: number; lng: number}
): number {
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

function formatDurationId(ms: number): string {
  if (!ms || ms <= 0) return '—';
  const totalMinutes = Math.round(ms / 60000);
  if (totalMinutes < 60) return `${totalMinutes} mnt`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} jam ${mins} mnt` : `${hours} jam`;
}

function formatDistanceKm(meters: number): string {
  if (!meters || meters <= 0) return '0 km';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

interface RouteOverlayProps {
  stops: Destination[];
  travelMode: ItineraryTravelMode;
  onSummaryChange: (summary: RouteSummary | null) => void;
  onLoadingChange: (loading: boolean) => void;
  onErrorChange: (error: string | null) => void;
}

const RouteOverlay: React.FC<RouteOverlayProps> = ({
  stops,
  travelMode,
  onSummaryChange,
  onLoadingChange,
  onErrorChange,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    if (!map) return;

    // Clear existing polylines immediately
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    onErrorChange(null);

    if (stops.length === 0) {
      onSummaryChange(null);
      onLoadingChange(false);
      return;
    }

    if (stops.length === 1) {
      map.panTo({lat: stops[0].lat, lng: stops[0].lng});
      map.setZoom(12);
      onSummaryChange(null);
      onLoadingChange(false);
      return;
    }

    if (!routesLib) return;

    let cancelled = false;
    onLoadingChange(true);

    const fitAllStopsBounds = () => {
      const bounds = new google.maps.LatLngBounds();
      stops.forEach((s) => bounds.extend({lat: s.lat, lng: s.lng}));
      map.fitBounds(bounds, {top: 48, right: 48, bottom: 48, left: 48});
    };

    const drawGeodesicFallback = (reasonMessage: string) => {
      if (cancelled) return;
      const lineSymbol: google.maps.Symbol = {
        path: 'M 0,-1 0,1',
        strokeOpacity: 1,
        scale: 3,
      };
      const polyline = new google.maps.Polyline({
        path: stops.map((s) => ({lat: s.lat, lng: s.lng})),
        geodesic: true,
        strokeColor: '#0f766e',
        strokeOpacity: 0,
        icons: [
          {
            icon: lineSymbol,
            offset: '0',
            repeat: '16px',
          },
        ],
        map,
      });
      polylinesRef.current = [polyline];
      fitAllStopsBounds();

      const legs = stops.slice(0, -1).map((stop, idx) => {
        const next = stops[idx + 1];
        return {
          fromTitle: stop.title,
          toTitle: next.title,
          distanceMeters: haversineMeters(stop, next),
          durationMillis: 0,
        };
      });
      const totalDistance = legs.reduce((sum, l) => sum + l.distanceMeters, 0);

      onSummaryChange({
        distanceMeters: totalDistance,
        durationMillis: 0,
        isGeodesicFallback: true,
        legs,
      });
      onErrorChange(reasonMessage);
      onLoadingChange(false);
    };

    const compute = async () => {
      try {
        if (travelMode === 'TRANSIT') {
          // TRANSIT does not support intermediate waypoints in Routes API: compute leg by leg
          const allPolylines: google.maps.Polyline[] = [];
          const legs: RouteSummary['legs'] = [];
          let totalDist = 0;
          let totalDur = 0;
          const combinedBounds = new google.maps.LatLngBounds();

          for (let i = 0; i < stops.length - 1; i++) {
            const from = stops[i];
            const to = stops[i + 1];
            const res = await routesLib.Route.computeRoutes({
              origin: {lat: from.lat, lng: from.lng},
              destination: {lat: to.lat, lng: to.lng},
              travelMode: travelMode as google.maps.TravelModeString,
              fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
              internalUsageAttributionIds: [GMP_ATTRIBUTION_ID],
            });
            if (cancelled) return;
            const route = res.routes?.[0];
            if (!route) {
              throw new Error('NO_TRANSIT_ROUTE');
            }
            const segLines = route.createPolylines();
            segLines.forEach((pl) => {
              pl.setOptions({
                strokeColor: '#0f766e',
                strokeWeight: 5,
                strokeOpacity: 0.9,
              });
              pl.setMap(map);
              allPolylines.push(pl);
            });
            if (route.viewport) {
              combinedBounds.union(route.viewport);
            } else {
              combinedBounds.extend({lat: from.lat, lng: from.lng});
              combinedBounds.extend({lat: to.lat, lng: to.lng});
            }
            const dM = route.distanceMeters ?? 0;
            const dMs = route.durationMillis ?? 0;
            totalDist += dM;
            totalDur += dMs;
            legs.push({
              fromTitle: from.title,
              toTitle: to.title,
              distanceMeters: dM,
              durationMillis: dMs,
            });
          }

          if (cancelled) {
            allPolylines.forEach((p) => p.setMap(null));
            return;
          }
          polylinesRef.current = allPolylines;
          map.fitBounds(combinedBounds, {top: 48, right: 48, bottom: 48, left: 48});
          onSummaryChange({
            distanceMeters: totalDist,
            durationMillis: totalDur,
            isGeodesicFallback: false,
            legs,
          });
          onLoadingChange(false);
          return;
        }

        const origin = stops[0];
        const destination = stops[stops.length - 1];
        const intermediates = stops.slice(1, -1).map((stop) => ({
          location: {lat: stop.lat, lng: stop.lng},
          vehicleStopover: true,
        }));

        const response = await routesLib.Route.computeRoutes({
          origin: {lat: origin.lat, lng: origin.lng},
          destination: {lat: destination.lat, lng: destination.lng},
          intermediates: intermediates.length > 0 ? intermediates : undefined,
          travelMode: travelMode as google.maps.TravelModeString,
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
          internalUsageAttributionIds: [GMP_ATTRIBUTION_ID],
        });

        if (cancelled) return;

        const primaryRoute = response.routes?.[0];
        if (!primaryRoute) {
          drawGeodesicFallback(
            'Rute darat langsung tidak ditemukan (kemungkinan melintasi laut/antar-pulau). Menampilkan garis jarak lurus.'
          );
          return;
        }

        const createdLines = primaryRoute.createPolylines();
        createdLines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: '#0f766e',
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = createdLines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, {
            top: 48,
            right: 48,
            bottom: 48,
            left: 48,
          });
        } else {
          fitAllStopsBounds();
        }

        const rawLegs = primaryRoute.legs ?? [];
        const legs: RouteSummary['legs'] = stops.slice(0, -1).map((s, idx) => {
          const next = stops[idx + 1];
          const apiLeg = rawLegs[idx];
          return {
            fromTitle: s.title,
            toTitle: next.title,
            distanceMeters: apiLeg?.distanceMeters ?? 0,
            durationMillis: apiLeg?.durationMillis ?? 0,
          };
        });

        onSummaryChange({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
          isGeodesicFallback: false,
          legs,
        });
        onLoadingChange(false);
      } catch (err: unknown) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        drawGeodesicFallback(
          travelMode === 'TRANSIT'
            ? 'Rute transportasi umum tidak tersedia untuk seluruh segmen ini. Menampilkan estimasi garis lurus.'
            : 'Rute darat langsung tidak tersedia (misal rute antar-pulau). Menampilkan estimasi jarak garis lurus.'
        );
      }
    };

    void compute();

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, stops, travelMode]);

  return null;
};

interface ItineraryMapInnerProps {
  stops: Destination[];
  travelMode: ItineraryTravelMode;
  onSelectDestination: (dest: Destination) => void;
  onSummaryChange: (summary: RouteSummary | null) => void;
  onLoadingChange: (loading: boolean) => void;
  onErrorChange: (error: string | null) => void;
}

const ItineraryMapInner: React.FC<ItineraryMapInnerProps> = ({
  stops,
  travelMode,
  onSelectDestination,
  onSummaryChange,
  onLoadingChange,
  onErrorChange,
}) => {
  const [activeStopId, setActiveStopId] = useState<string | null>(null);

  const activeStop = useMemo(
    () => stops.find((s) => s.id === activeStopId) ?? null,
    [stops, activeStopId]
  );

  const center =
    stops.length > 0
      ? {lat: stops[0].lat, lng: stops[0].lng}
      : DEFAULT_INDONESIA_CENTER;

  return (
    <div className="h-[460px] lg:h-[540px] w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <GoogleMap
        mapId="lokaraya-itinerary-map"
        defaultCenter={center}
        defaultZoom={stops.length > 0 ? 10 : 5}
        gestureHandling="greedy"
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={true}
        internalUsageAttributionIds={[GMP_ATTRIBUTION_ID]}
        className="w-full h-full"
      >
        <RouteOverlay
          stops={stops}
          travelMode={travelMode}
          onSummaryChange={onSummaryChange}
          onLoadingChange={onLoadingChange}
          onErrorChange={onErrorChange}
        />

        {stops.map((stop, idx) => (
          <AdvancedMarker
            key={`${stop.id}-${idx}`}
            position={{lat: stop.lat, lng: stop.lng}}
            title={`${idx + 1}. ${stop.title}`}
            onClick={() => setActiveStopId(stop.id)}
          >
            <div className="flex items-center justify-center w-8 h-8 rounded-full bg-teal-700 text-white font-mono text-xs font-bold border-2 border-white shadow-md">
              {idx + 1}
            </div>
          </AdvancedMarker>
        ))}

        {activeStop && (
          <InfoWindow
            position={{lat: activeStop.lat, lng: activeStop.lng}}
            onCloseClick={() => setActiveStopId(null)}
          >
            <div className="p-1 max-w-[220px] space-y-1.5 text-slate-900">
              <div className="text-[11px] font-medium text-teal-800">
                {getCategoryLabel(activeStop.category)} · {activeStop.city}
              </div>
              <h4 className="text-sm font-bold leading-snug">
                {activeStop.title}
              </h4>
              <p className="text-xs font-mono font-semibold text-slate-800 tabular-nums">
                {formatIdr(activeStop.estimatedCostIdr)} / hari
              </p>
              <button
                type="button"
                onClick={() => onSelectDestination(activeStop)}
                className="w-full mt-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
              >
                Buka Detail
              </button>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>
    </div>
  );
};

export const ItineraryPlanner: React.FC<ItineraryPlannerProps> = ({
  user,
  destinations,
  savedIds,
  itineraryDays,
  onCreateDay,
  onUpdateDay,
  onDeleteDay,
  onOpenDestination,
  onRequestSignIn,
}) => {
  const mapsApiKey = useMemo(() => getGoogleMapsApiKey(), []);

  const [activeDayId, setActiveDayId] = useState<string>(
    () => itineraryDays[0]?.id ?? ''
  );
  const [travelMode, setTravelMode] = useState<ItineraryTravelMode>('DRIVING');
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeNotice, setRouteNotice] = useState<string | null>(null);
  const [pickerDestId, setPickerDestId] = useState<string>('');
  const [savingDay, setSavingDay] = useState(false);

  // Keep activeDayId synced with itineraryDays
  useEffect(() => {
    if (itineraryDays.length === 0) {
      setActiveDayId('');
      return;
    }
    if (!itineraryDays.some((d) => d.id === activeDayId)) {
      setActiveDayId(itineraryDays[0].id);
    }
  }, [itineraryDays, activeDayId]);

  const activeDay = useMemo(
    () => itineraryDays.find((d) => d.id === activeDayId) ?? itineraryDays[0] ?? null,
    [itineraryDays, activeDayId]
  );

  const [titleDraft, setTitleDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');

  useEffect(() => {
    if (activeDay) {
      setTitleDraft(activeDay.title);
      setNotesDraft(activeDay.notes);
    }
  }, [activeDay?.id, activeDay?.title, activeDay?.notes]);

  const destMap = useMemo(() => {
    const m = new globalThis.Map<string, Destination>();
    destinations.forEach((d) => m.set(d.id, d));
    return m;
  }, [destinations]);

  const activeStops = useMemo(() => {
    if (!activeDay) return [];
    return activeDay.destinationIds
      .map((id) => destMap.get(id))
      .filter((d): d is Destination => Boolean(d));
  }, [activeDay, destMap]);

  const savedDestinations = useMemo(() => {
    return savedIds
      .map((id) => destMap.get(id))
      .filter((d): d is Destination => Boolean(d));
  }, [savedIds, destMap]);

  const dayEstimatedBudget = useMemo(() => {
    return activeStops.reduce((sum, d) => sum + (d.estimatedCostIdr || 0), 0);
  }, [activeStops]);

  const dayEstimatedDurationDays = useMemo(() => {
    return activeStops.reduce((sum, d) => sum + (d.estimatedDurationDays || 1), 0);
  }, [activeStops]);

  const totalTripBudget = useMemo(() => {
    return itineraryDays.reduce((sum, day) => {
      const dayCost = day.destinationIds.reduce(
        (acc, id) => acc + (destMap.get(id)?.estimatedCostIdr || 0),
        0
      );
      return sum + dayCost;
    }, 0);
  }, [itineraryDays, destMap]);

  const totalTripLengthDays = useMemo(() => {
    const allDestIds = new Set<string>();
    itineraryDays.forEach((day) => {
      day.destinationIds.forEach((id) => allDestIds.add(id));
    });
    let sumDays = 0;
    allDestIds.forEach((id) => {
      const d = destMap.get(id);
      if (d) {
        sumDays += d.estimatedDurationDays || 1;
      }
    });
    return sumDays;
  }, [itineraryDays, destMap]);

  const handleAddStopToActiveDay = async (destId: string) => {
    if (!destId) return;
    setSavingDay(true);
    try {
      if (!activeDay) {
        const newId = await onCreateDay(destId);
        setActiveDayId(newId);
        return;
      }
      if (activeDay.destinationIds.includes(destId)) return;
      if (activeDay.destinationIds.length >= 15) return;
      await onUpdateDay(activeDay.id, {
        destinationIds: [...activeDay.destinationIds, destId],
      });
    } finally {
      setSavingDay(false);
    }
  };

  const handleMoveStop = async (index: number, delta: -1 | 1) => {
    if (!activeDay) return;
    const target = index + delta;
    if (target < 0 || target >= activeDay.destinationIds.length) return;
    const next = [...activeDay.destinationIds];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await onUpdateDay(activeDay.id, {destinationIds: next});
  };

  const handleRemoveStop = async (index: number) => {
    if (!activeDay) return;
    const next = activeDay.destinationIds.filter((_, idx) => idx !== index);
    await onUpdateDay(activeDay.id, {destinationIds: next});
  };

  const handleMoveStopToDay = async (
    stopIndex: number,
    destId: string,
    targetDayId: string
  ) => {
    if (!activeDay || targetDayId === activeDay.id) return;
    const targetDay = itineraryDays.find((d) => d.id === targetDayId);
    if (!targetDay) return;
    const sourceNext = activeDay.destinationIds.filter((_, idx) => idx !== stopIndex);
    const targetNext = targetDay.destinationIds.includes(destId)
      ? targetDay.destinationIds
      : [...targetDay.destinationIds, destId].slice(0, 15);
    await onUpdateDay(activeDay.id, {destinationIds: sourceNext});
    await onUpdateDay(targetDay.id, {destinationIds: targetNext});
  };

  const handleSaveDayMeta = async () => {
    if (!activeDay) return;
    const trimmedTitle = titleDraft.trim() || `Hari ${activeDay.dayNumber}`;
    if (trimmedTitle === activeDay.title && notesDraft.trim() === activeDay.notes) {
      return;
    }
    await onUpdateDay(activeDay.id, {
      title: trimmedTitle,
      notes: notesDraft.trim(),
    });
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Itinerary Saya — Rencana Perjalanan Harian
          </h2>
          <p className="text-sm text-slate-600">
            Susun destinasi tersimpan dan kurasi ke dalam jadwal harian, atur urutan kunjungan, dan visualisasikan rutenya langsung di Google Maps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums shrink-0">
          <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2">
            <span className="text-slate-500 block text-[11px]">Total Hari Itinerary</span>
            <span className="font-mono text-sm sm:text-base font-semibold text-slate-900">
              {itineraryDays.length} Hari
            </span>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2">
            <span className="text-slate-500 block text-[11px]">Estimasi Durasi Trip</span>
            <span className="font-mono text-sm sm:text-base font-semibold text-teal-800">
              {totalTripLengthDays} Hari
            </span>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2">
            <span className="text-slate-500 block text-[11px]">Estimasi Total Biaya</span>
            <span className="font-mono text-sm sm:text-base font-semibold text-slate-900">
              {formatIdr(totalTripBudget)}
            </span>
          </div>
        </div>
      </div>

      {/* Sign-in sync reminder for guest users */}
      {!user && (
        <div className="bg-teal-50/70 border border-teal-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-slate-700">
            <span className="font-semibold text-teal-900">Mode Pratinjau Lokal: </span>
            Masuk dengan akun Google agar rencana perjalanan Anda tersimpan otomatis di cloud dan terhubung dengan daftar destinasi tersimpan.
          </div>
          <button
            type="button"
            onClick={onRequestSignIn}
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Masuk untuk Simpan Cloud
          </button>
        </div>
      )}

      {/* Day Tabs Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {itineraryDays.map((day) => {
          const isCurrent = activeDay?.id === day.id;
          return (
            <button
              key={day.id}
              type="button"
              onClick={() => setActiveDayId(day.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                isCurrent
                  ? 'bg-teal-700 border-teal-700 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hari {day.dayNumber}</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  isCurrent ? 'text-teal-100' : 'text-slate-400'
                }`}
              >
                ({day.destinationIds.length})
              </span>
            </button>
          );
        })}

        {itineraryDays.length < 30 && (
          <button
            type="button"
            onClick={async () => {
              const newId = await onCreateDay();
              setActiveDayId(newId);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Tambah Hari
          </button>
        )}
      </div>

      {/* Main Split: Left Day Planner + Right Route Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Active Day Stops & Add Controls */}
        <div className="lg:col-span-5 space-y-5">
          {activeDay ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
              {/* Day Title & Delete */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-teal-800">
                    Pengaturan Hari {activeDay.dayNumber}
                  </span>
                  {itineraryDays.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void onDeleteDay(activeDay.id)}
                      className="inline-flex items-center gap-1 text-xs text-rose-700 hover:text-rose-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Hapus Hari
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <input
                    type="text"
                    maxLength={80}
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onBlur={() => void handleSaveDayMeta()}
                    placeholder={`Judul Hari ${activeDay.dayNumber} (misal: Eksplorasi Pesisir Selatan)`}
                    className="w-full px-3 py-2 text-sm font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    onBlur={() => void handleSaveDayMeta()}
                    placeholder="Catatan singkat hari ini (jam berangkat, titik kumpul, kuliner)..."
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              {/* Add Destination Picker */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <label
                  htmlFor="itinerary-dest-picker"
                  className="text-xs font-semibold text-slate-700 block"
                >
                  Tambahkan Destinasi ke Hari {activeDay.dayNumber}
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="itinerary-dest-picker"
                    value={pickerDestId}
                    onChange={(e) => setPickerDestId(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-teal-700"
                  >
                    <option value="">Pilih destinasi wisata...</option>
                    {savedDestinations.length > 0 && (
                      <optgroup label="Destinasi Tersimpan Anda">
                        {savedDestinations.map((d) => (
                          <option
                            key={`saved-${d.id}`}
                            value={d.id}
                            disabled={activeDay.destinationIds.includes(d.id)}
                          >
                            {d.title} ({d.city})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Semua Destinasi Terkurasi">
                      {destinations.map((d) => (
                        <option
                          key={d.id}
                          value={d.id}
                          disabled={activeDay.destinationIds.includes(d.id)}
                        >
                          {d.title} — {d.city}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <button
                    type="button"
                    disabled={!pickerDestId || savingDay}
                    onClick={() => {
                      const chosen = pickerDestId;
                      setPickerDestId('');
                      void handleAddStopToActiveDay(chosen);
                    }}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Tambah
                  </button>
                </div>

                {/* Quick-add buttons for user's saved destinations */}
                {savedDestinations.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                      <Bookmark className="w-3 h-3 text-teal-700" aria-hidden="true" />
                      Akses Cepat Destinasi Tersimpan:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {savedDestinations.slice(0, 6).map((d) => {
                        const alreadyInDay = activeDay.destinationIds.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            disabled={alreadyInDay || savingDay}
                            onClick={() => void handleAddStopToActiveDay(d.id)}
                            className={`px-2.5 py-1 text-xs rounded-lg border transition-colors cursor-pointer ${
                              alreadyInDay
                                ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-default'
                                : 'bg-white border-slate-200 text-slate-700 hover:border-teal-700 hover:text-teal-800'
                            }`}
                          >
                            {alreadyInDay ? `✓ ${d.title}` : `+ ${d.title}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Ordered Stops List */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">
                    Urutan Pemberhentian ({activeStops.length})
                  </span>
                  <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums">
                    <span className="text-slate-600">
                      Durasi Hari Ini: <strong className="text-teal-900">{dayEstimatedDurationDays} Hari</strong>
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-semibold text-teal-800">
                      Budget: {formatIdr(dayEstimatedBudget)}
                    </span>
                  </div>
                </div>

                {activeStops.length === 0 ? (
                  <div className="border border-dashed border-slate-200 rounded-xl p-6 text-center space-y-1.5">
                    <RouteIcon
                      className="w-6 h-6 text-slate-300 mx-auto"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-medium text-slate-700">
                      Belum ada destinasi di Hari {activeDay.dayNumber}
                    </p>
                    <p className="text-xs text-slate-500">
                      Pilih minimal 2 destinasi di atas untuk mulai menghitung rute perjalanan di peta.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeStops.map((stop, idx) => (
                      <div
                        key={`${stop.id}-${idx}`}
                        className="border border-slate-200 rounded-xl p-3 bg-slate-50/50 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-full bg-teal-700 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenDestination(stop)}
                                className="text-sm font-semibold text-slate-900 hover:text-teal-800 text-left truncate block cursor-pointer"
                              >
                                {stop.title}
                              </button>
                              <div className="text-xs text-slate-500 truncate flex items-center gap-1.5 flex-wrap pt-0.5">
                                <span>{stop.city}, {stop.region}</span>
                                <span>·</span>
                                <span className="font-mono tabular-nums">
                                  {formatIdr(stop.estimatedCostIdr)}
                                </span>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1 font-medium text-teal-800 bg-teal-50 px-1.5 py-0.5 rounded text-[11px]">
                                  <Clock className="w-3 h-3" aria-hidden="true" />
                                  {stop.estimatedDurationDays || 1} Hari
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label="Naikkan urutan"
                              disabled={idx === 0}
                              onClick={() => void handleMoveStop(idx, -1)}
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Turunkan urutan"
                              disabled={idx === activeStops.length - 1}
                              onClick={() => void handleMoveStop(idx, 1)}
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Hapus dari hari ini"
                              onClick={() => void handleRemoveStop(idx)}
                              className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {itineraryDays.length > 1 && (
                          <div className="flex items-center justify-end gap-2 pt-1">
                            <span className="text-[11px] text-slate-500">
                              Pindah ke:
                            </span>
                            <select
                              aria-label={`Pindahkan ${stop.title} ke hari lain`}
                              value={activeDay.id}
                              onChange={(e) =>
                                void handleMoveStopToDay(
                                  idx,
                                  stop.id,
                                  e.target.value
                                )
                              }
                              className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-md text-slate-700"
                            >
                              {itineraryDays.map((d) => (
                                <option key={d.id} value={d.id}>
                                  Hari {d.dayNumber}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {/* Right Column: Route Map Visualization & Leg Summary */}
        <div className="lg:col-span-7 space-y-4">
          {/* Travel Mode & Route Metrics Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {TRAVEL_MODES.map((mode) => {
                  const Icon = mode.icon;
                  const active = travelMode === mode.value;
                  return (
                    <button
                      key={mode.value}
                      type="button"
                      onClick={() => setTravelMode(mode.value)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              {routeLoading && (
                <span className="text-xs font-medium text-teal-800">
                  Menghitung rute perjalanan...
                </span>
              )}
            </div>

            {routeSummary && (
              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs tabular-nums">
                <div>
                  <span className="text-slate-500 block">Total Jarak</span>
                  <span className="font-mono text-base font-semibold text-slate-900">
                    {formatDistanceKm(routeSummary.distanceMeters)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Estimasi Tempuh</span>
                  <span className="font-mono text-base font-semibold text-slate-900 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    {routeSummary.isGeodesicFallback
                      ? 'Lintas Pulau'
                      : formatDurationId(routeSummary.durationMillis)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Titik Kunjungan</span>
                  <span className="font-mono text-base font-semibold text-slate-900">
                    {activeStops.length} Lokasi
                  </span>
                </div>
              </div>
            )}

            {routeNotice && (
              <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {routeNotice}
              </p>
            )}
          </div>

          {/* Interactive Google Map with Routes API */}
          {mapsApiKey ? (
            <ItineraryMapInner
              stops={activeStops}
              travelMode={travelMode}
              onSelectDestination={onOpenDestination}
              onSummaryChange={setRouteSummary}
              onLoadingChange={setRouteLoading}
              onErrorChange={setRouteNotice}
            />
          ) : (
            <div className="h-[420px] rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center p-6 text-center space-y-2">
              <MapPin className="w-8 h-8 text-teal-700" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-900">
                Peta Rute Google Maps Belum Aktif
              </p>
              <p className="text-xs text-slate-500 max-w-md">
                Atur VITE_GOOGLE_MAPS_API_KEY untuk menampilkan jalur rute interaktif pada peta.
              </p>
            </div>
          )}

          {/* Per-Leg Breakdown */}
          {routeSummary && routeSummary.legs.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-semibold text-slate-700">
                Rincian Segmen Rute Hari {activeDay?.dayNumber}
              </h3>
              <div className="divide-y divide-slate-100">
                {routeSummary.legs.map((leg, idx) => (
                  <div
                    key={`${leg.fromTitle}-${leg.toTitle}-${idx}`}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 text-slate-800 min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-teal-800 shrink-0">
                        Segmen {idx + 1}
                      </span>
                      <span className="truncate font-medium">
                        {leg.fromTitle} → {leg.toTitle}
                      </span>
                    </div>
                    <div className="font-mono text-slate-600 tabular-nums shrink-0">
                      {formatDistanceKm(leg.distanceMeters)}
                      {leg.durationMillis > 0 && (
                        <> · {formatDurationId(leg.durationMillis)}</>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
