import React, {useState, useEffect} from 'react';
import {User} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  MapPin,
  Plus,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import {db, handleFirestoreError, OperationType} from '../lib/firebase';
import {Trip, TripStatus, Destination, formatIdr} from '../types/travel';

interface TravelHubViewProps {
  user: User | null;
  onSignIn: () => void;
  onOpenTripWorkspace: (trip: Trip) => void;
  destinations: Destination[];
}

const DEFAULT_COVER_PRESETS = [
  'https://images.unsplash.com/photo-1537996194471-e657df975ab4?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1570789210967-2cac24afeb00?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1544644181-1484b3fdfc62?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1512100356356-de1b84283e18?auto=format&fit=crop&w=1200&q=80',
];

export function TravelHubView({
  user,
  onSignIn,
  onOpenTripWorkspace,
  destinations,
}: TravelHubViewProps) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<TripStatus | 'all'>('all');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);

  // Form state
  const [formTitle, setFormTitle] = useState('');
  const [formDestination, setFormDestination] = useState('');
  const [formDepartureLocation, setFormDepartureLocation] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCoverImage, setFormCoverImage] = useState(DEFAULT_COVER_PRESETS[0]);
  const [formStartDate, setFormStartDate] = useState('');
  const [formEndDate, setFormEndDate] = useState('');
  const [formParticipantCount, setFormParticipantCount] = useState(2);
  const [formTargetBudget, setFormTargetBudget] = useState(5000000);
  const [formStatus, setFormStatus] = useState<TripStatus>('planning');

  useEffect(() => {
    if (!user) {
      setTrips([]);
      setLoading(false);
      return;
    }

    const q = collection(db, 'users', user.uid, 'trips');
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list: Trip[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as Omit<Trip, 'id'>;
          return {
            id: docSnap.id,
            ...data,
          };
        });
        list.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
        setTrips(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/trips`);
      }
    );

    return () => unsub();
  }, [user]);

  const openCreateModal = () => {
    setEditingTrip(null);
    setFormTitle('');
    setFormDestination(destinations[0]?.title || 'Yogyakarta');
    setFormDepartureLocation('Stasiun Gambir / Bandara Soekarno-Hatta');
    setFormDescription('');
    setFormCoverImage(DEFAULT_COVER_PRESETS[0]);
    setFormStartDate(new Date().toISOString().slice(0, 10));
    setFormEndDate(
      new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    );
    setFormParticipantCount(2);
    setFormTargetBudget(5000000);
    setFormStatus('planning');
    setIsCreateModalOpen(true);
  };

  const openEditModal = (trip: Trip, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingTrip(trip);
    setFormTitle(trip.title);
    setFormDestination(trip.destination);
    setFormDepartureLocation(trip.departureLocation || '');
    setFormDescription(trip.description || '');
    setFormCoverImage(trip.coverImage || DEFAULT_COVER_PRESETS[0]);
    setFormStartDate(trip.startDate || '');
    setFormEndDate(trip.endDate || '');
    setFormParticipantCount(trip.participantCount || 1);
    setFormTargetBudget(trip.targetBudget || 3000000);
    setFormStatus(trip.status || 'planning');
    setIsCreateModalOpen(true);
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const tripId = editingTrip ? editingTrip.id : `trip_${Date.now()}`;
    const payload: Trip = {
      id: tripId,
      userId: user.uid,
      title: formTitle.trim() || 'Perjalanan Seru',
      destination: formDestination.trim() || 'Indonesia',
      description: formDescription.trim(),
      coverImage: formCoverImage,
      startDate: formStartDate,
      startTime: '08:00',
      endDate: formEndDate,
      endTime: '18:00',
      departureLocation: formDepartureLocation.trim() || 'Kota Asal',
      mainTransport: 'Pesawat / Kereta',
      accommodation: 'Hotel Pilihan',
      participantCount: Number(formParticipantCount) || 1,
      participants: ['Saya'],
      targetBudget: Number(formTargetBudget) || 0,
      notes: '',
      status: formStatus,
      createdAt: editingTrip?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'users', user.uid, 'trips', tripId), payload);
      setIsCreateModalOpen(false);
      setEditingTrip(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/trips/${tripId}`);
    }
  };

  const handleDeleteTrip = async (tripId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    if (!window.confirm('Apakah Anda yakin ingin menghapus perjalanan ini secara permanen?')) {
      return;
    }
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'trips', tripId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/trips/${tripId}`);
    }
  };

  const handleDuplicateTrip = async (trip: Trip, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    const newTripId = `trip_${Date.now()}`;
    const cloned: Trip = {
      ...trip,
      id: newTripId,
      title: `${trip.title} (Salinan)`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', user.uid, 'trips', newTripId), cloned);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/trips/${newTripId}`);
    }
  };

  const filteredTrips = trips.filter((t) => {
    if (statusFilter === 'all') return true;
    return t.status === statusFilter;
  });

  if (!user) {
    return (
      <div className="max-w-4xl mx-auto py-16 px-4 text-center space-y-6">
        <div className="w-20 h-20 bg-teal-50 text-teal-700 rounded-3xl mx-auto flex items-center justify-center">
          <Compass className="w-10 h-10" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-slate-900">Dashboard Perjalanan (Travel Hub)</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Kelola seluruh rencana perjalanan Anda secara pribadi. Simpan itinerary, checklist persiapan, anggaran, jurnal harian, dan kenangan dalam satu workspace terpadu.
          </p>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer shadow-sm"
        >
          Masuk dengan Google untuk Memulai
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-teal-900 via-teal-800 to-slate-900 rounded-2xl p-6 sm:p-8 text-white flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-md">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-teal-200 text-xs font-semibold backdrop-blur-sm">
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            Personal Travel Management Workspace
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold">Dashboard Perjalanan</h1>
          <p className="text-xs sm:text-sm text-teal-100 max-w-xl">
            Rencanakan setiap detail liburan Anda mulai dari tahap persiapan, anggaran, itinerary harian, hingga jurnal kenangan.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-teal-950 bg-white hover:bg-teal-50 rounded-xl transition-colors shadow-sm whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Buat Perjalanan Baru
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              {id: 'all', label: 'Semua Trip'},
              {id: 'planning', label: 'Perencanaan'},
              {id: 'upcoming', label: 'Akan Datang'},
              {id: 'ongoing', label: 'Sedang Berjalan'},
              {id: 'completed', label: 'Selesai'},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-4 py-2 text-xs font-semibold rounded-xl transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="text-xs text-slate-500 font-mono tabular-nums">
          Total: {trips.length} Perjalanan
        </div>
      </div>

      {/* Trips Grid */}
      {loading ? (
        <div className="text-center py-16 text-slate-500 text-sm">Memuat data perjalanan...</div>
      ) : filteredTrips.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
          <div className="w-16 h-16 bg-teal-50 text-teal-700 rounded-2xl mx-auto flex items-center justify-center">
            <Calendar className="w-8 h-8" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-semibold text-slate-900">Belum ada perjalanan</h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              Anda belum memiliki catatan perjalanan pada kategori ini. Mulai buat trip pertama Anda sekarang!
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Buat Perjalanan Pertama
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredTrips.map((trip) => {
            const statusLabels: Record<TripStatus, {label: string; bg: string}> = {
              planning: {label: 'Perencanaan', bg: 'bg-amber-100 text-amber-800'},
              upcoming: {label: 'Akan Datang', bg: 'bg-blue-100 text-blue-800'},
              ongoing: {label: 'Sedang Berjalan', bg: 'bg-emerald-100 text-emerald-800'},
              completed: {label: 'Selesai', bg: 'bg-slate-100 text-slate-700'},
            };
            const sInfo = statusLabels[trip.status] || statusLabels.planning;

            return (
              <div
                key={trip.id}
                onClick={() => onOpenTripWorkspace(trip)}
                className="bg-white border border-slate-200 hover:border-slate-300 rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 shadow-sm cursor-pointer group"
              >
                <div>
                  <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
                    <img
                      src={trip.coverImage || DEFAULT_COVER_PRESETS[0]}
                      alt={trip.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute top-3 left-3">
                      <span className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${sInfo.bg}`}>
                        {sInfo.label}
                      </span>
                    </div>
                    <div className="absolute top-3 right-3 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={(e) => handleDuplicateTrip(trip, e)}
                        title="Duplikasi Trip"
                        className="p-2 bg-white/95 hover:bg-white text-slate-700 rounded-lg shadow-sm"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => openEditModal(trip, e)}
                        title="Edit Trip"
                        className="p-2 bg-white/95 hover:bg-white text-teal-700 rounded-lg shadow-sm"
                      >
                        <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteTrip(trip.id, e)}
                        title="Hapus Trip"
                        className="p-2 bg-white/95 hover:bg-white text-rose-600 rounded-lg shadow-sm"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-teal-800 font-semibold">
                      <span className="flex items-center gap-1.5 truncate">
                        <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{trip.destination}</span>
                      </span>
                      {trip.departureLocation && (
                        <span className="text-[11px] font-normal text-slate-500 truncate max-w-[130px]">
                          Dari: {trip.departureLocation}
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg font-bold text-slate-900 group-hover:text-teal-800 transition-colors line-clamp-1">
                      {trip.title}
                    </h3>

                    <p className="text-xs text-slate-600 line-clamp-2">
                      {trip.description || 'Belum ada deskripsi perjalanan.'}
                    </p>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
                      <div className="flex items-center gap-1.5 truncate">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="truncate">{trip.startDate || 'Belum diatur'}</span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate justify-end">
                        <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span>{trip.participantCount} Orang</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs text-slate-500">Target Budget</span>
                  <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {formatIdr(trip.targetBudget)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Trip Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="p-6 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingTrip ? 'Edit Detail Perjalanan' : 'Buat Perjalanan Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveTrip} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Nama Perjalanan</label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Contoh: Liburan Musim Panas di Bali"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Destinasi Utama / Kota</label>
                <input
                  type="text"
                  required
                  value={formDestination}
                  onChange={(e) => setFormDestination(e.target.value)}
                  placeholder="Contoh: Yogyakarta"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Titik Keberangkatan</label>
                <input
                  type="text"
                  value={formDepartureLocation}
                  onChange={(e) => setFormDepartureLocation(e.target.value)}
                  placeholder="Contoh: Stasiun Gambir / Bandara Soekarno-Hatta / Rumah"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Tanggal Mulai</label>
                  <input
                    type="date"
                    required
                    value={formStartDate}
                    onChange={(e) => setFormStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Tanggal Selesai</label>
                  <input
                    type="date"
                    required
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Jumlah Peserta</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={formParticipantCount}
                    onChange={(e) => setFormParticipantCount(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Target Budget (IDR)</label>
                  <input
                    type="number"
                    step={100000}
                    min={0}
                    value={formTargetBudget}
                    onChange={(e) => setFormTargetBudget(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Status Perjalanan</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as TripStatus)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                >
                  <option value="planning">Perencanaan (Planning)</option>
                  <option value="upcoming">Akan Datang (Upcoming)</option>
                  <option value="ongoing">Sedang Berjalan (Ongoing)</option>
                  <option value="completed">Selesai (Completed)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">URL Foto Cover</label>
                <input
                  type="url"
                  value={formCoverImage}
                  onChange={(e) => setFormCoverImage(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                />
                <div className="flex gap-2 pt-1">
                  {DEFAULT_COVER_PRESETS.map((url, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setFormCoverImage(url)}
                      className="w-10 h-8 rounded-lg overflow-hidden border border-slate-200 hover:border-teal-700 shrink-0"
                    >
                      <img src={url} alt="Preset" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Deskripsi / Catatan Singkat</label>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Catatan umum atau tujuan khusus perjalanan..."
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700 resize-none"
                />
              </div>

              <div className="pt-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer"
                >
                  Simpan Perjalanan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
