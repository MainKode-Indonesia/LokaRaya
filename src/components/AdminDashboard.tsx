import React, {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {useMapsLibrary} from '@vis.gl/react-google-maps';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Download,
  FileSpreadsheet,
  Layers,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Plus,
  PlusCircle,
  Search,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import {
  ADMIN_ROOT_EMAIL,
  buildDestinationPayload,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {getGoogleMapsApiKey, useAutocompleteSuggestions} from '../lib/maps';
import {
  ACTIVITY_OPTIONS,
  BUDGET_OPTIONS,
  CATEGORY_OPTIONS,
  CURATED_COVER_IMAGES,
  formatIdr,
  getBudgetLabel,
  getCategoryLabel,
  getDefaultCoverForCategory,
  type BudgetTier,
  type Destination,
  type DestinationInput,
  type DestinationStatus,
  type HolidayCategory,
  type LivePlaceResult,
  type Review,
} from '../types/travel';
import {ExploreMap} from './ExploreMap';
import {PlacesDiscoveryPanel} from './PlacesDiscoveryPanel';

export interface AdminSession {
  token: string;
  username: string;
}

interface AdminDashboardProps {
  user: User | null;
  isFirestoreAdmin: boolean;
  adminSession: AdminSession | null;
  onAdminLoginSuccess: (session: AdminSession) => void;
  onAdminLogout: () => void;
  destinations: Destination[];
  reviews: Review[];
  prefillPlace?: LivePlaceResult | null;
  onClearPrefill?: () => void;
  onRequestSignIn: () => void;
}

const EMPTY_FORM: DestinationInput = {
  title: '',
  city: '',
  region: '',
  address: '',
  placeId: '',
  category: 'pantai',
  budgetTier: 'hemat',
  estimatedCostIdr: 200000,
  estimatedDurationDays: 1,
  activities: ['Fotografi'],
  description: '',
  visitTips: '',
  openHours: '07:00 – 18:00 WIB',
  imageUrl: CURATED_COVER_IMAGES[0].url,
  lat: -7.7956,
  lng: 110.3695,
  status: 'active',
};

const AdminPlacesAutocomplete: React.FC<{
  onApplyPlace: (data: {
    title: string;
    address: string;
    city: string;
    region: string;
    placeId: string;
    lat: number;
    lng: number;
  }) => void;
  onError: (msg: string) => void;
}> = ({onApplyPlace, onError}) => {
  const placesLib = useMapsLibrary('places');
  const [placeSearchInput, setPlaceSearchInput] = useState('');
  const {suggestions, isLoading: suggestionsLoading, resetSession} =
    useAutocompleteSuggestions(placeSearchInput, {
      language: 'id',
      region: 'id',
    });

  const handleSelectSuggestion = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    if (!placesLib || !suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'addressComponents',
        ],
      });

      let city = '';
      let region = '';
      place.addressComponents?.forEach((comp) => {
        if (
          comp.types.includes('administrative_area_level_2') ||
          comp.types.includes('locality')
        ) {
          city = comp.longText ?? city;
        }
        if (comp.types.includes('administrative_area_level_1')) {
          region = comp.longText ?? region;
        }
      });

      onApplyPlace({
        title: place.displayName ?? '',
        address: place.formattedAddress ?? '',
        city,
        region,
        placeId: place.id ?? '',
        lat: place.location ? place.location.lat() : -7.7956,
        lng: place.location ? place.location.lng() : 110.3695,
      });
      setPlaceSearchInput('');
      resetSession();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      onError('Gagal mengambil detail lokasi dari Google Places.');
    }
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
      <label
        htmlFor="admin-places-autocomplete"
        className="text-xs font-semibold text-slate-900 block"
      >
        Isi Otomatis dari Google Places (Opsional)
      </label>
      <p className="text-xs text-slate-600">
        Ketik nama tempat wisata untuk mengisi alamat, Place ID, dan koordinat GPS secara akurat.
      </p>
      <div className="relative">
        <Search
          className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          id="admin-places-autocomplete"
          type="text"
          value={placeSearchInput}
          onChange={(e) => setPlaceSearchInput(e.target.value)}
          placeholder="Cari lokasi di Google Maps (mis. Taman Nasional Komodo)..."
          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
        />
        {suggestionsLoading && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
            Mencari...
          </span>
        )}
        {suggestions.length > 0 && (
          <ul className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto divide-y divide-slate-100">
            {suggestions.map((s, idx) => (
              <li key={s.placePrediction?.placeId ?? idx}>
                <button
                  type="button"
                  onClick={() => void handleSelectSuggestion(s)}
                  className="w-full text-left px-3.5 py-2.5 text-sm hover:bg-teal-50 transition-colors cursor-pointer"
                >
                  {s.placePrediction?.text.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  isFirestoreAdmin,
  adminSession,
  onAdminLoginSuccess,
  onAdminLogout,
  destinations,
  reviews,
  prefillPlace,
  onClearPrefill,
  onRequestSignIn,
}) => {
  const hasMapsKey = Boolean(getGoogleMapsApiKey());
  const [activeTab, setActiveTab] = useState<
    'destinations' | 'form' | 'import-bulk' | 'places-panel' | 'reviews'
  >('destinations');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<DestinationInput>(EMPTY_FORM);
  const [searchTable, setSearchTable] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DestinationStatus>('all');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{type: 'ok' | 'err'; text: string} | null>(
    null
  );

  // Bulk import state
  const [bulkText, setBulkText] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkResultMsg, setBulkResultMsg] = useState<string | null>(null);

  const sampleBulkData = `Pantai Pink Lombok, Lombok Timur, Nusa Tenggara Barat, pantai, hemat, 200000, Pantai pasir merah muda eksotis dengan air jernih., Desa Sekaroh
Air Terjun Tiu Kelep, Lombok Utara, Nusa Tenggara Barat, petualangan, hemat, 150000, Air terjun megah di kaki Gunung Rinjani., Senaru Bayan
Desa Adat Sade, Lombok Tengah, Nusa Tenggara Barat, budaya, hemat, 100000, Desa tradisional suku Sasak dengan arsitektur unik rumah bale., Rembitan Pujut
Kawasan Kuliner Selong Belanak, Lombok Tengah, Nusa Tenggara Barat, kuliner, menengah, 350000, Sentra kuliner hidangan laut segar tepi pantai., Selong Belanak`;

  const parsedBulkRows = useMemo(() => {
    if (!bulkText.trim()) return [];
    const lines = bulkText.split('\n').filter((l) => l.trim().length > 0);
    return lines.map((line) => {
      const cols = line.includes('\t') ? line.split('\t') : line.split(',');
      const title = (cols[0] ?? '').trim();
      const city = (cols[1] ?? '').trim();
      const region = (cols[2] ?? '').trim();
      const catRaw = (cols[3] ?? 'pantai').trim().toLowerCase();
      const budgetRaw = (cols[4] ?? 'hemat').trim().toLowerCase();
      const costRaw = Number((cols[5] ?? '200000').replace(/[^0-9]/g, '')) || 200000;
      const desc = (cols[6] ?? 'Destinasi wisata pilihan kurator LokaRaya.').trim();
      const addr = (cols[7] ?? `${city}, ${region}`).trim();

      const category = ['pantai', 'pegunungan', 'budaya', 'kuliner', 'keluarga', 'petualangan'].includes(catRaw)
        ? (catRaw as HolidayCategory)
        : 'pantai';
      const budgetTier = ['hemat', 'menengah', 'eksklusif'].includes(budgetRaw)
        ? (budgetRaw as BudgetTier)
        : 'hemat';

      return {
        title: title || 'Destinasi Baru',
        city: city || 'Lombok / Bali',
        region: region || 'Nusantara',
        address: addr,
        category,
        budgetTier,
        estimatedCostIdr: costRaw,
        estimatedDurationDays: 1,
        activities: ['Fotografi', 'Eksplorasi Alam'],
        description: desc,
        visitTips: 'Datang pagi hari untuk pencahayaan terbaik.',
        openHours: '08:00 – 17:00 WITA',
        imageUrl: CURATED_COVER_IMAGES[0].url,
        lat: -8.4095 + (Math.random() - 0.5) * 0.4,
        lng: 115.1889 + (Math.random() - 0.5) * 0.4,
        status: 'active' as DestinationStatus,
      };
    });
  }, [bulkText]);

  const handleRunBulkImport = async () => {
    if (!user || !isFirestoreAdmin || !adminSession) {
      setFeedback({
        type: 'err',
        text: `Hubungkan akun Google pemilik (${ADMIN_ROOT_EMAIL}) terlebih dahulu untuk melakukan impor massal.`,
      });
      return;
    }
    if (parsedBulkRows.length === 0) return;

    setBulkImporting(true);
    setBulkResultMsg(null);
    try {
      let count = 0;
      for (const row of parsedBulkRows) {
        const payload = buildDestinationPayload(row, user.uid, true);
        await addDoc(collection(db, 'destinations'), payload);
        count += 1;
      }
      setBulkResultMsg(`Berhasil mengimpor ${count} destinasi baru ke Firestore!`);
      setBulkText('');
      setFeedback({type: 'ok', text: `Berhasil mengimpor ${count} destinasi secara massal.`});
      setActiveTab('destinations');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'destinations/bulk');
    } finally {
      setBulkImporting(false);
    }
  };

  // Admin username/password auth state
  const [statusLoading, setStatusLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (adminSession) {
      setStatusLoading(false);
      return;
    }
    let cancelled = false;
    setStatusLoading(true);
    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data: {setupRequired?: boolean}) => {
        if (!cancelled) {
          setSetupRequired(Boolean(data.setupRequired));
          setStatusLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatusLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [adminSession]);

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const trimmedUser = loginUsername.trim();
    if (trimmedUser.length < 3) {
      setAuthError('Username admin minimal 3 karakter.');
      return;
    }
    if (setupRequired && loginPassword.length < 8) {
      setAuthError('Kata sandi admin minimal 8 karakter.');
      return;
    }
    if (setupRequired && loginPassword !== confirmPassword) {
      setAuthError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const endpoint = setupRequired ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          username: trimmedUser,
          password: loginPassword,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.username) {
        throw new Error(data.error || 'Gagal masuk ke dashboard admin.');
      }
      setLoginPassword('');
      setConfirmPassword('');
      setSetupRequired(false);
      onAdminLoginSuccess({token: data.token, username: data.username});
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Terjadi kesalahan autentikasi.'
      );
    } finally {
      setAuthSubmitting(false);
    }
  };

  useEffect(() => {
    if (prefillPlace) {
      const addressParts = prefillPlace.formattedAddress
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const cityGuess =
        addressParts.length >= 2 ? addressParts[addressParts.length - 3] || addressParts[0] : 'Indonesia';
      const regionGuess =
        addressParts.length >= 2 ? addressParts[addressParts.length - 2] || 'Nusantara' : 'Nusantara';

      setEditingId(null);
      setFormState({
        ...EMPTY_FORM,
        title: prefillPlace.displayName.slice(0, 120),
        address: prefillPlace.formattedAddress.slice(0, 240) || prefillPlace.displayName,
        city: cityGuess.slice(0, 80),
        region: regionGuess.slice(0, 80),
        placeId: prefillPlace.placeId,
        lat: prefillPlace.lat,
        lng: prefillPlace.lng,
        description: `Destinasi wisata pilihan di ${cityGuess} dengan akses terverifikasi melalui peta LokaRaya.`,
        imageUrl: prefillPlace.photoUrl || getDefaultCoverForCategory('pantai'),
      });
      setActiveTab('form');
      onClearPrefill?.();
    }
  }, [prefillPlace, onClearPrefill]);

  const kpiStats = useMemo(() => {
    const totalDest = destinations.length;
    const activeDest = destinations.filter((d) => d.status === 'active').length;
    const draftDest = totalDest - activeDest;
    const totalReviews = reviews.length;
    const avgRating =
      totalReviews > 0
        ? reviews.reduce((acc, r) => acc + r.rating, 0) / totalReviews
        : 0;
    return {totalDest, activeDest, draftDest, totalReviews, avgRating};
  }, [destinations, reviews]);

  const filteredDestinations = useMemo(() => {
    const q = searchTable.trim().toLowerCase();
    return destinations.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.city.toLowerCase().includes(q) ||
        d.region.toLowerCase().includes(q)
      );
    });
  }, [destinations, searchTable, statusFilter]);

  // Pagination state for destinations table
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTable, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredDestinations.length / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedDestinations = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return filteredDestinations.slice(startIndex, startIndex + pageSize);
  }, [filteredDestinations, currentPage, pageSize]);

  const handleToggleActivity = (act: string) => {
    setFormState((prev) => {
      const exists = prev.activities.includes(act);
      if (exists) {
        return {
          ...prev,
          activities:
            prev.activities.length > 1
              ? prev.activities.filter((item) => item !== act)
              : prev.activities,
        };
      }
      if (prev.activities.length >= 8) return prev;
      return {...prev, activities: [...prev.activities, act]};
    });
  };

  const handleStartNew = () => {
    setEditingId(null);
    setFormState(EMPTY_FORM);
    setFeedback(null);
    setActiveTab('form');
  };

  const handleStartEdit = (dest: Destination) => {
    setEditingId(dest.id);
    setFormState({
      title: dest.title,
      city: dest.city,
      region: dest.region,
      address: dest.address,
      placeId: dest.placeId ?? '',
      category: dest.category,
      budgetTier: dest.budgetTier,
      estimatedCostIdr: dest.estimatedCostIdr,
      estimatedDurationDays: dest.estimatedDurationDays || 1,
      activities: dest.activities,
      description: dest.description,
      visitTips: dest.visitTips,
      openHours: dest.openHours,
      imageUrl: dest.imageUrl,
      lat: dest.lat,
      lng: dest.lng,
      status: dest.status,
    });
    setFeedback(null);
    setActiveTab('form');
  };

  const handleExportCsv = () => {
    if (destinations.length === 0) return;
    const headers = [
      'ID',
      'Title',
      'City',
      'Region',
      'Category',
      'BudgetTier',
      'EstimatedCostIdr',
      'EstimatedDurationDays',
      'Address',
      'Status',
    ];
    const rows = destinations.map((d) => [
      d.id,
      `"${d.title.replace(/"/g, '""')}"`,
      `"${d.city.replace(/"/g, '""')}"`,
      `"${d.region.replace(/"/g, '""')}"`,
      d.category,
      d.budgetTier,
      d.estimatedCostIdr,
      d.estimatedDurationDays || 1,
      `"${d.address.replace(/"/g, '""')}"`,
      d.status,
    ]);
    const csvContent = [
      headers.join(','),
      ...rows.map((r) => r.join(',')),
    ].join('\n');
    const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lokaraya_destinations_backup_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setFeedback({
      type: 'ok',
      text: `Berhasil mengekspor ${destinations.length} destinasi ke file CSV.`,
    });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isFirestoreAdmin || !adminSession) {
      setFeedback({
        type: 'err',
        text: `Hubungkan akun Google pemilik (${ADMIN_ROOT_EMAIL}) terlebih dahulu untuk menyimpan perubahan katalog.`,
      });
      return;
    }

    setSaving(true);
    setFeedback(null);

    try {
      if (editingId) {
        const payload = buildDestinationPayload(formState, user.uid, false);
        await updateDoc(doc(db, 'destinations', editingId), payload);
        setFeedback({type: 'ok', text: 'Destinasi berhasil diperbarui.'});
      } else {
        const payload = buildDestinationPayload(formState, user.uid, true);
        await addDoc(collection(db, 'destinations'), payload);
        setFeedback({type: 'ok', text: 'Destinasi baru berhasil ditambahkan ke katalog.'});
        setFormState(EMPTY_FORM);
      }
      setActiveTab('destinations');
    } catch (err) {
      handleFirestoreError(
        err,
        editingId ? OperationType.UPDATE : OperationType.CREATE,
        editingId ? `destinations/${editingId}` : 'destinations'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (dest: Destination) => {
    if (!adminSession || !user || !isFirestoreAdmin) {
      setFeedback({
        type: 'err',
        text: `Hubungkan akun Google pemilik (${ADMIN_ROOT_EMAIL}) terlebih dahulu untuk mengubah status.`,
      });
      return;
    }
    const nextStatus: DestinationStatus = dest.status === 'active' ? 'draft' : 'active';
    const payload = buildDestinationPayload(
      {
        title: dest.title,
        city: dest.city,
        region: dest.region,
        address: dest.address,
        placeId: dest.placeId ?? '',
        category: dest.category,
        budgetTier: dest.budgetTier,
        estimatedCostIdr: dest.estimatedCostIdr,
        activities: dest.activities,
        description: dest.description,
        visitTips: dest.visitTips,
        openHours: dest.openHours,
        imageUrl: dest.imageUrl,
        lat: dest.lat,
        lng: dest.lng,
        status: nextStatus,
      },
      user.uid,
      false
    );
    try {
      await updateDoc(doc(db, 'destinations', dest.id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `destinations/${dest.id}`);
    }
  };

  const handleDeleteDestination = async (destId: string) => {
    if (!adminSession || !user || !isFirestoreAdmin) {
      setFeedback({
        type: 'err',
        text: `Hubungkan akun Google pemilik (${ADMIN_ROOT_EMAIL}) terlebih dahulu untuk menghapus destinasi.`,
      });
      return;
    }
    try {
      await deleteDoc(doc(db, 'destinations', destId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `destinations/${destId}`);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!adminSession || !user || !isFirestoreAdmin) {
      setFeedback({
        type: 'err',
        text: `Hubungkan akun Google pemilik (${ADMIN_ROOT_EMAIL}) terlebih dahulu untuk memoderasi ulasan.`,
      });
      return;
    }
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
    }
  };

  if (!adminSession) {
    return (
      <section className="max-w-md mx-auto my-8 bg-white border border-slate-200 rounded-2xl p-7 space-y-5">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center mx-auto">
            {setupRequired ? (
              <KeyRound className="w-6 h-6" aria-hidden="true" />
            ) : (
              <Lock className="w-6 h-6" aria-hidden="true" />
            )}
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            {setupRequired
              ? 'Pengaturan Awal Akun Admin'
              : 'Masuk Dashboard Admin'}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {setupRequired
              ? 'Buat username dan kata sandi admin pertama kali untuk mengunci akses pengelolaan katalog destinasi.'
              : 'Akses terbatas khusus pengelola. Masukkan username dan kata sandi admin Anda.'}
          </p>
        </div>

        {statusLoading ? (
          <div className="h-36 rounded-xl bg-slate-100 animate-pulse" />
        ) : (
          <form onSubmit={(e) => void handleAdminAuthSubmit(e)} className="space-y-4">
            <div>
              <label
                htmlFor="admin-login-username"
                className="text-xs font-medium text-slate-700 block mb-1"
              >
                Username Admin
              </label>
              <input
                id="admin-login-username"
                type="text"
                required
                autoComplete="username"
                maxLength={40}
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="mis. admin_lokaraya"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div>
              <label
                htmlFor="admin-login-password"
                className="text-xs font-medium text-slate-700 block mb-1"
              >
                Kata Sandi
              </label>
              <input
                id="admin-login-password"
                type="password"
                required
                autoComplete={setupRequired ? 'new-password' : 'current-password'}
                maxLength={128}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder={setupRequired ? 'Minimal 8 karakter' : 'Masukkan kata sandi'}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            {setupRequired && (
              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="text-xs font-medium text-slate-700 block mb-1"
                >
                  Konfirmasi Kata Sandi
                </label>
                <input
                  id="admin-confirm-password"
                  type="password"
                  required
                  autoComplete="new-password"
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi kata sandi admin"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            )}

            {authError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {authSubmitting
                ? 'Memverifikasi...'
                : setupRequired
                ? 'Simpan & Masuk Admin'
                : 'Masuk ke Dashboard'}
            </button>
          </form>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-6">
      {/* Header & Top Action */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-teal-800">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>Sesi Admin Aktif: {adminSession.username}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Dashboard Pengelola Destinasi
          </h2>
          <p className="text-sm text-slate-600">
            Kelola katalog destinasi, impor data massal dari Spreadsheet / Word, jelajahi Google Places, dan moderasi ulasan.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleStartNew}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Tambah Manual
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import-bulk')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-teal-700" aria-hidden="true" />
            Impor Massal
          </button>
          <button
            type="button"
            onClick={onAdminLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Keluar
          </button>
        </div>
      </div>

      {/* Firestore Write Permission Check */}
      {!isFirestoreAdmin && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-amber-950 leading-relaxed">
            <strong>Koneksi Database Diperlukan:</strong> Anda sudah masuk sebagai admin dashboard ({adminSession.username}). Untuk menyimpan atau menghapus data katalog di database Firestore, hubungkan akun Google pemilik (<strong>{ADMIN_ROOT_EMAIL}</strong>).
          </p>
          <button
            type="button"
            onClick={onRequestSignIn}
            className="px-4 py-2 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user ? 'Ganti Akun Google Pemilik' : 'Hubungkan Google Pemilik'}
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs font-medium text-slate-500">Total Destinasi</span>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {kpiStats.totalDest}
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {kpiStats.activeDest} Aktif · {kpiStats.draftDest} Draft
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs font-medium text-slate-500">Destinasi Terbit</span>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {kpiStats.activeDest}
          </div>
          <span className="text-xs text-slate-500">Tampil di katalog publik</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs font-medium text-slate-500">Ulasan Masuk</span>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {kpiStats.totalReviews}
          </div>
          <span className="text-xs text-slate-500">Kontribusi wisatawan</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs font-medium text-slate-500">Rata-rata Rating</span>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {kpiStats.avgRating > 0 ? kpiStats.avgRating.toFixed(2) : '—'}
          </div>
          <span className="text-xs text-slate-500">Skala 1.00 – 5.00</span>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('destinations')}
          className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'destinations'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Daftar Destinasi ({destinations.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('form')}
          className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'form'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {editingId ? 'Edit Destinasi' : 'Form Tambah'}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('import-bulk')}
          className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'import-bulk'
              ? 'bg-white text-teal-900 font-semibold shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Impor Massal (Sheet / Word)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('places-panel')}
          className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'places-panel'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Eksplorasi Google Places
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('reviews')}
          className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'reviews'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Moderasi Ulasan ({reviews.length})
        </button>
      </div>

      {/* TAB 1: DESTINATIONS TABLE */}
      {activeTab === 'destinations' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchTable}
                onChange={(e) => setSearchTable(e.target.value)}
                placeholder="Cari nama, kota, atau provinsi..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                Ekspor CSV
              </button>
              {(['all', 'active', 'draft'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                    statusFilter === st
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {st === 'all' ? 'Semua' : st === 'active' ? 'Aktif' : 'Draft'}
                </button>
              ))}
            </div>
          </div>

          {filteredDestinations.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500 space-y-3">
              <p>Belum ada destinasi yang sesuai dengan filter.</p>
              <button
                type="button"
                onClick={handleStartNew}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                Tambah Destinasi Baru
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Destinasi</th>
                    <th className="py-3 px-4">Kategori &amp; Lokasi</th>
                    <th className="py-3 px-4">Budget / Hari</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDestinations.map((dest) => (
                    <tr key={dest.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {dest.title}
                        </div>
                        <div className="text-xs text-slate-500 line-clamp-1">
                          {dest.address}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span className="font-medium text-teal-800">
                          {getCategoryLabel(dest.category)}
                        </span>
                        <div className="text-slate-500">
                          {dest.city}, {dest.region}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums">
                        {formatIdr(dest.estimatedCostIdr)}
                        <div className="font-sans text-[11px] text-slate-500">
                          {getBudgetLabel(dest.budgetTier)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => void handleToggleStatus(dest)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer ${
                            dest.status === 'active'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                              : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          {dest.status === 'active' ? 'Aktif (Publik)' : 'Draft (Internal)'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(dest)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDestination(dest.id)}
                          className="px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md cursor-pointer"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FORM TAMBAH / EDIT DESTINASI */}
      {activeTab === 'form' && (
        <form onSubmit={(e) => void handleFormSubmit(e)} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {editingId ? 'Edit Destinasi Wisata' : 'Form Tambah Destinasi Wisata Baru'}
              </h3>
              <p className="text-xs text-slate-500">
                Lengkapi informasi detail lokasi, estimasi biaya, koordinat peta, dan gambar sampul.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('places-panel')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              Cari dari Google Places
            </button>
          </div>

          {hasMapsKey && (
            <AdminPlacesAutocomplete
              onApplyPlace={(data) => {
                setFormState((prev) => ({
                  ...prev,
                  title: data.title || prev.title,
                  address: data.address || prev.address,
                  city: data.city || prev.city,
                  region: data.region || prev.region,
                  placeId: data.placeId || prev.placeId,
                  lat: data.lat,
                  lng: data.lng,
                }));
                setFeedback({
                  type: 'ok',
                  text: `Berhasil memuat detail lokasi "${data.title}" dari Google Places.`,
                });
              }}
              onError={(msg) => setFeedback({type: 'err', text: msg})}
            />
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Fields */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Nama Destinasi *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={formState.title}
                    onChange={(e) =>
                      setFormState((p) => ({...p, title: e.target.value}))
                    }
                    placeholder="mis. Candi Borobudur"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Kota / Kabupaten *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={formState.city}
                    onChange={(e) =>
                      setFormState((p) => ({...p, city: e.target.value}))
                    }
                    placeholder="mis. Magelang"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Provinsi / Kawasan *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={formState.region}
                    onChange={(e) =>
                      setFormState((p) => ({...p, region: e.target.value}))
                    }
                    placeholder="mis. Jawa Tengah"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Alamat Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={240}
                    value={formState.address}
                    onChange={(e) =>
                      setFormState((p) => ({...p, address: e.target.value}))
                    }
                    placeholder="Jl. Badrawati, Borobudur"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Kategori Liburan
                  </label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        category: e.target.value as HolidayCategory,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  >
                    {CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Tier Budget
                  </label>
                  <select
                    value={formState.budgetTier}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        budgetTier: e.target.value as BudgetTier,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  >
                    {BUDGET_OPTIONS.map((b) => (
                      <option key={b.value} value={b.value}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Estimasi Biaya / Hari (IDR) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000000}
                    step={10000}
                    required
                    value={formState.estimatedCostIdr}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        estimatedCostIdr: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">
                  Jam Operasional
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={formState.openHours}
                  onChange={(e) =>
                    setFormState((p) => ({...p, openHours: e.target.value}))
                  }
                  placeholder="07:00 – 18:00 WIB"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>

              <div>
                <span className="text-xs font-medium text-slate-700 block mb-1.5">
                  Preferensi Kegiatan (pilih minimal 1)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {ACTIVITY_OPTIONS.map((act) => {
                    const active = formState.activities.includes(act);
                    return (
                      <button
                        key={act}
                        type="button"
                        onClick={() => handleToggleActivity(act)}
                        className={`px-3 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-teal-700 border-teal-700 text-white font-medium'
                            : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {act}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">
                  Deskripsi Destinasi *
                </label>
                <textarea
                  rows={4}
                  required
                  maxLength={2000}
                  value={formState.description}
                  onChange={(e) =>
                    setFormState((p) => ({...p, description: e.target.value}))
                  }
                  placeholder="Jelaskan daya tarik utama, fasilitas, serta pengalaman yang ditawarkan..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">
                  Tips Kunjungan
                </label>
                <input
                  type="text"
                  maxLength={600}
                  value={formState.visitTips}
                  onChange={(e) =>
                    setFormState((p) => ({...p, visitTips: e.target.value}))
                  }
                  placeholder="Misal: Kunjungi antara April–September saat cuaca cerah."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            {/* Right Map Picker & Cover Image */}
            <div className="lg:col-span-5 space-y-4">
              <div className="space-y-2">
                <span className="text-xs font-medium text-slate-700 block">
                  Titik Koordinat Peta
                </span>
                <ExploreMap
                  destinations={[]}
                  pickMode={true}
                  pickedCoords={{lat: formState.lat, lng: formState.lng}}
                  onPickCoordinate={(lat, lng) =>
                    setFormState((p) => ({...p, lat, lng}))
                  }
                  heightClass="h-[260px]"
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-0.5">
                      Latitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={-90}
                      max={90}
                      required
                      value={formState.lat}
                      onChange={(e) =>
                        setFormState((p) => ({...p, lat: Number(e.target.value)}))
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-0.5">
                      Longitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={-180}
                      max={180}
                      required
                      value={formState.lng}
                      onChange={(e) =>
                        setFormState((p) => ({...p, lng: Number(e.target.value)}))
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-700 block">
                  Foto Sampul Destinasi
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {CURATED_COVER_IMAGES.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      title={preset.label}
                      onClick={() =>
                        setFormState((p) => ({...p, imageUrl: preset.url}))
                      }
                      className={`aspect-[4/3] rounded-lg overflow-hidden border-2 cursor-pointer ${
                        formState.imageUrl === preset.url
                          ? 'border-teal-700'
                          : 'border-slate-200 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  maxLength={500}
                  value={formState.imageUrl}
                  onChange={(e) =>
                    setFormState((p) => ({...p, imageUrl: e.target.value}))
                  }
                  placeholder="/src/assets/images/... atau URL gambar HTTPS"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">
                  Status Publikasi
                </label>
                <select
                  value={formState.status}
                  onChange={(e) =>
                    setFormState((p) => ({
                      ...p,
                      status: e.target.value as DestinationStatus,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                >
                  <option value="active">Aktif (Terbitkan ke Publik)</option>
                  <option value="draft">Draft (Simpan Internal)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setFormState(EMPTY_FORM);
                setActiveTab('destinations');
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {saving
                ? 'Menyimpan...'
                : editingId
                ? 'Perbarui Destinasi'
                : 'Simpan Destinasi'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: BULK IMPORT FROM SHEET / WORD / CSV */}
      {activeTab === 'import-bulk' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="space-y-1 border-b border-slate-200 pb-4">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-teal-700" aria-hidden="true" />
              Impor Massal Destinasi (dari Google Sheets, Excel, atau Microsoft Word)
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Salin dan tempel (paste) tabel dari Google Sheets / Word atau baris teks berformat koma/tab di bawah ini untuk menambahkan puluhan destinasi wisata sekaligus.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="bulk-paste-textarea"
                  className="text-xs font-semibold text-slate-800 block"
                >
                  Data Baris (Format: Judul, Kota, Provinsi, Kategori, Budget, Biaya, Deskripsi)
                </label>
                <button
                  type="button"
                  onClick={() => setBulkText(sampleBulkData)}
                  className="text-xs font-medium text-teal-800 hover:underline cursor-pointer"
                >
                  Muat Contoh Data
                </button>
              </div>

              <textarea
                id="bulk-paste-textarea"
                rows={10}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder="Contoh:&#10;Pantai Kuta, Lombok Tengah, NTB, pantai, hemat, 200000, Pantai pasir putih indah..., Kuta&#10;Gunung Rinjani, Lombok Timur, NTB, pegunungan, menengah, 500000, Gunung berapi tertinggi kedua..., Sembalun"
                className="w-full p-3 font-mono text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
              />

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={bulkImporting || parsedBulkRows.length === 0}
                  onClick={() => void handleRunBulkImport()}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {bulkImporting ? 'Mengimpor...' : `Impor ${parsedBulkRows.length} Destinasi ke Firestore`}
                </button>
                <button
                  type="button"
                  onClick={() => setBulkText('')}
                  className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Bersihkan
                </button>
              </div>

              {bulkResultMsg && (
                <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  {bulkResultMsg}
                </p>
              )}
            </div>

            <div className="lg:col-span-6 space-y-3">
              <h4 className="text-xs font-semibold text-slate-800">
                Pratinjau Hasil Parsing ({parsedBulkRows.length} Destinasi)
              </h4>
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-80 overflow-y-auto bg-slate-50/50">
                {parsedBulkRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Belum ada data yang dimasukkan. Ketik atau tempel data di sebelah kiri.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100 font-semibold text-slate-700">
                        <th className="p-2.5">Judul</th>
                        <th className="p-2.5">Lokasi</th>
                        <th className="p-2.5">Kategori</th>
                        <th className="p-2.5">Biaya</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {parsedBulkRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="p-2.5 font-medium text-slate-900">{row.title}</td>
                          <td className="p-2.5 text-slate-600">{row.city}, {row.region}</td>
                          <td className="p-2.5 text-teal-800 font-semibold">{row.category}</td>
                          <td className="p-2.5 font-mono tabular-nums">{formatIdr(row.estimatedCostIdr)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: GOOGLE PLACES DISCOVERY PANEL */}
      {activeTab === 'places-panel' && hasMapsKey && (
        <PlacesDiscoveryPanel
          isAdmin={true}
          onPlacesLoaded={() => {}}
          onImportToCatalog={(place) => {
            const addressParts = place.formattedAddress
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
            const cityGuess =
              addressParts.length >= 2 ? addressParts[addressParts.length - 3] || addressParts[0] : 'Indonesia';
            const regionGuess =
              addressParts.length >= 2 ? addressParts[addressParts.length - 2] || 'Nusantara' : 'Nusantara';

            setEditingId(null);
            setFormState({
              ...EMPTY_FORM,
              title: place.displayName.slice(0, 120),
              address: place.formattedAddress.slice(0, 240) || place.displayName,
              city: cityGuess.slice(0, 80),
              region: regionGuess.slice(0, 80),
              placeId: place.placeId,
              lat: place.lat,
              lng: place.lng,
              description: `Destinasi wisata pilihan di ${cityGuess} dengan ulasan rating ${place.rating ?? 4.5}.`,
              imageUrl: place.photoUrl || getDefaultCoverForCategory('pantai'),
            });
            setActiveTab('form');
          }}
          autoFetchOnMount={true}
        />
      )}

      {/* TAB 5: MODERATE REVIEWS */}
      {activeTab === 'reviews' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {reviews.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Belum ada ulasan pengguna yang masuk.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Penulis</th>
                    <th className="py-3 px-4">Destinasi</th>
                    <th className="py-3 px-4">Rating</th>
                    <th className="py-3 px-4">Ringkasan Ulasan</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reviews.map((rev) => (
                    <tr key={rev.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {rev.authorName}
                        </div>
                        <div className="text-xs text-slate-500">{rev.tripType}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-teal-800">
                        {rev.destinationTitle}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                          <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                          {rev.rating.toFixed(1)}
                        </span>
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <div className="font-medium text-slate-900 line-clamp-1">
                          {rev.title}
                        </div>
                        <div className="text-xs text-slate-600 line-clamp-2">
                          {rev.comment}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteReview(rev.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
