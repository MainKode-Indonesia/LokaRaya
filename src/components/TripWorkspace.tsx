import React, {lazy, Suspense, useState, useEffect, useMemo} from 'react';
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
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  DollarSign,
  Heart,
  MapPin,
  Plus,
  Smile,
  Ticket,
  Trash2,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {db, handleFirestoreError, OperationType} from '../lib/firebase';
import {hasValidDestinationCoords} from '../lib/maps';
import {
  Trip,
  PreparationItem,
  WishlistItem,
  ExpenseEntry,
  JournalEntry,
  BookingRecord,
  ItineraryDay,
  Destination,
  formatIdr,
} from '../types/travel';

const LazyLokaRayaMap = lazy(() =>
  import('./map/LokaRayaMap').then((m) => ({default: m.LokaRayaMap}))
);

interface TripWorkspaceProps {
  trip: Trip;
  user: User;
  onBack: () => void;
  destinations: Destination[];
}

type WorkspaceTab =
  | 'overview'
  | 'itinerary'
  | 'preparation'
  | 'wishlist'
  | 'finance'
  | 'journal'
  | 'bookings'
  | 'travelMode';

export function TripWorkspace({
  trip,
  user,
  onBack,
  destinations,
}: TripWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');

  // Subcollection states
  const [preparationItems, setPreparationItems] = useState<PreparationItem[]>([]);
  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [itineraryDays, setItineraryDays] = useState<ItineraryDay[]>([]);

  // Form states for modals
  const [prepModalOpen, setPrepModalOpen] = useState(false);
  const [prepTitle, setPrepTitle] = useState('');
  const [prepCategory, setPrepCategory] = useState<PreparationItem['category']>('dokumen');

  const [wishModalOpen, setWishModalOpen] = useState(false);
  const [wishTitle, setWishTitle] = useState('');
  const [wishCategory, setWishCategory] = useState<WishlistItem['category']>('kuliner');
  const [wishCost, setWishCost] = useState(100000);

  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseEntry['category']>('makanan');
  const [expAmount, setExpAmount] = useState(150000);
  const [expDate, setExpDate] = useState(trip.startDate || new Date().toISOString().slice(0, 10));

  const [journalModalOpen, setJournalModalOpen] = useState(false);
  const [journalTitle, setJournalTitle] = useState('');
  const [journalContent, setJournalContent] = useState('');
  const [journalMood, setJournalMood] = useState<JournalEntry['mood']>('happy');
  const [journalDate, setJournalDate] = useState(new Date().toISOString().slice(0, 10));
  const [journalPhotoUrl, setJournalPhotoUrl] = useState('');
  const [journalPhotoLoading, setJournalPhotoLoading] = useState(false);

  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [bookingTitle, setBookingTitle] = useState('');
  const [bookingType, setBookingType] = useState<BookingRecord['type']>('hotel');
  const [bookingCode, setBookingCode] = useState('');
  const [bookingProvider, setBookingProvider] = useState('');
  const [bookingCost, setBookingCost] = useState(500000);

  // Firestore Subcollection Subscriptions
  useEffect(() => {
    if (!user || !trip.id) return;

    const prepUnsub = onSnapshot(
      collection(db, 'users', user.uid, 'trips', trip.id, 'preparationItems'),
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({id: d.id, ...d.data()} as PreparationItem));
        setPreparationItems(items);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${user.uid}/trips/${trip.id}/preparationItems`
        );
      }
    );

    const wishUnsub = onSnapshot(
      collection(db, 'users', user.uid, 'trips', trip.id, 'wishlistItems'),
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({id: d.id, ...d.data()} as WishlistItem));
        setWishlistItems(items);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${user.uid}/trips/${trip.id}/wishlistItems`
        );
      }
    );

    const expUnsub = onSnapshot(
      collection(db, 'users', user.uid, 'trips', trip.id, 'expenses'),
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({id: d.id, ...d.data()} as ExpenseEntry));
        setExpenses(items);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${user.uid}/trips/${trip.id}/expenses`
        );
      }
    );

    const journalUnsub = onSnapshot(
      collection(db, 'users', user.uid, 'trips', trip.id, 'journalEntries'),
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({id: d.id, ...d.data()} as JournalEntry));
        setJournalEntries(items);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${user.uid}/trips/${trip.id}/journalEntries`
        );
      }
    );

    const bookingUnsub = onSnapshot(
      collection(db, 'users', user.uid, 'trips', trip.id, 'bookings'),
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({id: d.id, ...d.data()} as BookingRecord));
        setBookings(items);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${user.uid}/trips/${trip.id}/bookings`
        );
      }
    );

    const itinUnsub = onSnapshot(
      collection(db, 'users', user.uid, 'trips', trip.id, 'itineraryDays'),
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({id: d.id, ...d.data()} as ItineraryDay));
        items.sort((a, b) => a.dayNumber - b.dayNumber);
        setItineraryDays(items);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${user.uid}/trips/${trip.id}/itineraryDays`
        );
      }
    );

    return () => {
      prepUnsub();
      wishUnsub();
      expUnsub();
      journalUnsub();
      bookingUnsub();
      itinUnsub();
    };
  }, [user, trip.id]);

  // Countdown computation
  const countdownDays = useMemo(() => {
    if (!trip.startDate) return 0;
    const start = new Date(trip.startDate).getTime();
    const now = new Date().getTime();
    const diff = Math.ceil((start - now) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : 0;
  }, [trip.startDate]);

  // Finance calculations
  const totalSpent = useMemo(
    () => expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [expenses]
  );
  const budgetRemaining = (trip.targetBudget || 0) - totalSpent;

  // Hotel bookings memo for accommodation check
  const hotelBookings = useMemo(
    () => bookings.filter((b) => b.type === 'hotel'),
    [bookings]
  );

  // Total reservation bookings cost
  const totalBookingCost = useMemo(
    () => bookings.reduce((sum, b) => sum + (Number(b.cost) || 0), 0),
    [bookings]
  );

  // Preparation progress
  const prepCompletedCount = preparationItems.filter((i) => i.completed).length;
  const prepProgressPercent =
    preparationItems.length > 0
      ? Math.round((prepCompletedCount / preparationItems.length) * 100)
      : 0;

  const tripItineraryStops = useMemo(() => {
    const seen = new Set<string>();
    const stops: Destination[] = [];
    itineraryDays.forEach((day) => {
      day.destinationIds.forEach((id) => {
        if (seen.has(id)) return;
        const found = destinations.find((d) => d.id === id);
        if (found && hasValidDestinationCoords(found)) {
          seen.add(id);
          stops.push(found);
        }
      });
    });
    return stops;
  }, [itineraryDays, destinations]);

  // Handle Journal photo upload
  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      alert('Ukuran foto terlalu besar (maksimal 3MB). Silakan pilih foto lain.');
      return;
    }
    setJournalPhotoLoading(true);
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800;
        const MAX_HEIGHT = 800;
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width);
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width = Math.round((width * MAX_HEIGHT) / height);
            height = MAX_HEIGHT;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          setJournalPhotoUrl(dataUrl);
        } else {
          setJournalPhotoUrl(event.target?.result as string);
        }
        setJournalPhotoLoading(false);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // Handlers for adding items
  const handleAddPrep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prepTitle.trim()) return;
    const id = `prep_${Date.now()}`;
    const payload: PreparationItem = {
      id,
      tripId: trip.id,
      category: prepCategory,
      title: prepTitle.trim(),
      completed: false,
      createdAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'preparationItems', id), payload);
      setPrepTitle('');
      setPrepModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `users/${user.uid}/trips/${trip.id}/preparationItems/${id}`
      );
    }
  };

  const togglePrep = async (item: PreparationItem) => {
    try {
      await setDoc(
        doc(db, 'users', user.uid, 'trips', trip.id, 'preparationItems', item.id),
        {...item, completed: !item.completed},
        {merge: true}
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `users/${user.uid}/trips/${trip.id}/preparationItems/${item.id}`
      );
    }
  };

  const deletePrep = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'preparationItems', id));
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `users/${user.uid}/trips/${trip.id}/preparationItems/${id}`
      );
    }
  };

  const handleAddWish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wishTitle.trim()) return;
    const id = `wish_${Date.now()}`;
    const payload: WishlistItem = {
      id,
      tripId: trip.id,
      category: wishCategory,
      title: wishTitle.trim(),
      estimatedCost: Number(wishCost) || 0,
      completed: false,
      createdAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'wishlistItems', id), payload);
      setWishTitle('');
      setWishModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `users/${user.uid}/trips/${trip.id}/wishlistItems/${id}`
      );
    }
  };

  const toggleWish = async (item: WishlistItem) => {
    try {
      await setDoc(
        doc(db, 'users', user.uid, 'trips', trip.id, 'wishlistItems', item.id),
        {...item, completed: !item.completed},
        {merge: true}
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `users/${user.uid}/trips/${trip.id}/wishlistItems/${item.id}`
      );
    }
  };

  const deleteWish = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'wishlistItems', id));
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `users/${user.uid}/trips/${trip.id}/wishlistItems/${id}`
      );
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expTitle.trim()) return;
    const id = `exp_${Date.now()}`;
    const payload: ExpenseEntry = {
      id,
      tripId: trip.id,
      title: expTitle.trim(),
      category: expCategory,
      amount: Number(expAmount) || 0,
      date: expDate,
      createdAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'expenses', id), payload);
      setExpTitle('');
      setExpModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `users/${user.uid}/trips/${trip.id}/expenses/${id}`
      );
    }
  };

  const deleteExpense = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'expenses', id));
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `users/${user.uid}/trips/${trip.id}/expenses/${id}`
      );
    }
  };

  const handleAddJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!journalTitle.trim()) return;
    const id = `jour_${Date.now()}`;
    const payload: JournalEntry = {
      id,
      tripId: trip.id,
      date: journalDate,
      title: journalTitle.trim(),
      content: journalContent.trim(),
      mood: journalMood,
      photoUrl: journalPhotoUrl.trim() || undefined,
      createdAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'journalEntries', id), payload);
      setJournalTitle('');
      setJournalContent('');
      setJournalPhotoUrl('');
      setJournalModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `users/${user.uid}/trips/${trip.id}/journalEntries/${id}`
      );
    }
  };

  const deleteJournal = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'journalEntries', id));
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `users/${user.uid}/trips/${trip.id}/journalEntries/${id}`
      );
    }
  };

  const handleAddBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingTitle.trim()) return;
    const id = `book_${Date.now()}`;
    const payload: BookingRecord = {
      id,
      tripId: trip.id,
      type: bookingType,
      title: bookingTitle.trim(),
      confirmationCode: bookingCode.trim(),
      provider: bookingProvider.trim(),
      dateTime: trip.startDate || new Date().toISOString().slice(0, 10),
      cost: Number(bookingCost) || 0,
      createdAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'bookings', id), payload);
      setBookingTitle('');
      setBookingCode('');
      setBookingProvider('');
      setBookingModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `users/${user.uid}/trips/${trip.id}/bookings/${id}`
      );
    }
  };

  const deleteBooking = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'bookings', id));
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `users/${user.uid}/trips/${trip.id}/bookings/${id}`
      );
    }
  };

  const handleAddItineraryDay = async () => {
    const nextDayNum = itineraryDays.length + 1;
    const id = `day_${Date.now()}`;
    const payload: ItineraryDay = {
      id,
      dayNumber: nextDayNum,
      title: `Hari ke-${nextDayNum}`,
      destinationIds: [],
      notes: '',
    };
    try {
      await setDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'itineraryDays', id), payload);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `users/${user.uid}/trips/${trip.id}/itineraryDays/${id}`
      );
    }
  };

  const updateItineraryDayDestinationIds = async (day: ItineraryDay, destinationIds: string[]) => {
    try {
      await setDoc(
        doc(db, 'users', user.uid, 'trips', trip.id, 'itineraryDays', day.id),
        {...day, destinationIds},
        {merge: true}
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `users/${user.uid}/trips/${trip.id}/itineraryDays/${day.id}`
      );
    }
  };

  const deleteItineraryDay = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'trips', trip.id, 'itineraryDays', id));
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `users/${user.uid}/trips/${trip.id}/itineraryDays/${id}`
      );
    }
  };

  if (activeTab === 'travelMode') {
    return (
      <div className="bg-slate-900 text-white min-h-screen p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <Compass className="w-6 h-6 text-teal-400" aria-hidden="true" />
            <div>
              <h2 className="text-xl font-bold">{trip.title}</h2>
              <p className="text-xs text-slate-400">Travel Companion Mode · On The Go</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="px-4 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 rounded-xl"
          >
            Keluar Travel Mode
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
          <div className="bg-slate-800/80 border border-slate-700 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-teal-300">Countdown Keberangkatan</h3>
            <div className="font-mono text-4xl font-bold tabular-nums text-white">
              {countdownDays} <span className="text-lg font-sans font-normal text-slate-400">Hari Lagi</span>
            </div>
            <div className="space-y-2 text-xs text-slate-300 pt-2 border-t border-slate-700">
              <div className="flex justify-between">
                <span>Destinasi:</span>
                <span className="font-semibold text-white">{trip.destination}</span>
              </div>
              <div className="flex justify-between">
                <span>Tanggal:</span>
                <span className="font-semibold text-white">{trip.startDate} s.d. {trip.endDate}</span>
              </div>
              <div className="flex justify-between">
                <span>Transportasi:</span>
                <span className="font-semibold text-white">{trip.mainTransport}</span>
              </div>
            </div>
          </div>

          <div className="bg-slate-800/80 border border-slate-700 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-teal-300">Quick Check: Dokumen Penting</h3>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {preparationItems.filter((i) => i.category === 'dokumen').length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada item dokumen persiapan.</p>
              ) : (
                preparationItems
                  .filter((i) => i.category === 'dokumen')
                  .map((item) => (
                    <label key={item.id} className="flex items-center gap-3 text-sm text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={() => togglePrep(item)}
                        className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500"
                      />
                      <span className={item.completed ? 'line-through text-slate-400' : ''}>
                        {item.title}
                      </span>
                    </label>
                  ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBack}
              className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-teal-100 text-teal-800">
                  {trip.status.toUpperCase()}
                </span>
                <span className="text-xs text-slate-500 flex items-center gap-1 font-medium">
                  <MapPin className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  {trip.destination}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{trip.title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('travelMode')}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              Mode Perjalanan
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex overflow-x-auto gap-2 border-t border-slate-100 pt-4">
          {(
            [
              {id: 'overview', label: 'Overview', icon: Compass},
              {id: 'itinerary', label: 'Itinerary', icon: Calendar},
              {id: 'preparation', label: 'Persiapan', icon: CheckCircle2},
              {id: 'wishlist', label: 'Wishlist', icon: Heart},
              {id: 'finance', label: 'Keuangan', icon: Wallet},
              {id: 'journal', label: 'Jurnal', icon: BookOpen},
              {id: 'bookings', label: 'Reservasi', icon: Ticket},
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB CONTENT: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
              <span className="text-xs text-slate-500 font-medium">Countdown Keberangkatan</span>
              <div className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
                {countdownDays} <span className="text-sm font-sans font-normal text-slate-500">Hari lagi</span>
              </div>
              <p className="text-xs text-slate-500">{trip.startDate || 'Belum ada tanggal'}</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
              <span className="text-xs text-slate-500 font-medium">Persiapan Checklist</span>
              <div className="font-mono text-3xl font-bold text-teal-800 tabular-nums">
                {prepProgressPercent}%
              </div>
              <p className="text-xs text-slate-500">
                {prepCompletedCount} dari {preparationItems.length} selesai
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
              <span className="text-xs text-slate-500 font-medium">Pengeluaran / Target</span>
              <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums truncate">
                {formatIdr(totalSpent)}
              </div>
              <p className="text-xs text-slate-500">Target: {formatIdr(trip.targetBudget)}</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
              <span className="text-xs text-slate-500 font-medium">Jumlah Peserta</span>
              <div className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
                {trip.participantCount} <span className="text-sm font-sans font-normal text-slate-500">Orang</span>
              </div>
              <p className="text-xs text-slate-500">Transport: {trip.mainTransport}</p>
            </div>
          </div>

          {/* Section: Tentang Perjalanan */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Tentang Perjalanan</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {trip.description ||
                'Rencana perjalanan wisata yang terorganisir lengkap dengan itinerary harian, checklist perlengkapan, dan manajemen budget.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 text-sm">
              <div className="space-y-1">
                <span className="text-xs text-slate-500 font-medium">Penginapan</span>
                <div>
                  {hotelBookings.length > 0 ? (
                    <div className="space-y-1.5">
                      {hotelBookings.map((b) => (
                        <div
                          key={b.id}
                          className="text-xs flex items-center justify-between bg-slate-50 px-3 py-2 rounded-xl border border-slate-200"
                        >
                          <span className="font-semibold text-slate-900">{b.title}</span>
                          {b.confirmationCode && (
                            <span className="font-mono text-[11px] bg-teal-50 text-teal-800 px-2 py-0.5 rounded font-semibold">
                              Kode: {b.confirmationCode}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-slate-500 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 inline-block">
                      Tidak Menginap
                    </div>
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-xs text-slate-500 font-medium">Titik Keberangkatan</span>
                <div className="text-xs font-semibold text-slate-900 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                  <span>{trip.departureLocation || 'Belum diatur'}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Section: Itinerary Per Hari */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-teal-700" aria-hidden="true" />
                  Itinerary Per Hari
                </h3>
                <p className="text-xs text-slate-500">
                  Rencana destinasi yang akan dikunjungi pada masing-masing hari perjalanan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('itinerary')}
                className="text-xs font-semibold text-teal-800 hover:underline cursor-pointer"
              >
                Kelola Itinerary Lengkap →
              </button>
            </div>

            {itineraryDays.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500 space-y-2">
                <p>Belum ada hari itinerary yang disusun untuk trip ini.</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('itinerary')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  Mulai Susun Hari Pertama
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {itineraryDays.map((day) => (
                  <div
                    key={day.id}
                    className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-slate-50/60 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
                        <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-800 text-[11px] font-semibold">
                          Hari ke-{day.dayNumber}
                        </span>
                        <span className="text-xs font-medium text-slate-500">
                          {day.destinationIds.length} Destinasi
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900">{day.title}</h4>
                      {day.notes && (
                        <p className="text-xs text-slate-600 line-clamp-2 italic">{day.notes}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {day.destinationIds.length === 0 ? (
                        <span className="text-xs text-slate-400">Belum ada destinasi</span>
                      ) : (
                        day.destinationIds.map((dId: string) => {
                          const dest = destinations.find((d) => d.id === dId);
                          return (
                            <span
                              key={dId}
                              className="inline-flex items-center gap-1 text-[11px] bg-white border border-slate-200 px-2 py-1 rounded-md text-slate-700 font-medium"
                            >
                              <MapPin className="w-3 h-3 text-teal-700 shrink-0" aria-hidden="true" />
                              <span className="truncate max-w-[130px]">{dest?.title || dId}</span>
                            </span>
                          );
                        })
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section: Ringkasan Reservasi */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Ticket className="w-5 h-5 text-teal-700" aria-hidden="true" />
                  Ringkasan Reservasi & Tiket
                </h3>
                <p className="text-xs text-slate-500">
                  Daftar tiket perjalanan, akomodasi, dan voucher yang sudah terdaftar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('bookings')}
                className="text-xs font-semibold text-teal-800 hover:underline cursor-pointer"
              >
                Kelola Reservasi →
              </button>
            </div>

            {bookings.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500 space-y-2">
                <p>Belum ada tiket atau reservasi yang dicatat.</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('bookings')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  Tambah Reservasi Baru
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {bookings.map((b) => (
                    <div
                      key={b.id}
                      className="border border-slate-200 rounded-xl p-4 space-y-2 bg-slate-50/60"
                    >
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-teal-50 text-teal-800">
                          {b.type}
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {formatIdr(b.cost)}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 line-clamp-1">{b.title}</h4>
                      <div className="text-xs text-slate-600 space-y-0.5">
                        <div className="flex justify-between">
                          <span>Provider:</span>
                          <span className="font-semibold text-slate-800">{b.provider || '-'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Kode Booking:</span>
                          <span className="font-mono font-bold text-slate-900">
                            {b.confirmationCode || '-'}
                          </span>
                        </div>
                        {b.dateTime && (
                          <div className="flex justify-between text-slate-400">
                            <span>Jadwal:</span>
                            <span>{b.dateTime}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
                  <span className="text-slate-600 font-medium">Total Biaya Reservasi Terdaftar:</span>
                  <span className="font-mono font-bold text-teal-800 text-sm tabular-nums">
                    {formatIdr(totalBookingCost)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT: ITINERARY */}
      {activeTab === 'itinerary' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-900">Itinerary Harian Perjalanan</h3>
            <button
              type="button"
              onClick={handleAddItineraryDay}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Tambah Hari
            </button>
          </div>

          {tripItineraryStops.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">
                  Peta Sebaran Destinasi Trip ({tripItineraryStops.length} lokasi)
                </span>
                <span className="text-slate-500">OpenStreetMap</span>
              </div>
              <Suspense
                fallback={
                  <div className="h-[320px] w-full rounded-xl border border-slate-200 bg-slate-100 animate-pulse flex items-center justify-center text-xs text-slate-500">
                    Memuat peta destinasi trip...
                  </div>
                }
              >
                <LazyLokaRayaMap
                  routeStops={tripItineraryStops}
                  showStopConnector={true}
                  enableClustering={false}
                  heightClass="h-[320px]"
                />
              </Suspense>
            </div>
          )}

          {itineraryDays.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
              <p className="text-sm text-slate-500">Belum ada hari itinerary untuk trip ini.</p>
              <button
                type="button"
                onClick={handleAddItineraryDay}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-xl"
              >
                Buat Hari Pertama
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {itineraryDays.map((day) => (
                <div key={day.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-teal-800">Hari ke-{day.dayNumber}</span>
                      <h4 className="text-base font-bold text-slate-900">{day.title}</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteItineraryDay(day.id)}
                      className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Destinasi dalam hari ini */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-700">Destinasi Dikunjungi:</span>
                    <div className="flex flex-wrap gap-2">
                      {day.destinationIds.map((destId: string) => {
                        const dObj = destinations.find((d) => d.id === destId);
                        return (
                          <span
                            key={destId}
                            className="inline-flex items-center gap-2 px-3 py-1.5 bg-teal-50 border border-teal-200 rounded-xl text-xs font-medium text-teal-900"
                          >
                            {dObj?.title || destId}
                            <button
                              type="button"
                              onClick={() =>
                                updateItineraryDayDestinationIds(
                                  day,
                                  day.destinationIds.filter((id: string) => id !== destId)
                                )
                              }
                              className="text-teal-700 hover:text-rose-600"
                            >
                              ✕
                            </button>
                          </span>
                        );
                      })}
                    </div>

                    <div className="pt-2">
                      <select
                        aria-label="Tambah Destinasi ke Itinerary"
                        onChange={(e) => {
                          if (!e.target.value) return;
                          if (!day.destinationIds.includes(e.target.value)) {
                            updateItineraryDayDestinationIds(day, [...day.destinationIds, e.target.value]);
                          }
                          e.target.value = '';
                        }}
                        className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700"
                      >
                        <option value="">+ Tambah Destinasi dari Katalog...</option>
                        {destinations.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title} ({d.city})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: PREPARATION */}
      {activeTab === 'preparation' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-900">Checklist Persiapan Perjalanan</h3>
            <button
              type="button"
              onClick={() => setPrepModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Tambah Item
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {(
              [
                {id: 'dokumen', label: 'Dokumen & Identitas'},
                {id: 'pakaian', label: 'Pakaian & Sandang'},
                {id: 'gadget', label: 'Gadget & Elektronik'},
                {id: 'personal', label: 'Personal Essentials'},
                {id: 'kesehatan', label: 'Kesehatan & P3K'},
                {id: 'lainnya', label: 'Lainnya'},
              ] as const
            ).map((cat) => {
              const catItems = preparationItems.filter((i) => i.category === cat.id);
              return (
                <div key={cat.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h4 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
                    {cat.label} ({catItems.filter((i) => i.completed).length}/{catItems.length})
                  </h4>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {catItems.length === 0 ? (
                      <p className="text-xs text-slate-400">Belum ada item.</p>
                    ) : (
                      catItems.map((item) => (
                        <div key={item.id} className="flex items-center justify-between gap-2 group">
                          <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={item.completed}
                              onChange={() => togglePrep(item)}
                              className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500"
                            />
                            <span className={item.completed ? 'line-through text-slate-400' : ''}>
                              {item.title}
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => deletePrep(item.id)}
                            className="opacity-0 group-hover:opacity-100 text-rose-600 hover:text-rose-800 text-xs"
                          >
                            ✕
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {prepModalOpen && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
                <h3 className="text-lg font-bold text-slate-900">Tambah Checklist Persiapan</h3>
                <form onSubmit={handleAddPrep} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Kategori</label>
                    <select
                      value={prepCategory}
                      onChange={(e) => setPrepCategory(e.target.value as PreparationItem['category'])}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    >
                      <option value="dokumen">Dokumen</option>
                      <option value="pakaian">Pakaian</option>
                      <option value="gadget">Gadget</option>
                      <option value="personal">Personal</option>
                      <option value="kesehatan">Kesehatan</option>
                      <option value="lainnya">Lainnya</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Nama Item</label>
                    <input
                      type="text"
                      required
                      value={prepTitle}
                      onChange={(e) => setPrepTitle(e.target.value)}
                      placeholder="Contoh: KTP & Paspor"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setPrepModalOpen(false)}
                      className="px-3 py-2 text-xs font-semibold bg-slate-100 rounded-xl"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-xl"
                    >
                      Tambah
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: WISHLIST */}
      {activeTab === 'wishlist' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-900">Wishlist Tempat, Kuliner & Aktivitas</h3>
            <button
              type="button"
              onClick={() => setWishModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Tambah Wishlist
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {wishlistItems.length === 0 ? (
              <div className="col-span-2 bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-500 text-sm">
                Belum ada wishlist untuk perjalanan ini.
              </div>
            ) : (
              wishlistItems.map((item) => (
                <div key={item.id} className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={item.completed}
                      onChange={() => toggleWish(item)}
                      className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500"
                    />
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md">
                        {item.category}
                      </span>
                      <h4 className={`text-sm font-bold text-slate-900 mt-1 ${item.completed ? 'line-through text-slate-400' : ''}`}>
                        {item.title}
                      </h4>
                      {item.estimatedCost && item.estimatedCost > 0 && (
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          Est: {formatIdr(item.estimatedCost)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteWish(item.id)}
                    className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </div>

          {wishModalOpen && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
                <h3 className="text-lg font-bold text-slate-900">Tambah Wishlist Baru</h3>
                <form onSubmit={handleAddWish} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Kategori</label>
                    <select
                      value={wishCategory}
                      onChange={(e) => setWishCategory(e.target.value as WishlistItem['category'])}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    >
                      <option value="kuliner">Kuliner</option>
                      <option value="aktivitas">Aktivitas</option>
                      <option value="belanja">Belanja</option>
                      <option value="tempat">Tempat / Spot Foto</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Nama Wishlist</label>
                    <input
                      type="text"
                      required
                      value={wishTitle}
                      onChange={(e) => setWishTitle(e.target.value)}
                      placeholder="Contoh: Makan Gudeg Yu Djum"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Estimasi Biaya (IDR)</label>
                    <input
                      type="number"
                      step={10000}
                      value={wishCost}
                      onChange={(e) => setWishCost(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setWishModalOpen(false)}
                      className="px-3 py-2 text-xs font-semibold bg-slate-100 rounded-xl"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-xl"
                    >
                      Tambah
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: FINANCE */}
      {activeTab === 'finance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-1">
              <span className="text-xs text-slate-500">Target Budget</span>
              <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatIdr(trip.targetBudget)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-1">
              <span className="text-xs text-slate-500">Total Pengeluaran</span>
              <div className="font-mono text-2xl font-bold text-teal-800 tabular-nums">
                {formatIdr(totalSpent)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-1">
              <span className="text-xs text-slate-500">Sisa Budget</span>
              <div className={`font-mono text-2xl font-bold tabular-nums ${budgetRemaining < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                {formatIdr(budgetRemaining)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-900">Catatan Pengeluaran</h3>
            <button
              type="button"
              onClick={() => setExpModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Catat Pengeluaran
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {expenses.length === 0 ? (
              <div className="p-12 text-center text-slate-500 text-sm">Belum ada catatan pengeluaran.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {expenses.map((exp) => (
                  <div key={exp.id} className="p-4 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-slate-100 text-slate-700">
                          {exp.category}
                        </span>
                        <span className="text-xs text-slate-400">{exp.date}</span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900">{exp.title}</h4>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatIdr(exp.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteExpense(exp.id)}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {expModalOpen && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
                <h3 className="text-lg font-bold text-slate-900">Catat Pengeluaran Baru</h3>
                <form onSubmit={handleAddExpense} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Kategori</label>
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value as ExpenseEntry['category'])}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    >
                      <option value="transportasi">Transportasi</option>
                      <option value="penginapan">Penginapan</option>
                      <option value="makanan">Makanan & Minuman</option>
                      <option value="aktivitas">Aktivitas & Tiket</option>
                      <option value="belanja">Belanja & Oleh-oleh</option>
                      <option value="lainnya">Lainnya</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Keterangan</label>
                    <input
                      type="text"
                      required
                      value={expTitle}
                      onChange={(e) => setExpTitle(e.target.value)}
                      placeholder="Contoh: Tiket Masuk Candi Borobudur"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">Jumlah (IDR)</label>
                      <input
                        type="number"
                        step={10000}
                        required
                        value={expAmount}
                        onChange={(e) => setExpAmount(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">Tanggal</label>
                      <input
                        type="date"
                        required
                        value={expDate}
                        onChange={(e) => setExpDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setExpModalOpen(false)}
                      className="px-3 py-2 text-xs font-semibold bg-slate-100 rounded-xl"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-xl"
                    >
                      Simpan
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: JOURNAL */}
      {activeTab === 'journal' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-900">Jurnal & Catatan Perjalanan</h3>
            <button
              type="button"
              onClick={() => setJournalModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Tulis Jurnal
            </button>
          </div>

          <div className="space-y-4">
            {journalEntries.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-500 text-sm">
                Belum ada catatan jurnal.
              </div>
            ) : (
              journalEntries.map((j) => (
                <div key={j.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-teal-50 text-teal-800">
                        Mood: {j.mood}
                      </span>
                      <span className="text-xs text-slate-400">{j.date}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteJournal(j.id)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  <h4 className="text-base font-bold text-slate-900">{j.title}</h4>
                  {j.photoUrl && (
                    <div className="relative rounded-xl overflow-hidden max-h-80 border border-slate-100 bg-slate-50">
                      <img
                        src={j.photoUrl}
                        alt={j.title}
                        className="w-full h-full object-cover max-h-80"
                        loading="lazy"
                      />
                    </div>
                  )}
                  <p className="text-sm text-slate-600 whitespace-pre-wrap">{j.content}</p>
                </div>
              ))
            )}
          </div>

          {journalModalOpen && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
                <h3 className="text-lg font-bold text-slate-900">Tulis Catatan Jurnal</h3>
                <form onSubmit={handleAddJournal} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Judul Jurnal</label>
                    <input
                      type="text"
                      required
                      value={journalTitle}
                      onChange={(e) => setJournalTitle(e.target.value)}
                      placeholder="Contoh: Menikmati Sunset di Parangtritis"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">Mood</label>
                      <select
                        value={journalMood}
                        onChange={(e) => setJournalMood(e.target.value as JournalEntry['mood'])}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                      >
                        <option value="happy">Happy 😊</option>
                        <option value="excited">Excited 🤩</option>
                        <option value="relaxed">Relaxed 😌</option>
                        <option value="tired">Tired 🥱</option>
                        <option value="inspired">Inspired ✨</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">Tanggal</label>
                      <input
                        type="date"
                        required
                        value={journalDate}
                        onChange={(e) => setJournalDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                      >
                      </input>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Isi Catatan</label>
                    <textarea
                      rows={4}
                      required
                      value={journalContent}
                      onChange={(e) => setJournalContent(e.target.value)}
                      placeholder="Ceritakan pengalaman dan kesan hari ini..."
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl resize-none"
                    />
                  </div>

                  {/* Photo upload section */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Foto Dokumentasi (Opsional)</label>
                    <div className="space-y-2">
                      {journalPhotoUrl ? (
                        <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50 h-44 group">
                          <img
                            src={journalPhotoUrl}
                            alt="Preview foto jurnal"
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => setJournalPhotoUrl('')}
                            className="absolute top-2 right-2 p-1.5 bg-slate-900/80 hover:bg-slate-900 text-white rounded-lg transition-colors cursor-pointer"
                            title="Hapus foto"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 hover:border-teal-500 rounded-xl p-4 cursor-pointer bg-slate-50/50 hover:bg-teal-50/20 transition-colors">
                          <Upload className="w-6 h-6 text-slate-400 mb-1" />
                          <span className="text-xs font-medium text-slate-600">
                            {journalPhotoLoading ? 'Memproses foto...' : 'Unggah foto dari galeri / perangkat'}
                          </span>
                          <span className="text-[10px] text-slate-400 mt-0.5">JPG, PNG, atau WebP (Maks 3MB)</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={journalPhotoLoading}
                            onChange={handlePhotoFileChange}
                            className="hidden"
                          />
                        </label>
                      )}
                      <div className="flex items-center gap-2">
                        <div className="h-px bg-slate-200 flex-1" />
                        <span className="text-[10px] text-slate-400 uppercase font-medium">atau URL Gambar</span>
                        <div className="h-px bg-slate-200 flex-1" />
                      </div>
                      <input
                        type="url"
                        value={journalPhotoUrl.startsWith('data:') ? '' : journalPhotoUrl}
                        onChange={(e) => setJournalPhotoUrl(e.target.value)}
                        placeholder="https://images.unsplash.com/..."
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setJournalModalOpen(false)}
                      className="px-3 py-2 text-xs font-semibold bg-slate-100 rounded-xl cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={journalPhotoLoading}
                      className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-xl cursor-pointer"
                    >
                      Simpan Jurnal
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: BOOKINGS */}
      {activeTab === 'bookings' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-900">Tiket & Reservasi</h3>
            <button
              type="button"
              onClick={() => setBookingModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Tambah Reservasi
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {bookings.length === 0 ? (
              <div className="col-span-2 bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-500 text-sm">
                Belum ada tiket atau reservasi yang dicatat.
              </div>
            ) : (
              bookings.map((b) => (
                <div key={b.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-1 rounded text-xs font-semibold uppercase bg-teal-50 text-teal-800">
                      {b.type}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteBooking(b.id)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  <h4 className="text-base font-bold text-slate-900">{b.title}</h4>
                  <div className="text-xs text-slate-600 space-y-1">
                    <div>Provider: <strong className="text-slate-900">{b.provider || '-'}</strong></div>
                    <div>Kode Booking: <strong className="font-mono text-slate-900">{b.confirmationCode || '-'}</strong></div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500">{b.dateTime}</span>
                    <span className="font-mono font-semibold text-slate-900">{formatIdr(b.cost)}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          {bookingModalOpen && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
                <h3 className="text-lg font-bold text-slate-900">Tambah Reservasi Baru</h3>
                <form onSubmit={handleAddBooking} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Tipe Reservasi</label>
                    <select
                      value={bookingType}
                      onChange={(e) => setBookingType(e.target.value as BookingRecord['type'])}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    >
                      <option value="flight">Pesawat (Flight)</option>
                      <option value="train">Kereta (Train)</option>
                      <option value="hotel">Hotel / Penginapan</option>
                      <option value="car">Rental Mobil</option>
                      <option value="ticket">Tiket Wisata</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Judul / Nama Reservasi</label>
                    <input
                      type="text"
                      required
                      value={bookingTitle}
                      onChange={(e) => setBookingTitle(e.target.value)}
                      placeholder="Contoh: Tiket Kereta Argo Wilis"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">Provider / Maskapai</label>
                      <input
                        type="text"
                        value={bookingProvider}
                        onChange={(e) => setBookingProvider(e.target.value)}
                        placeholder="KAI / Garuda"
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">Kode Booking</label>
                      <input
                        type="text"
                        value={bookingCode}
                        onChange={(e) => setBookingCode(e.target.value)}
                        placeholder="ABC123XYZ"
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-mono"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Biaya (IDR)</label>
                    <input
                      type="number"
                      step={10000}
                      value={bookingCost}
                      onChange={(e) => setBookingCost(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setBookingModalOpen(false)}
                      className="px-3 py-2 text-xs font-semibold bg-slate-100 rounded-xl"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-xl"
                    >
                      Simpan
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
