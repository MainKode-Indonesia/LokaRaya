import React, {lazy, Suspense, useCallback, useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {jsPDF} from 'jspdf';
import {
  ArrowDown,
  ArrowUp,
  Bike,
  Bookmark,
  Calendar,
  Car,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileDown,
  FileText,
  Footprints,
  GripVertical,
  Navigation,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  TrainFront,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  getOpenStreetMapDirectionsUrl,
  getOpenStreetMapViewUrl,
  hasValidDestinationCoords,
} from '../lib/maps';
import {
  calculateItineraryRoute,
  formatDistanceKm,
  formatDurationId,
  type RouteResult,
} from '../lib/routing';
import {
  formatIdr,
  getCategoryLabel,
  type Destination,
  type ItineraryDay,
  type ItineraryTravelMode,
} from '../types/travel';

const LazyLokaRayaMap = lazy(() =>
  import('./map/LokaRayaMap').then((m) => ({default: m.LokaRayaMap}))
);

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
  onReorderDays: (orderedDayIds: string[]) => Promise<void>;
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
  {value: 'CYCLING', label: 'Sepeda', icon: Bike},
  {value: 'WALKING', label: 'Jalan Kaki', icon: Footprints},
  {value: 'TRANSIT', label: 'Transportasi Umum', icon: TrainFront},
];

export const ItineraryPlanner: React.FC<ItineraryPlannerProps> = ({
  user,
  destinations,
  savedIds,
  itineraryDays,
  onCreateDay,
  onUpdateDay,
  onDeleteDay,
  onReorderDays,
  onOpenDestination,
  onRequestSignIn,
}) => {
  const [activeDayId, setActiveDayId] = useState<string>(
    () => itineraryDays[0]?.id ?? ''
  );
  const [travelMode, setTravelMode] = useState<ItineraryTravelMode>('DRIVING');
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeNotice, setRouteNotice] = useState<string | null>(null);
  const [pickerDestId, setPickerDestId] = useState<string>('');
  const [savingDay, setSavingDay] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [draggedDayId, setDraggedDayId] = useState<string | null>(null);
  const [dragOverDayId, setDragOverDayId] = useState<string | null>(null);
  const [reorderingDays, setReorderingDays] = useState(false);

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

  const validRouteStops = useMemo(
    () => activeStops.filter(hasValidDestinationCoords),
    [activeStops]
  );

  const stopsSignature = useMemo(
    () => validRouteStops.map((s) => `${s.id}:${s.lat.toFixed(5)},${s.lng.toFixed(5)}`).join('|'),
    [validRouteStops]
  );

  const runRouteCalculation = useCallback(
    async (forceRefresh = false, signal?: AbortSignal) => {
      if (validRouteStops.length < 2) {
        setRouteResult(null);
        setRouteLoading(false);
        setRouteNotice(
          activeStops.length >= 2
            ? 'Sebagian destinasi pada hari ini belum memiliki koordinat peta yang valid.'
            : null
        );
        return;
      }

      setRouteLoading(true);
      setRouteNotice(null);
      try {
        const outcome = await calculateItineraryRoute(validRouteStops, travelMode, {
          signal,
          forceRefresh,
        });
        if (signal?.aborted) return;
        setRouteResult(outcome.route);
        setRouteNotice(outcome.ok ? null : (outcome.message ?? null));
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setRouteResult(null);
        setRouteNotice(
          'Perhitungan rute sementara tidak tersedia. Marker lokasi dan urutan itinerary tetap berfungsi.'
        );
      } finally {
        if (!signal?.aborted) {
          setRouteLoading(false);
        }
      }
    },
    [validRouteStops, activeStops.length, travelMode]
  );

  useEffect(() => {
    const controller = new AbortController();
    void runRouteCalculation(false, controller.signal);
    return () => controller.abort();
  }, [stopsSignature, travelMode, runRouteCalculation]);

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

  const dayBudgets = useMemo(() => {
    return itineraryDays.map((day) => {
      const stops = day.destinationIds
        .map((id) => destMap.get(id))
        .filter((d): d is Destination => Boolean(d));
      const cost = stops.reduce((sum, d) => sum + (d.estimatedCostIdr || 0), 0);
      return {
        id: day.id,
        dayNumber: day.dayNumber,
        title: day.title,
        stopCount: stops.length,
        cost,
      };
    });
  }, [itineraryDays, destMap]);

  const totalScheduledStops = useMemo(
    () => dayBudgets.reduce((sum, d) => sum + d.stopCount, 0),
    [dayBudgets]
  );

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

  const handleDropOnDay = async (targetDayId: string) => {
    const sourceId = draggedDayId;
    setDraggedDayId(null);
    setDragOverDayId(null);
    if (!sourceId || sourceId === targetDayId || reorderingDays) return;

    const currentOrder = itineraryDays.map((d) => d.id);
    const fromIndex = currentOrder.indexOf(sourceId);
    const toIndex = currentOrder.indexOf(targetDayId);
    if (fromIndex === -1 || toIndex === -1) return;

    const nextOrder = [...currentOrder];
    const [moved] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, moved);

    setReorderingDays(true);
    try {
      await onReorderDays(nextOrder);
    } finally {
      setReorderingDays(false);
    }
  };

  const buildItineraryTextSummary = (asciiSafe = false) => {
    const sep = asciiSafe ? '-' : '—';
    const bullet = asciiSafe ? '-' : '•';
    const dot = asciiSafe ? '|' : '·';
    const todayLabel = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    const lines: string[] = [
      'RENCANA PERJALANAN LOKARAYA',
      `Dibuat: ${todayLabel}`,
      `Total Jadwal: ${itineraryDays.length} Hari ${dot} Estimasi Durasi Trip: ${totalTripLengthDays} Hari ${dot} Estimasi Biaya: ${formatIdr(totalTripBudget)}`,
      '',
    ];

    itineraryDays.forEach((day) => {
      const stops = day.destinationIds
        .map((id) => destMap.get(id))
        .filter((d): d is Destination => Boolean(d));
      const dayCost = stops.reduce((s, d) => s + (d.estimatedCostIdr || 0), 0);
      const dayDays = stops.reduce((s, d) => s + (d.estimatedDurationDays || 1), 0);

      lines.push(`Hari ${day.dayNumber}: ${day.title}`);
      if (day.notes.trim()) {
        lines.push(`Catatan: ${day.notes.trim()}`);
      }

      if (stops.length === 0) {
        lines.push(`  ${bullet} (Belum ada destinasi terjadwal)`);
      } else {
        stops.forEach((stop, idx) => {
          lines.push(
            `  ${idx + 1}. ${stop.title} (${stop.city}, ${stop.region}) ${sep} ${getCategoryLabel(stop.category)} ${dot} ${stop.estimatedDurationDays || 1} hari ${dot} ${formatIdr(stop.estimatedCostIdr)}`
          );
          lines.push(
            `     Alamat: ${stop.address} | Koordinat: ${stop.lat.toFixed(5)}, ${stop.lng.toFixed(5)}`
          );
        });
        lines.push(
          `  Subtotal Hari ${day.dayNumber}: ${stops.length} lokasi ${dot} ${dayDays} hari eksplorasi ${dot} ${formatIdr(dayCost)}`
        );
      }
      lines.push('');
    });

    lines.push('Dibuat dengan LokaRaya');
    return lines.join('\n');
  };

  const handleCopyTextSummary = async () => {
    const text = buildItineraryTextSummary(false);
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      // Fallback below
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedSummary(true);
      setExportFeedback('Ringkasan itinerary disalin ke clipboard.');
      window.setTimeout(() => {
        setCopiedSummary(false);
        setExportFeedback(null);
      }, 2800);
    }
  };

  const handleDownloadTextSummary = () => {
    const text = buildItineraryTextSummary(false);
    const blob = new Blob([text], {type: 'text/plain;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `itinerary-lokaraya-${new Date().toISOString().slice(0, 10)}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    setExportFeedback('Ringkasan teks (.txt) berhasil diunduh.');
    window.setTimeout(() => setExportFeedback(null), 2800);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({unit: 'mm', format: 'a4'});
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginX = 16;
    const contentWidth = pageWidth - marginX * 2;
    let y = 18;

    const ensureSpace = (neededMm: number) => {
      if (y + neededMm > pageHeight - 16) {
        doc.addPage();
        y = 18;
      }
    };

    // Header band
    doc.setFillColor(15, 118, 110); // teal-700
    doc.rect(0, 0, pageWidth, 30, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Rencana Perjalanan LokaRaya', marginX, 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const dateStr = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    doc.text(
      `Diekspor: ${dateStr}  |  ${itineraryDays.length} Hari Jadwal  |  Durasi Trip: ${totalTripLengthDays} Hari  |  Total Estimasi: ${formatIdr(totalTripBudget)}`,
      marginX,
      22
    );

    y = 40;
    doc.setTextColor(15, 23, 42);

    itineraryDays.forEach((day) => {
      const stops = day.destinationIds
        .map((id) => destMap.get(id))
        .filter((d): d is Destination => Boolean(d));
      const dayCost = stops.reduce((s, d) => s + (d.estimatedCostIdr || 0), 0);

      ensureSpace(18);
      doc.setFillColor(241, 245, 249); // slate-100
      doc.roundedRect(marginX, y - 5, contentWidth, 9, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 118, 110);
      doc.text(`Hari ${day.dayNumber}: ${day.title}`, marginX + 3, y + 1);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `${stops.length} lokasi | ${formatIdr(dayCost)}`,
        pageWidth - marginX - 3,
        y + 1,
        {align: 'right'}
      );
      y += 8;

      if (day.notes.trim()) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        doc.setTextColor(71, 85, 105);
        const noteLines = doc.splitTextToSize(`Catatan: ${day.notes.trim()}`, contentWidth - 4);
        ensureSpace(noteLines.length * 4.5 + 2);
        doc.text(noteLines, marginX + 2, y);
        y += noteLines.length * 4.5 + 2;
      }

      if (stops.length === 0) {
        ensureSpace(6);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(100, 116, 139);
        doc.text('(Belum ada destinasi terjadwal untuk hari ini)', marginX + 2, y);
        y += 8;
      } else {
        stops.forEach((stop, idx) => {
          const titleLine = `${idx + 1}. ${stop.title} (${stop.city}, ${stop.region})`;
          const metaLine = `${getCategoryLabel(stop.category)} | Durasi: ${stop.estimatedDurationDays || 1} hari | Estimasi: ${formatIdr(stop.estimatedCostIdr)}`;
          const addrLine = `Alamat: ${stop.address} | Koordinat: ${stop.lat.toFixed(5)}, ${stop.lng.toFixed(5)}`;

          const titleWrapped = doc.splitTextToSize(titleLine, contentWidth - 6);
          const addrWrapped = doc.splitTextToSize(addrLine, contentWidth - 10);
          ensureSpace((titleWrapped.length + addrWrapped.length + 1) * 4.5 + 4);

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10);
          doc.setTextColor(15, 23, 42);
          doc.text(titleWrapped, marginX + 2, y);
          y += titleWrapped.length * 4.5;

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.8);
          doc.setTextColor(15, 118, 110);
          doc.text(metaLine, marginX + 6, y);
          y += 4.3;

          doc.setFontSize(8.5);
          doc.setTextColor(100, 116, 139);
          doc.text(addrWrapped, marginX + 6, y);
          y += addrWrapped.length * 4.2 + 2.5;
        });
        y += 3;
      }
    });

    doc.save(`itinerary-lokaraya-${new Date().toISOString().slice(0, 10)}.pdf`);
    setExportFeedback('File PDF itinerary berhasil diunduh.');
    window.setTimeout(() => setExportFeedback(null), 2800);
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Itinerary Saya — Rencana Perjalanan Harian
          </h2>
          <p className="text-sm text-slate-600">
            Susun destinasi tersimpan dan kurasi ke dalam jadwal harian, atur urutan kunjungan, dan visualisasikan rutenya di peta interaktif OpenStreetMap.
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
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

          {/* Export Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyTextSummary()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedSummary ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span className="text-emerald-800">Ringkasan Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salin Ringkasan</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadTextSummary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Unduh .TXT</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ekspor PDF</span>
            </button>
          </div>
        </div>
      </div>

      {exportFeedback && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-2.5 text-xs font-medium flex items-center gap-2"
        >
          <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{exportFeedback}</span>
        </div>
      )}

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

      {/* Day Tabs Bar (Drag & Drop to Reorder) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {itineraryDays.map((day) => {
            const isCurrent = activeDay?.id === day.id;
            const isDragged = draggedDayId === day.id;
            const isDropTarget = dragOverDayId === day.id && draggedDayId !== day.id;
            const canDrag = itineraryDays.length > 1 && !reorderingDays;

            return (
              <button
                key={day.id}
                type="button"
                draggable={canDrag}
                onDragStart={(e) => {
                  if (!canDrag) return;
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', day.id);
                  setDraggedDayId(day.id);
                }}
                onDragOver={(e) => {
                  if (!draggedDayId || draggedDayId === day.id) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverDayId !== day.id) {
                    setDragOverDayId(day.id);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverDayId === day.id) {
                    setDragOverDayId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleDropOnDay(day.id);
                }}
                onDragEnd={() => {
                  setDraggedDayId(null);
                  setDragOverDayId(null);
                }}
                onClick={() => setActiveDayId(day.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-all whitespace-nowrap cursor-pointer ${
                  isCurrent
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                } ${isDragged ? 'opacity-50 scale-[0.98]' : ''} ${
                  isDropTarget
                    ? 'ring-2 ring-teal-600 ring-offset-1 border-teal-600'
                    : ''
                }`}
              >
                {itineraryDays.length > 1 && (
                  <GripVertical
                    className={`w-3.5 h-3.5 shrink-0 cursor-grab active:cursor-grabbing ${
                      isCurrent ? 'text-teal-200' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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

        {itineraryDays.length > 1 && (
          <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <GripVertical className="w-3 h-3 text-slate-400" aria-hidden="true" />
            <span>
              {reorderingDays
                ? 'Menyimpan urutan hari ke cloud...'
                : 'Seret dan lepas tab hari di atas untuk mengatur ulang urutan hari perjalanan.'}
            </span>
          </p>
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
                            {d.title} ({d.city} · {d.estimatedDurationDays || 1} hr)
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
                          {d.title} — {d.city} ({d.estimatedDurationDays || 1} hr)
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
                            {hasValidDestinationCoords(stop) && (
                              <a
                                href={getOpenStreetMapViewUrl(stop.lat, stop.lng)}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Buka lokasi di OpenStreetMap"
                                className="p-1 text-slate-400 hover:text-teal-700"
                              >
                                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              </a>
                            )}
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

          {/* Budget Overview Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-teal-700" aria-hidden="true" />
                  Budget Overview
                </h3>
                <p className="text-xs text-slate-500">
                  Akumulasi estimasi biaya dari seluruh destinasi pada jadwal Anda.
                </p>
              </div>
              <span className="text-[11px] font-mono font-medium text-slate-500 tabular-nums shrink-0">
                {totalScheduledStops} lokasi
              </span>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 tabular-nums">
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Total Estimasi Biaya
                </span>
                <span className="font-mono text-xl font-bold text-slate-900">
                  {formatIdr(totalTripBudget)}
                </span>
              </div>
              <div className="text-xs text-slate-600">
                Rata-rata:{' '}
                <strong className="font-mono font-semibold text-teal-800">
                  {formatIdr(Math.round(totalTripBudget / Math.max(1, itineraryDays.length)))}
                </strong>{' '}
                / hari
              </div>
            </div>

            <div className="space-y-2.5">
              {dayBudgets.map((item) => {
                const pct =
                  totalTripBudget > 0
                    ? Math.round((item.cost / totalTripBudget) * 100)
                    : 0;
                const isSelectedDay = activeDay?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveDayId(item.id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                      isSelectedDay
                        ? 'bg-teal-50/60 border-teal-200'
                        : 'bg-white border-slate-100 hover:border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 truncate">
                        Hari {item.dayNumber}: {item.title}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatIdr(item.cost)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isSelectedDay ? 'bg-teal-700' : 'bg-teal-500/70'
                          }`}
                          style={{width: `${pct}%`}}
                        />
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                        {item.stopCount} lokasi · {pct}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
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

              <div className="flex items-center gap-2">
                {validRouteStops.length >= 2 && (
                  <button
                    type="button"
                    disabled={routeLoading}
                    onClick={() => void runRouteCalculation(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-teal-700 ${routeLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {routeLoading ? 'Menghitung...' : 'Hitung Ulang Rute'}
                  </button>
                )}
              </div>
            </div>

            {activeStops.length >= 2 && (
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
                  <div>
                    <span className="text-slate-500 block">Total Jarak Tempuh</span>
                    <span className="font-mono text-base font-semibold text-slate-900">
                      {routeLoading
                        ? 'Menghitung...'
                        : routeResult
                        ? formatDistanceKm(routeResult.distanceMeters)
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Estimasi Waktu Tempuh</span>
                    <span className="font-mono text-base font-semibold text-slate-900 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                      {routeLoading
                        ? 'Menghitung...'
                        : routeResult
                        ? formatDurationId(routeResult.durationMillis)
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Titik Kunjungan</span>
                    <span className="font-mono text-base font-semibold text-slate-900">
                      {activeStops.length} Lokasi
                    </span>
                  </div>
                </div>

                {routeResult && routeResult.coordinates.length > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-teal-900 bg-teal-50/80 border border-teal-200 rounded-lg px-3 py-1.5">
                    <span className="inline-flex items-center gap-2 font-medium">
                      <span className="inline-block w-5 h-1 rounded-full bg-teal-700" />
                      Garis rute jalan antar destinasi berurutan (OpenRouteService)
                    </span>
                    <span className="font-mono tabular-nums text-teal-800">
                      {routeResult.legs.length} segmen
                    </span>
                  </div>
                )}
              </div>
            )}

            {routeNotice && (
              <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {routeNotice}
              </p>
            )}
          </div>

          {/* Interactive Leaflet Map with OpenStreetMap & Optional OpenRouteService */}
          <Suspense
            fallback={
              <div className="h-[460px] lg:h-[540px] w-full rounded-xl border border-slate-200 bg-slate-100 animate-pulse flex items-center justify-center text-xs font-medium text-slate-500">
                Memuat peta rute OpenStreetMap...
              </div>
            }
          >
            <LazyLokaRayaMap
              routeStops={activeStops}
              routeCoordinates={routeResult?.coordinates ?? []}
              showStopConnector={true}
              onSelectDestination={onOpenDestination}
              enableClustering={false}
              heightClass="h-[460px] lg:h-[540px]"
              emptyTitle="Belum Ada Destinasi di Hari Ini"
              emptyDescription="Tambahkan destinasi wisata di panel sebelah kiri untuk memvisualisasikan posisi dan rute perjalanan Anda."
            />
          </Suspense>

          {/* Per-Leg Breakdown & External Coordinate Navigation */}
          {routeResult && routeResult.legs.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-semibold text-slate-700">
                Rincian Segmen Rute Hari {activeDay?.dayNumber} (OpenRouteService)
              </h3>
              <div className="divide-y divide-slate-100">
                {routeResult.legs.map((leg, idx) => {
                  const fromStop = validRouteStops[idx];
                  const toStop = validRouteStops[idx + 1];
                  const navUrl =
                    fromStop && toStop
                      ? getOpenStreetMapDirectionsUrl(
                          toStop.lat,
                          toStop.lng,
                          fromStop.lat,
                          fromStop.lng
                        )
                      : null;
                  return (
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
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-slate-600 tabular-nums">
                          {formatDistanceKm(leg.distanceMeters)}
                          {leg.durationMillis > 0 && (
                            <> · {formatDurationId(leg.durationMillis)}</>
                          )}
                        </span>
                        {navUrl && (
                          <a
                            href={navUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-800 hover:underline"
                          >
                            Navigasi
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Fallback Per-Stop External Navigation Links when Routing API is unavailable */}
          {!routeResult && validRouteStops.length >= 2 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-700">
                Navigasi Eksternal per Segmen (Tanpa API Routing)
              </h3>
              <div className="divide-y divide-slate-100">
                {validRouteStops.slice(0, -1).map((fromStop, idx) => {
                  const toStop = validRouteStops[idx + 1];
                  const navUrl = getOpenStreetMapDirectionsUrl(
                    toStop.lat,
                    toStop.lng,
                    fromStop.lat,
                    fromStop.lng
                  );
                  return (
                    <div
                      key={`${fromStop.id}-${toStop.id}-${idx}`}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate text-slate-700 font-medium">
                        {idx + 1}. {fromStop.title} → {idx + 2}. {toStop.title}
                      </span>
                      <a
                        href={navUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 hover:underline shrink-0"
                      >
                        Buka di OpenStreetMap
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
