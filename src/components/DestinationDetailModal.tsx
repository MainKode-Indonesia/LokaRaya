import React, {lazy, Suspense, useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Backpack,
  Bookmark,
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  Cloud,
  CloudRain,
  CloudSun,
  Compass,
  Copy,
  Droplets,
  Edit3,
  ExternalLink,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Share2,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Users,
  Wind,
  X,
} from 'lucide-react';
import {
  buildDestinationChecklistPayload,
  buildReviewPayload,
  db,
  handleFirestoreError,
  isValidDocumentId,
  OperationType,
} from '../lib/firebase';
import {
  getDeviceNavigationGeoUri,
  getOpenStreetMapDirectionsUrl,
  getOpenStreetMapViewUrl,
  hasValidDestinationCoords,
} from '../lib/maps';
import {
  fetch3DayWeatherForecast,
  type DestinationWeatherPreview,
  type WeatherConditionCode,
} from '../lib/weather';

const LazyLokaRayaMap = lazy(() =>
  import('./map/LokaRayaMap').then((m) => ({default: m.LokaRayaMap}))
);
import {
  ACTIVITY_OPTIONS,
  formatIdr,
  getBudgetLabel,
  getCategoryLabel,
  getDefaultCoverForCategory,
  getDefaultPackingChecklist,
  TRIP_TYPES,
  type Destination,
  type ItineraryDay,
  type LocalTravelTips,
  type PackingChecklistItem,
  type Review,
  type TripType,
} from '../types/travel';

const travelTipsCache = new Map<string, LocalTravelTips>();

const renderWeatherIcon = (condition: WeatherConditionCode) => {
  switch (condition) {
    case 'cerah':
      return <Sun className="w-5 h-5 text-amber-500 shrink-0" aria-hidden="true" />;
    case 'cerah-berawan':
      return <CloudSun className="w-5 h-5 text-amber-500 shrink-0" aria-hidden="true" />;
    case 'berawan':
      return <Cloud className="w-5 h-5 text-slate-500 shrink-0" aria-hidden="true" />;
    case 'hujan-ringan':
    case 'hujan-sore':
    default:
      return <CloudRain className="w-5 h-5 text-sky-600 shrink-0" aria-hidden="true" />;
  }
};

interface DestinationDetailModalProps {
  destination: Destination;
  reviews: Review[];
  user: User | null;
  isAdmin: boolean;
  isSaved: boolean;
  isCompared?: boolean;
  itineraryDays: ItineraryDay[];
  onClose: () => void;
  onFocusMap: (destination: Destination) => void;
  onToggleSave?: (destinationId: string) => void;
  onToggleCompare?: (destinationId: string) => void;
  onAddToItinerary: (destinationId: string, dayId: string) => Promise<void> | void;
  onCreateItineraryDayAndAdd: (destinationId: string) => Promise<void> | void;
  onRequestSignIn: () => void;
}

export const DestinationDetailModal: React.FC<DestinationDetailModalProps> = ({
  destination,
  reviews,
  user,
  isAdmin,
  isSaved,
  isCompared = false,
  itineraryDays,
  onClose,
  onFocusMap,
  onToggleSave,
  onToggleCompare,
  onAddToItinerary,
  onCreateItineraryDayAndAdd,
  onRequestSignIn,
}) => {
  const [imgError, setImgError] = useState(false);
  const [tripFilter, setTripFilter] = useState<TripType | 'all'>('all');
  const [shareOpen, setShareOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedCoords, setCopiedCoords] = useState(false);

  // 3-Day Weather Forecast (Open-Meteo Open-Source API) state
  const [weatherPreview, setWeatherPreview] =
    useState<DestinationWeatherPreview | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  // Local Travel Tips (Gemini API) state
  const [tips, setTips] = useState<LocalTravelTips | null>(
    () => travelTipsCache.get(destination.id) ?? null
  );
  const [tipsLoading, setTipsLoading] = useState(false);
  const [tipsError, setTipsError] = useState<string | null>(null);

  // Itinerary quick-add state
  const [selectedDayId, setSelectedDayId] = useState<string>(
    () => itineraryDays[0]?.id ?? 'new-day'
  );
  const [addingItinerary, setAddingItinerary] = useState(false);
  const [itineraryFeedback, setItineraryFeedback] = useState<string | null>(null);

  // Packing Checklist (Checklist Perlengkapan) state
  const [checklistItems, setChecklistItems] = useState<PackingChecklistItem[]>(() =>
    getDefaultPackingChecklist(destination)
  );
  const [checklistLoading, setChecklistLoading] = useState(true);
  const [checklistSaving, setChecklistSaving] = useState(false);
  const [checklistSavedHint, setChecklistSavedHint] = useState(false);
  const [checklistError, setChecklistError] = useState<string | null>(null);
  const [newChecklistLabel, setNewChecklistLabel] = useState('');

  // Review form state
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [tripType, setTripType] = useState<TripType>('Pasangan');
  const [reviewTitle, setReviewTitle] = useState('');
  const [comment, setComment] = useState('');
  const [activitiesDone, setActivitiesDone] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (
      selectedDayId !== 'new-day' &&
      !itineraryDays.some((d) => d.id === selectedDayId)
    ) {
      setSelectedDayId(itineraryDays[0]?.id ?? 'new-day');
    }
  }, [itineraryDays, selectedDayId]);

  const fetchLocalTips = async (forceRefresh = false) => {
    if (!forceRefresh) {
      const cached = travelTipsCache.get(destination.id);
      if (cached) {
        setTips(cached);
        setTipsError(null);
        return;
      }
    }

    setTipsLoading(true);
    setTipsError(null);

    try {
      const res = await fetch('/api/travel-tips', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          title: destination.title,
          city: destination.city,
          region: destination.region,
          category: getCategoryLabel(destination.category),
          budgetTier: getBudgetLabel(destination.budgetTier),
          estimatedCostIdr: destination.estimatedCostIdr,
          activities: destination.activities,
          description: destination.description,
        }),
      });

      const data = (await res.json()) as {
        tips?: LocalTravelTips;
        error?: string;
      };

      if (!res.ok || !data.tips) {
        throw new Error(
          data.error || 'Gagal memuat Tips Perjalanan Lokal.'
        );
      }

      travelTipsCache.set(destination.id, data.tips);
      setTips(data.tips);
    } catch (err: unknown) {
      setTipsError(
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke layanan Tips Perjalanan Lokal.'
      );
    } finally {
      setTipsLoading(false);
    }
  };

  const loadWeatherForecast = async (forceRefresh = false, signal?: AbortSignal) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const result = await fetch3DayWeatherForecast(destination, {
        signal,
        forceRefresh,
      });
      if (signal?.aborted) return;
      setWeatherPreview(result.preview);
      setWeatherError(result.error ?? null);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setWeatherPreview(null);
      setWeatherError('Gagal memuat prakiraan cuaca 3 hari dari Open-Meteo.');
    } finally {
      if (!signal?.aborted) {
        setWeatherLoading(false);
      }
    }
  };

  useEffect(() => {
    setImgError(false);
    setCopiedCoords(false);
    setItineraryFeedback(null);
    const cached = travelTipsCache.get(destination.id) ?? null;
    setTips(cached);
    setTipsError(null);
    if (!cached) {
      void fetchLocalTips(false);
    }

    const controller = new AbortController();
    void loadWeatherForecast(false, controller.signal);

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination.id, destination.lat, destination.lng]);

  // Subscribe to destination packing checklist (Firestore for signed-in users, localStorage fallback for guests)
  useEffect(() => {
    const localKey = `lokaraya_checklist_${destination.id}`;
    setNewChecklistLabel('');
    setChecklistError(null);
    setChecklistSavedHint(false);

    const readLocalChecklist = (): PackingChecklistItem[] => {
      if (typeof window === 'undefined') {
        return getDefaultPackingChecklist(destination);
      }
      try {
        const raw = window.localStorage.getItem(localKey);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            return parsed
              .filter(
                (item): item is PackingChecklistItem =>
                  Boolean(item) &&
                  typeof item === 'object' &&
                  typeof (item as PackingChecklistItem).id === 'string' &&
                  typeof (item as PackingChecklistItem).label === 'string'
              )
              .slice(0, 40)
              .map((item) => ({
                id: item.id,
                label: item.label.trim().slice(0, 80),
                checked: Boolean(item.checked),
                isCustom: Boolean(item.isCustom),
              }));
          }
        }
      } catch {
        // Ignore malformed localStorage cache
      }
      return getDefaultPackingChecklist(destination);
    };

    if (!user || !user.emailVerified || !isValidDocumentId(destination.id)) {
      setChecklistItems(readLocalChecklist());
      setChecklistLoading(false);
      return;
    }

    setChecklistLoading(true);
    const checklistRef = doc(
      db,
      'users',
      user.uid,
      'destinationChecklists',
      destination.id
    );

    const unsub = onSnapshot(
      checklistRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as {items?: unknown};
          if (Array.isArray(data.items)) {
            const loaded: PackingChecklistItem[] = data.items
              .filter(
                (item): item is PackingChecklistItem =>
                  Boolean(item) &&
                  typeof item === 'object' &&
                  typeof (item as PackingChecklistItem).id === 'string' &&
                  typeof (item as PackingChecklistItem).label === 'string'
              )
              .slice(0, 40)
              .map((item) => ({
                id: item.id,
                label: item.label.trim().slice(0, 80),
                checked: Boolean(item.checked),
                isCustom: Boolean(item.isCustom),
              }));
            setChecklistItems(loaded);
          } else {
            setChecklistItems(getDefaultPackingChecklist(destination));
          }
        } else {
          setChecklistItems(readLocalChecklist());
        }
        setChecklistLoading(false);
      },
      (err) => {
        setChecklistLoading(false);
        setChecklistError('Gagal memuat checklist perlengkapan dari akun Anda.');
        try {
          handleFirestoreError(
            err,
            OperationType.GET,
            `users/${user.uid}/destinationChecklists/${destination.id}`
          );
        } catch {
          // Error already logged cleanly by handleFirestoreError
        }
      }
    );

    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination.id, destination.category, user]);

  const persistChecklist = async (nextItems: PackingChecklistItem[]) => {
    const trimmed = nextItems.slice(0, 40);
    setChecklistItems(trimmed);
    setChecklistError(null);

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          `lokaraya_checklist_${destination.id}`,
          JSON.stringify(trimmed)
        );
      } catch {
        // Ignore storage quota errors
      }
    }

    if (!user || !user.emailVerified || !isValidDocumentId(destination.id)) {
      return;
    }

    setChecklistSaving(true);
    try {
      const checklistRef = doc(
        db,
        'users',
        user.uid,
        'destinationChecklists',
        destination.id
      );
      const payload = buildDestinationChecklistPayload(destination.id, trimmed);
      await setDoc(checklistRef, payload);
      setChecklistSavedHint(true);
      window.setTimeout(() => setChecklistSavedHint(false), 2000);
    } catch (err) {
      setChecklistError('Gagal menyimpan checklist perlengkapan ke Firestore.');
      try {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `users/${user.uid}/destinationChecklists/${destination.id}`
        );
      } catch {
        // Logged by handleFirestoreError
      }
    } finally {
      setChecklistSaving(false);
    }
  };

  const handleToggleChecklistItem = (itemId: string) => {
    const next = checklistItems.map((item) =>
      item.id === itemId ? {...item, checked: !item.checked} : item
    );
    void persistChecklist(next);
  };

  const handleAddChecklistItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newChecklistLabel.trim().slice(0, 80);
    if (!cleaned || checklistItems.length >= 40) return;

    const newItem: PackingChecklistItem = {
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label: cleaned,
      checked: false,
      isCustom: true,
    };
    setNewChecklistLabel('');
    void persistChecklist([...checklistItems, newItem]);
  };

  const handleDeleteChecklistItem = (itemId: string) => {
    const next = checklistItems.filter((item) => item.id !== itemId);
    void persistChecklist(next);
  };

  const handleResetChecklistDefaults = () => {
    void persistChecklist(getDefaultPackingChecklist(destination));
  };

  const checklistCheckedCount = useMemo(
    () => checklistItems.filter((item) => item.checked).length,
    [checklistItems]
  );
  const checklistProgressPct =
    checklistItems.length > 0
      ? Math.round((checklistCheckedCount / checklistItems.length) * 100)
      : 0;

  const handleQuickAddItinerary = async () => {
    setAddingItinerary(true);
    setItineraryFeedback(null);
    try {
      if (selectedDayId === 'new-day' || itineraryDays.length === 0) {
        await onCreateItineraryDayAndAdd(destination.id);
        setItineraryFeedback('Ditambahkan ke hari baru di Itinerary Saya.');
      } else {
        const targetDay = itineraryDays.find((d) => d.id === selectedDayId);
        await onAddToItinerary(destination.id, selectedDayId);
        setItineraryFeedback(
          targetDay
            ? `Ditambahkan ke Hari ${targetDay.dayNumber}.`
            : 'Ditambahkan ke Itinerary Saya.'
        );
      }
    } finally {
      setAddingItinerary(false);
    }
  };

  const assignedDayNumbers = useMemo(() => {
    return itineraryDays
      .filter((d) => d.destinationIds.includes(destination.id))
      .map((d) => d.dayNumber);
  }, [itineraryDays, destination.id]);

  const destinationReviews = useMemo(() => {
    return reviews.filter((r) => r.destinationId === destination.id);
  }, [reviews, destination.id]);

  const filteredReviews = useMemo(() => {
    if (tripFilter === 'all') return destinationReviews;
    return destinationReviews.filter((r) => r.tripType === tripFilter);
  }, [destinationReviews, tripFilter]);

  const stats = useMemo(() => {
    const count = destinationReviews.length;
    if (count === 0) {
      return {avg: 0, count: 0, breakdown: [0, 0, 0, 0, 0]};
    }
    const breakdown = [0, 0, 0, 0, 0];
    let sum = 0;
    destinationReviews.forEach((r) => {
      sum += r.rating;
      const idx = Math.max(0, Math.min(4, Math.round(r.rating) - 1));
      breakdown[idx] += 1;
    });
    return {avg: sum / count, count, breakdown};
  }, [destinationReviews]);

  const coverSrc =
    destination.imageUrl || getDefaultCoverForCategory(destination.category);

  const toggleActivityDone = (act: string) => {
    setActivitiesDone((prev) =>
      prev.includes(act)
        ? prev.filter((item) => item !== act)
        : prev.length < 8
        ? [...prev, act]
        : prev
    );
  };

  const resetForm = () => {
    setEditingReviewId(null);
    setRating(5);
    setTripType('Pasangan');
    setReviewTitle('');
    setComment('');
    setActivitiesDone([]);
    setFormError(null);
  };

  const startEditReview = (review: Review) => {
    setEditingReviewId(review.id);
    setRating(review.rating);
    setTripType(review.tripType);
    setReviewTitle(review.title);
    setComment(review.comment);
    setActivitiesDone(review.activitiesDone ?? []);
    setFormError(null);
    setFormSuccess(null);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequestSignIn();
      return;
    }

    if (reviewTitle.trim().length < 2) {
      setFormError('Judul ulasan minimal 2 karakter.');
      return;
    }
    if (comment.trim().length < 5) {
      setFormError('Isi ulasan minimal 5 karakter.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setFormSuccess(null);

    const payloadInput = {
      destinationId: destination.id,
      destinationTitle: destination.title,
      rating,
      tripType,
      title: reviewTitle,
      comment,
      activitiesDone,
    };

    try {
      if (editingReviewId) {
        const payload = buildReviewPayload(
          payloadInput,
          {
            uid: user.uid,
            displayName: user.displayName,
            photoURL: user.photoURL,
          },
          false
        );
        try {
          await updateDoc(doc(db, 'reviews', editingReviewId), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `reviews/${editingReviewId}`);
        }
        setFormSuccess('Ulasan Anda berhasil diperbarui.');
      } else {
        const payload = buildReviewPayload(
          payloadInput,
          {
            uid: user.uid,
            displayName: user.displayName,
            photoURL: user.photoURL,
          },
          true
        );
        try {
          await addDoc(collection(db, 'reviews'), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'reviews');
        }
        setFormSuccess('Terima kasih! Ulasan Anda telah dipublikasikan.');
      }
      resetForm();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan ulasan.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
    }
  };

  const hasCoords = hasValidDestinationCoords(destination);
  const osmViewUrl = hasCoords
    ? getOpenStreetMapViewUrl(destination.lat, destination.lng)
    : null;
  const osmDirectionsUrl = hasCoords
    ? getOpenStreetMapDirectionsUrl(destination.lat, destination.lng)
    : null;
  const deviceGeoUri = hasCoords
    ? getDeviceNavigationGeoUri(destination.lat, destination.lng, destination.title)
    : null;

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.searchParams.set('dest', destination.id);
    url.hash = '';
    return url.toString();
  }, [destination.id]);

  const currentPageUrl = useMemo(() => {
    if (typeof window === 'undefined') return shareUrl;
    return window.location.href || shareUrl;
  }, [shareUrl]);

  const prefilledShareMessage = `Rekomendasi wisata LokaRaya: ${destination.title} (${destination.city}, ${destination.region}) — estimasi ${formatIdr(destination.estimatedCostIdr)}/hari. Cek detail lokasi, peta, dan tips perjalanan lokalnya di sini:`;

  const fullShareText = `${prefilledShareMessage} ${currentPageUrl}`;
  const whatsappShareText = `Halo! Rekomendasi destinasi wisata *${destination.title}* (${destination.city}, ${destination.region}) di LokaRaya.\nLihat detail, peta, dan rencana perjalanannya di sini: ${currentPageUrl}`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(whatsappShareText)}`;

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(fullShareText);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2500);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleCopyCoordinates = async () => {
    if (!hasCoords) return;
    const coordText = `${destination.lat.toFixed(6)}, ${destination.lng.toFixed(6)}`;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(coordText);
        copied = true;
      }
    } catch {
      // Fallback below
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = coordText;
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
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 2500);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${destination.title} — LokaRaya`,
          text: prefilledShareMessage,
          url: shareUrl,
        });
      } catch {
        // User cancelled share sheet
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-dest-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-4xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden max-h-screen sm:max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Bar */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white sticky top-0 z-10">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 truncate">
              <span className="font-medium text-teal-800">
                {getCategoryLabel(destination.category)}
              </span>
              <span aria-hidden="true"> · </span>
              <span>
                {destination.city}, {destination.region}
              </span>
            </div>
            <h2
              id="modal-dest-title"
              className="text-xl font-bold text-slate-900 truncate"
            >
              {destination.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleCompare && (
              <button
                type="button"
                onClick={() => onToggleCompare(destination.id)}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  isCompared
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                {isCompared ? 'Dibandingkan' : 'Bandingkan'}
              </button>
            )}
            <button
              type="button"
              aria-expanded={shareOpen}
              onClick={() => setShareOpen((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                shareOpen
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              Bagikan
            </button>
            {onToggleSave && (
              <button
                type="button"
                onClick={() => onToggleSave(destination.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  isSaved
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Bookmark
                  className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                {isSaved ? 'Tersimpan' : 'Simpan'}
              </button>
            )}
            <button
              type="button"
              aria-label="Tutup detail"
              onClick={onClose}
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-8">
          {/* Social Media Share Drawer */}
          {shareOpen && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  Bagikan Destinasi ke Media Sosial
                </h3>
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Tutup
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-700 leading-relaxed space-y-1">
                <p>{prefilledShareMessage}</p>
                <p className="font-mono text-[11px] text-teal-800 break-all">
                  {shareUrl}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  Bagikan via WhatsApp
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(
                    prefilledShareMessage
                  )}&url=${encodeURIComponent(shareUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                >
                  X / Twitter
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
                    shareUrl
                  )}&quote=${encodeURIComponent(prefilledShareMessage)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  Facebook
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(
                    shareUrl
                  )}&text=${encodeURIComponent(prefilledShareMessage)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
                >
                  Telegram
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyShare()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  {copiedShare ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      Pesan &amp; Tautan Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Salin Pesan &amp; Tautan
                    </>
                  )}
                </button>
                {typeof navigator !== 'undefined' &&
                  typeof navigator.share === 'function' && (
                    <button
                      type="button"
                      onClick={() => void handleNativeShare()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Bagikan Lainnya
                    </button>
                  )}
              </div>
            </div>
          )}
          {/* Overview Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 aspect-[4/3] lg:aspect-auto lg:min-h-[300px] rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
              {!imgError && coverSrc ? (
                <img
                  src={coverSrc}
                  alt={destination.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-200 to-teal-50 flex flex-col items-center justify-center p-6 text-slate-600">
                  <MapPin className="w-8 h-8 text-teal-700 mb-2" aria-hidden="true" />
                  <span className="text-sm font-medium">{destination.title}</span>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 flex flex-col justify-between gap-4 border border-slate-200 rounded-xl p-5 bg-slate-50/50">
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="text-xs text-slate-500">Estimasi Budget Harian</span>
                    <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
                      <span className="font-mono text-xl sm:text-2xl font-semibold text-slate-900">
                        {formatIdr(destination.estimatedCostIdr)}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-teal-800">
                      {getBudgetLabel(destination.budgetTier)}
                    </span>
                  </div>
                  <div>
                    <label
                      htmlFor={`duration-detail-${destination.id}`}
                      className="block text-xs font-medium text-slate-500"
                    >
                      Durasi (Hari)
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        id={`duration-detail-${destination.id}`}
                        type="number"
                        readOnly
                        aria-label="Durasi (Hari) yang disarankan"
                        value={destination.estimatedDurationDays || 1}
                        className="w-16 px-2.5 py-1.5 font-mono text-base font-semibold text-center text-teal-900 bg-white border border-slate-200 rounded-lg focus:outline-none tabular-nums cursor-default"
                      />
                      <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                        Hari disarankan
                      </span>
                    </div>
                    <span className="mt-1 block text-xs text-slate-500">
                      Waktu ideal eksplorasi
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 space-y-2.5 text-sm text-slate-700">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{destination.address}</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{destination.openHours}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {hasCoords ? (
                      <>
                        <span className="text-xs font-mono text-slate-500 tabular-nums truncate">
                          Koordinat: {destination.lat.toFixed(5)}, {destination.lng.toFixed(5)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyCoordinates()}
                          aria-label="Salin koordinat lokasi"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {copiedCoords ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                              <span className="text-emerald-800">Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" aria-hidden="true" />
                              <span>Salin Koordinat</span>
                            </>
                          )}
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1">
                        Koordinat peta belum dilengkapi oleh admin.
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200">
                  <span className="text-xs font-medium text-slate-500 block mb-1">
                    Preferensi Kegiatan
                  </span>
                  <p className="text-sm font-medium text-slate-800">
                    {destination.activities.join(' · ')}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 pt-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!hasCoords}
                    onClick={() => {
                      onFocusMap(destination);
                      onClose();
                    }}
                    className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Tampilkan di Peta
                  </button>
                  {osmDirectionsUrl && (
                    <a
                      href={osmDirectionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Petunjuk Arah
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                  {osmViewUrl && (
                    <a
                      href={osmViewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      OpenStreetMap
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                  {deviceGeoUri && (
                    <a
                      href={deviceGeoUri}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap sm:hidden"
                    >
                      Aplikasi Peta
                    </a>
                  )}
                </div>

                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Bagikan via WhatsApp
                  <ExternalLink className="w-3 h-3 shrink-0 opacity-85" aria-hidden="true" />
                </a>

                {/* Add to My Itinerary */}
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Tambah ke Itinerary Saya
                    </span>
                    {assignedDayNumbers.length > 0 && (
                      <span className="text-[11px] font-medium text-teal-800 inline-flex items-center gap-1">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        Hari {assignedDayNumbers.join(', ')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Pilih hari itinerary"
                      value={selectedDayId}
                      onChange={(e) => setSelectedDayId(e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-teal-700"
                    >
                      {itineraryDays.map((day) => (
                        <option key={day.id} value={day.id}>
                          Hari {day.dayNumber}: {day.title}
                        </option>
                      ))}
                      <option value="new-day">+ Buat Hari Baru</option>
                    </select>
                    <button
                      type="button"
                      disabled={addingItinerary}
                      onClick={() => void handleQuickAddItinerary()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      {addingItinerary ? 'Menyimpan...' : 'Tambahkan'}
                    </button>
                  </div>
                  {itineraryFeedback && (
                    <p className="text-[11px] text-teal-800 font-medium">
                      {itineraryFeedback}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Description & Visit Tips */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-slate-200 pt-6">
            <div className="md:col-span-2 space-y-2">
              <h3 className="text-base font-semibold text-slate-900">
                Tentang Destinasi
              </h3>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {destination.description}
              </p>
            </div>
            <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Catatan Kurator
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {destination.visitTips || 'Datang lebih pagi untuk pencahayaan terbaik dan suasana yang lebih tenang.'}
              </p>
            </div>
          </div>

          {/* Mini Location Map Preview */}
          <div className="border-t border-slate-200 pt-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-teal-700" aria-hidden="true" />
                Lokasi di Peta OpenStreetMap
              </h3>
              {hasCoords && osmViewUrl && (
                <a
                  href={osmViewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:underline"
                >
                  Buka Peta Penuh
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
            {hasCoords ? (
              <Suspense
                fallback={
                  <div className="h-[220px] w-full rounded-xl border border-slate-200 bg-slate-100 animate-pulse flex items-center justify-center text-xs text-slate-500">
                    Memuat pratinjau peta...
                  </div>
                }
              >
                <LazyLokaRayaMap
                  destinations={[destination]}
                  selectedDestinationId={destination.id}
                  enableClustering={false}
                  showUserLocationButton={false}
                  heightClass="h-[220px]"
                />
              </Suspense>
            ) : (
              <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-4 py-5 text-center text-xs text-amber-900">
                Pratinjau peta belum tersedia karena koordinat lokasi destinasi ini belum diisi.
              </div>
            )}
          </div>

          {/* 3-Day Weather Forecast (Open-Meteo Open-Source Weather API) */}
          <div className="border-t border-slate-200 pt-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <CloudSun className="w-4 h-4 text-teal-700" aria-hidden="true" />
                  Prakiraan Cuaca 3 Hari ke Depan
                </h3>
                <p className="text-xs text-slate-500">
                  Data prakiraan cuaca langsung untuk {destination.city} guna membantu merencanakan waktu kunjungan
                </p>
              </div>
              <div className="flex items-center gap-2.5 self-start sm:self-auto">
                <span className="text-[11px] text-slate-500">
                  Sumber: Open-Meteo{weatherPreview?.timezoneLabel ? ` (${weatherPreview.timezoneLabel})` : ''}
                </span>
                {hasCoords && (
                  <button
                    type="button"
                    disabled={weatherLoading}
                    onClick={() => void loadWeatherForecast(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${weatherLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Perbarui
                  </button>
                )}
              </div>
            </div>

            {weatherLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-36 rounded-xl bg-slate-100 border border-slate-200 animate-pulse"
                  />
                ))}
              </div>
            ) : weatherError ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-amber-900">{weatherError}</p>
                {hasCoords && (
                  <button
                    type="button"
                    onClick={() => void loadWeatherForecast(true)}
                    className="px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Muat Ulang Cuaca
                  </button>
                )}
              </div>
            ) : weatherPreview ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {weatherPreview.days.map((day) => (
                    <div
                      key={day.isoDate}
                      className="border border-slate-200 rounded-xl p-4 bg-white space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-900">
                            {day.dayLabel}
                          </p>
                          <p className="text-xs text-slate-500">{day.dateLabel}</p>
                        </div>
                        {renderWeatherIcon(day.condition)}
                      </div>

                      <div>
                        <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                          {day.tempMinC}° – {day.tempMaxC}°C
                        </div>
                        <p className="text-xs font-medium text-teal-800">
                          {day.conditionLabel}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs text-slate-600 tabular-nums">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1">
                            <Droplets className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                            Peluang Hujan
                          </span>
                          <span className="font-mono font-medium text-slate-900">
                            {day.rainChancePct}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1">
                            <Wind className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                            Angin{day.humidityPct !== null ? ' / Lembap' : ''}
                          </span>
                          <span className="font-mono font-medium text-slate-900">
                            {day.windKmh} km/j
                            {day.humidityPct !== null ? ` · ${day.humidityPct}%` : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 pt-0.5">
                          Ideal: <span className="font-medium text-slate-800">{day.bestWindow}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <p className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <span className="font-semibold text-slate-900">Saran Waktu Kunjungan: </span>
                  {weatherPreview.timingAdvice}
                </p>
              </div>
            ) : null}
          </div>

          {/* Customizable Packing Checklist (Checklist Perlengkapan) */}
          <div className="border-t border-slate-200 pt-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Backpack className="w-4 h-4 text-teal-700" aria-hidden="true" />
                  Checklist Perlengkapan
                </h3>
                <p className="text-xs text-slate-500">
                  Sesuaikan dan centang barang bawaan sebelum berangkat ke {destination.title}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <span className="font-mono text-xs font-semibold text-teal-900 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-md tabular-nums">
                  {checklistCheckedCount} / {checklistItems.length} siap ({checklistProgressPct}%)
                </span>
                <button
                  type="button"
                  onClick={handleResetChecklistDefaults}
                  disabled={checklistSaving}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset Bawaan
                </button>
              </div>
            </div>

            {/* Progress bar & sync status */}
            <div className="space-y-1.5">
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
                <div
                  className="h-full bg-teal-700 transition-all duration-300 rounded-full"
                  style={{width: `${checklistProgressPct}%`}}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                {user && user.emailVerified ? (
                  <span className="text-slate-500">
                    {checklistSaving
                      ? 'Menyimpan perubahan ke Firestore...'
                      : checklistSavedHint
                      ? 'Tersimpan otomatis di akun Anda.'
                      : 'Tersinkronisasi otomatis ke akun Google Anda.'}
                  </span>
                ) : (
                  <span className="text-slate-500 flex flex-wrap items-center gap-1.5">
                    Tersimpan lokal di perangkat ini.
                    <button
                      type="button"
                      onClick={onRequestSignIn}
                      className="font-semibold text-teal-800 hover:underline cursor-pointer"
                    >
                      Masuk Google untuk simpan otomatis di Firestore
                    </button>
                  </span>
                )}
                <span className="font-mono text-slate-400 tabular-nums">
                  Maks. {checklistItems.length}/40 item
                </span>
              </div>
            </div>

            {checklistError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {checklistError}
              </p>
            )}

            {checklistLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="h-10 rounded-lg bg-slate-100 border border-slate-200 animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {checklistItems.length === 0 ? (
                  <div className="text-center py-6 border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                    Belum ada perlengkapan di daftar ini. Tambahkan barang bawaan di bawah atau klik Reset Bawaan.
                  </div>
                ) : (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {checklistItems.map((item) => (
                      <li
                        key={item.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors ${
                          item.checked
                            ? 'bg-teal-50/60 border-teal-200'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={item.checked}
                            onChange={() => handleToggleChecklistItem(item.id)}
                            className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700 shrink-0 cursor-pointer accent-teal-700"
                          />
                          <span
                            className={`text-xs sm:text-sm truncate ${
                              item.checked
                                ? 'line-through text-slate-400'
                                : 'text-slate-800 font-medium'
                            }`}
                            title={item.label}
                          >
                            {item.label}
                          </span>
                          {item.isCustom && (
                            <span className="text-[10px] font-medium text-teal-800 bg-teal-100/70 px-1.5 py-0.5 rounded shrink-0">
                              Kustom
                            </span>
                          )}
                        </label>
                        <button
                          type="button"
                          aria-label={`Hapus ${item.label}`}
                          onClick={() => handleDeleteChecklistItem(item.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <form
                  onSubmit={handleAddChecklistItem}
                  className="flex flex-col sm:flex-row gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={newChecklistLabel}
                    maxLength={80}
                    disabled={checklistItems.length >= 40}
                    onChange={(e) => setNewChecklistLabel(e.target.value)}
                    placeholder={
                      checklistItems.length >= 40
                        ? 'Batas maksimal 40 perlengkapan tercapai'
                        : 'Tambah perlengkapan lain (misal: Kamera aksi, Obat mabuk perjalanan)...'
                    }
                    className="flex-1 min-w-0 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700 disabled:bg-slate-50"
                  />
                  <button
                    type="submit"
                    disabled={
                      !newChecklistLabel.trim() ||
                      checklistItems.length >= 40 ||
                      checklistSaving
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Tambah Barang
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Gemini AI: Local Travel Tips */}
          <div className="border-t border-slate-200 pt-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-teal-700" aria-hidden="true" />
                  Tips Perjalanan Lokal (Local Travel Tips)
                </h3>
                <p className="text-xs text-slate-500">
                  Waktu terbaik berkunjung, etika adat setempat, dan saran praktis spesifik lokasi ini
                </p>
              </div>
              <button
                type="button"
                disabled={tipsLoading}
                onClick={() => void fetchLocalTips(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${tipsLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {tipsLoading ? 'Menyusun Tips...' : 'Perbarui Tips'}
              </button>
            </div>

            {tipsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-36 rounded-xl bg-slate-100 border border-slate-200 animate-pulse"
                  />
                ))}
              </div>
            ) : tipsError ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-amber-900">{tipsError}</p>
                <button
                  type="button"
                  onClick={() => void fetchLocalTips(true)}
                  className="px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Coba Lagi
                </button>
              </div>
            ) : tips ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-teal-800">
                      <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Waktu Terbaik Berkunjung
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {tips.bestTimeToVisit}
                    </p>
                  </div>

                  <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-teal-800">
                      <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Adat &amp; Etika Lokal
                    </div>
                    <ul className="space-y-1.5 text-sm text-slate-700">
                      {tips.localCustoms.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-teal-700 font-semibold">·</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-teal-800">
                      <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Tips Praktis Lapangan
                    </div>
                    <ul className="space-y-1.5 text-sm text-slate-700">
                      {tips.practicalTips.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-teal-700 font-semibold">·</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {tips.hiddenGemNote && (
                  <div className="bg-teal-50/60 border border-teal-200 rounded-xl px-4 py-3 text-sm text-slate-800">
                    <span className="font-semibold text-teal-900">Pengalaman Lokal: </span>
                    {tips.hiddenGemNote}
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {/* Reviews Section */}
          <div className="border-t border-slate-200 pt-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Ulasan Pengunjung
                </h3>
                <p className="text-sm text-slate-500">
                  Pengalaman langsung wisatawan yang telah berkunjung
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setTripFilter('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                    tripFilter === 'all'
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua ({destinationReviews.length})
                </button>
                {TRIP_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTripFilter(t)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                      tripFilter === t
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Rating Summary & Write Review Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Rating Breakdown */}
              <div className="lg:col-span-4 border border-slate-200 rounded-xl p-5 space-y-4 bg-slate-50/40 h-fit">
                <div className="flex items-baseline gap-3 tabular-nums">
                  <span className="font-mono text-4xl font-semibold text-slate-900">
                    {stats.count > 0 ? stats.avg.toFixed(1) : '—'}
                  </span>
                  <div className="text-xs text-slate-600">
                    <div className="font-semibold text-slate-900">
                      dari 5.0 bintang
                    </div>
                    <div>{stats.count} ulasan terverifikasi</div>
                  </div>
                </div>

                <div className="space-y-2">
                  {[5, 4, 3, 2, 1].map((starVal) => {
                    const count = stats.breakdown[starVal - 1];
                    const pct = stats.count > 0 ? (count / stats.count) * 100 : 0;
                    return (
                      <div
                        key={starVal}
                        className="flex items-center gap-2 text-xs text-slate-600 tabular-nums"
                      >
                        <span className="w-4 font-mono">{starVal}</span>
                        <Star className="w-3 h-3 fill-amber-500 text-amber-500 shrink-0" aria-hidden="true" />
                        <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-500 rounded-full"
                            style={{width: `${pct}%`}}
                          />
                        </div>
                        <span className="w-6 text-right font-mono text-slate-500">
                          {count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Write / Edit Review Form */}
              <div className="lg:col-span-8 border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900">
                    {editingReviewId ? 'Edit Ulasan Anda' : 'Tulis Ulasan Anda'}
                  </h4>
                  {editingReviewId && (
                    <button
                      type="button"
                      onClick={resetForm}
                      className="text-xs text-slate-500 hover:text-slate-900 underline cursor-pointer"
                    >
                      Batal Edit
                    </button>
                  )}
                </div>

                {!user ? (
                  <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <p className="text-sm text-slate-600">
                      Masuk dengan akun Google untuk membagikan ulasan dan rating perjalanan Anda.
                    </p>
                    <button
                      type="button"
                      onClick={onRequestSignIn}
                      className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Masuk untuk Mengulas
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitReview} className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <span className="text-xs font-medium text-slate-600 block mb-1">
                          Rating Pengalaman
                        </span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((starVal) => (
                            <button
                              key={starVal}
                              type="button"
                              aria-label={`Beri ${starVal} bintang`}
                              onClick={() => setRating(starVal)}
                              className="p-1 cursor-pointer"
                            >
                              <Star
                                className={`w-5 h-5 ${
                                  starVal <= rating
                                    ? 'fill-amber-500 text-amber-500'
                                    : 'text-slate-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="text-xs font-medium text-slate-600 block mb-1">
                          Tipe Perjalanan
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {TRIP_TYPES.map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setTripType(t)}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                                tripType === t
                                  ? 'bg-teal-700 border-teal-700 text-white'
                                  : 'bg-white border-slate-200 text-slate-600'
                              }`}
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="review-title-input"
                        className="text-xs font-medium text-slate-700 block mb-1"
                      >
                        Judul Singkat Ulasan
                      </label>
                      <input
                        id="review-title-input"
                        type="text"
                        required
                        maxLength={120}
                        value={reviewTitle}
                        onChange={(e) => setReviewTitle(e.target.value)}
                        placeholder="Misal: Pemandangan matahari terbit luar biasa"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="review-comment-input"
                        className="text-xs font-medium text-slate-700 block mb-1"
                      >
                        Cerita &amp; Rekomendasi Anda
                      </label>
                      <textarea
                        id="review-comment-input"
                        rows={3}
                        required
                        maxLength={1500}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Bagikan pengalaman akses jalan, harga tiket, kuliner sekitar, atau waktu terbaik berkunjung..."
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                      />
                    </div>

                    <div>
                      <span className="text-xs font-medium text-slate-700 block mb-1.5">
                        Aktivitas yang Dilakukan (opsional)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {ACTIVITY_OPTIONS.map((act) => {
                          const selected = activitiesDone.includes(act);
                          return (
                            <button
                              key={act}
                              type="button"
                              onClick={() => toggleActivityDone(act)}
                              className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-teal-50 border-teal-700 text-teal-800 font-medium'
                                  : 'bg-slate-50 border-slate-200 text-slate-600'
                              }`}
                            >
                              {act}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {formError && (
                      <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                        {formError}
                      </p>
                    )}
                    {formSuccess && (
                      <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                        {formSuccess}
                      </p>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                      >
                        {submitting
                          ? 'Menyimpan...'
                          : editingReviewId
                          ? 'Simpan Perubahan'
                          : 'Kirim Ulasan'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            {/* Review List */}
            {filteredReviews.length === 0 ? (
              <div className="text-center py-8 border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
                Belum ada ulasan untuk filter ini. Jadilah yang pertama menulis ulasan!
              </div>
            ) : (
              <div className="space-y-4">
                {filteredReviews.map((rev) => {
                  const canEdit = user && rev.authorId === user.uid;
                  const canDelete = user && (rev.authorId === user.uid || isAdmin);
                  return (
                    <article
                      key={rev.id}
                      className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-semibold text-slate-900">
                              {rev.authorName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{rev.tripType}</span>
                            {rev.createdAt?.toDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {rev.createdAt
                                    .toDate()
                                    .toLocaleDateString('id-ID', {
                                      day: 'numeric',
                                      month: 'short',
                                      year: 'numeric',
                                    })}
                                </span>
                              </>
                            )}
                          </div>
                          <h5 className="text-sm font-semibold text-slate-900">
                            {rev.title}
                          </h5>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 tabular-nums">
                            <Star
                              className="w-3.5 h-3.5 fill-amber-500 text-amber-500"
                              aria-hidden="true"
                            />
                            {rev.rating.toFixed(1)}
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              aria-label="Edit ulasan"
                              onClick={() => startEditReview(rev)}
                              className="p-1.5 text-slate-400 hover:text-teal-700 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              aria-label="Hapus ulasan"
                              onClick={() => void handleDeleteReview(rev.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="text-sm text-slate-700 leading-relaxed">
                        {rev.comment}
                      </p>

                      {rev.activitiesDone && rev.activitiesDone.length > 0 && (
                        <p className="text-xs text-slate-500">
                          Aktivitas: {rev.activitiesDone.join(' · ')}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
