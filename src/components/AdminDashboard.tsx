import React, {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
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
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Plus,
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
import {hasValidDestinationCoords} from '../lib/maps';
import {
  CURATED_COVER_IMAGES,
  formatIdr,
  getBudgetLabel,
  getCategoryLabel,
  type BudgetTier,
  type Destination,
  type DestinationInput,
  type DestinationStatus,
  type HolidayCategory,
  type Review,
} from '../types/travel';
import {AdminDestinationEditor} from './AdminDestinationEditor';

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
  lat: 0,
  lng: 0,
  status: 'active',
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  isFirestoreAdmin,
  adminSession,
  onAdminLoginSuccess,
  onAdminLogout,
  destinations,
  reviews,
  onRequestSignIn,
}) => {
  const [activeTab, setActiveTab] = useState<
    'destinations' | 'form' | 'import-bulk' | 'reviews'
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

  const sampleBulkData = `Pantai Pink Lombok, Lombok Timur, Nusa Tenggara Barat, pantai, hemat, 200000, Pantai pasir merah muda eksotis dengan air jernih., Desa Sekaroh, 1, -8.8495, 116.5653
Air Terjun Tiu Kelep, Lombok Utara, Nusa Tenggara Barat, petualangan, hemat, 150000, Air terjun megah di kaki Gunung Rinjani., Senaru Bayan, 1, -8.3016, 116.4041
Desa Adat Sade, Lombok Tengah, Nusa Tenggara Barat, budaya, hemat, 100000, Desa tradisional suku Sasak dengan arsitektur unik rumah bale., Rembitan Pujut, 1, -8.8394, 116.2921
Kawasan Kuliner Selong Belanak, Lombok Tengah, Nusa Tenggara Barat, kuliner, menengah, 350000, Sentra kuliner hidangan laut segar tepi pantai., Selong Belanak, 1, -8.8722, 116.1615`;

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
      const durationRaw = Number((cols[8] ?? '1').replace(/[^0-9]/g, ''));
      const estimatedDurationDays = Number.isFinite(durationRaw) && durationRaw >= 1
        ? Math.min(30, Math.round(durationRaw))
        : 1;

      const parsedLat = Number((cols[9] ?? '').trim());
      const parsedLng = Number((cols[10] ?? '').trim());
      const hasExplicitCoords =
        cols[9] !== undefined &&
        cols[10] !== undefined &&
        cols[9].trim() !== '' &&
        cols[10].trim() !== '' &&
        Number.isFinite(parsedLat) &&
        Number.isFinite(parsedLng) &&
        parsedLat >= -90 &&
        parsedLat <= 90 &&
        parsedLng >= -180 &&
        parsedLng <= 180;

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
        estimatedDurationDays,
        activities: ['Fotografi', 'Eksplorasi Alam'],
        description: desc,
        visitTips: 'Datang pagi hari untuk pencahayaan terbaik.',
        openHours: '08:00 – 17:00 WITA',
        imageUrl: CURATED_COVER_IMAGES[0].url,
        lat: hasExplicitCoords ? parsedLat : 0,
        lng: hasExplicitCoords ? parsedLng : 0,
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
  }, [searchTable, statusFilter, pageSize]);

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

  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({length: totalPages}, (_, i) => i + 1);
    }
    const pages: (number | 'ellipsis')[] = [1];
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    if (start > 2) pages.push('ellipsis');
    for (let p = start; p <= end; p++) pages.push(p);
    if (end < totalPages - 1) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [currentPage, totalPages]);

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
        estimatedDurationDays: dest.estimatedDurationDays || 1,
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
            Kelola katalog destinasi terkurasi, impor data massal dari Spreadsheet / Word, tetapkan koordinat di peta OpenStreetMap, dan moderasi ulasan.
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
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Destinasi</th>
                      <th className="py-3 px-4">Kategori &amp; Lokasi</th>
                      <th className="py-3 px-4">Budget &amp; Durasi</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedDestinations.map((dest) => {
                      const hasCoords = hasValidDestinationCoords(dest);
                      return (
                      <tr key={dest.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {dest.title}
                          </div>
                          <div className="text-xs text-slate-500 line-clamp-1">
                            {dest.address}
                          </div>
                          {!hasCoords && (
                            <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                              <MapPin className="w-3 h-3" aria-hidden="true" />
                              Koordinat belum diisi
                            </span>
                          )}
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
                            {getBudgetLabel(dest.budgetTier)} · {dest.estimatedDurationDays || 1} hari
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
                        <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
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
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span>
                    Menampilkan{' '}
                    <strong className="font-semibold text-slate-900">
                      {(currentPage - 1) * pageSize + 1}–
                      {Math.min(currentPage * pageSize, filteredDestinations.length)}
                    </strong>{' '}
                    dari{' '}
                    <strong className="font-semibold text-slate-900">
                      {filteredDestinations.length}
                    </strong>{' '}
                    destinasi
                  </span>

                  <label className="inline-flex items-center gap-1.5 text-slate-600">
                    <span>Per halaman:</span>
                    <select
                      aria-label="Jumlah destinasi per halaman"
                      value={pageSize}
                      onChange={(e) => setPageSize(Number(e.target.value))}
                      className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-teal-700"
                    >
                      {[5, 10, 20, 50].map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex items-center gap-1 self-end sm:self-auto">
                  <button
                    type="button"
                    aria-label="Halaman sebelumnya"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Sebelumnya</span>
                  </button>

                  <div className="flex items-center gap-1 tabular-nums">
                    {pageNumbers.map((item, idx) =>
                      item === 'ellipsis' ? (
                        <span
                          key={`ellipsis-${idx}`}
                          className="px-2 py-1 text-slate-400 select-none"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          aria-current={item === currentPage ? 'page' : undefined}
                          onClick={() => setCurrentPage(item)}
                          className={`min-w-[30px] h-[30px] px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            item === currentPage
                              ? 'bg-teal-700 border-teal-700 text-white font-semibold'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {item}
                        </button>
                      )
                    )}
                  </div>

                  <button
                    type="button"
                    aria-label="Halaman berikutnya"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span className="hidden sm:inline">Berikutnya</span>
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: FORM TAMBAH / EDIT DESTINASI */}
      {activeTab === 'form' && (
        <AdminDestinationEditor
          editingId={editingId}
          formState={formState}
          setFormState={setFormState}
          adminToken={adminSession.token}
          saving={saving}
          onSubmit={handleFormSubmit}
          onCancel={() => {
            setEditingId(null);
            setFormState(EMPTY_FORM);
            setActiveTab('destinations');
          }}
          onFeedback={setFeedback}
        />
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
                  Data Baris (Judul, Kota, Provinsi, Kategori, Budget, Biaya, Deskripsi, Alamat, Durasi, Lat, Lng)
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
