import React, {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {onAuthStateChanged, type User} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowRight,
  Bookmark,
  CalendarPlus,
  Compass,
  Flame,
  Map as MapIcon,
  RotateCcw,
  Scale,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import {AdminDashboard, type AdminSession} from './components/AdminDashboard';
import {DestinationCard} from './components/DestinationCard';
import {DestinationComparisonModal} from './components/DestinationComparisonModal';
import {DestinationDetailModal} from './components/DestinationDetailModal';
import {Header, type AppSection} from './components/Header';
import {ItineraryPlanner} from './components/ItineraryPlanner';
import {ReviewsHub} from './components/ReviewsHub';
import {TravelHubView} from './components/TravelHubView';
import {TripWorkspace} from './components/TripWorkspace';
import {Trip} from './types/travel';
import {
  ADMIN_ROOT_EMAIL,
  auth,
  buildItineraryDayPayload,
  db,
  handleFirestoreError,
  OperationType,
  recordDestinationEngagement,
  removeDestinationEngagement,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  ACTIVITY_OPTIONS,
  BUDGET_OPTIONS,
  CATEGORY_OPTIONS,
  formatIdr,
  getCategoryLabel,
  getDefaultCoverForCategory,
  HERO_IMAGE_URL,
  type BudgetTier,
  type Destination,
  type DestinationEngagement,
  type HolidayCategory,
  type ItineraryDay,
  type Review,
} from './types/travel';

const LazyExploreMap = lazy(() =>
  import('./components/ExploreMap').then((m) => ({default: m.ExploreMap}))
);

type SortOption = 'rating' | 'budget-asc' | 'budget-desc' | 'latest';

export default function App() {

  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [isAdminDoc, setIsAdminDoc] = useState(false);

  // Admin custom username/password session (in-memory Bearer token only)
  const [adminSession, setAdminSession] = useState<AdminSession | null>(null);

  // Navigation & selection
  const [activeSection, setActiveSection] = useState<AppSection>(() => {
    if (
      typeof window !== 'undefined' &&
      (window.location.hash === '#admin' || window.location.pathname === '/admin')
    ) {
      return 'admin';
    }
    return 'jelajah';
  });
  const [activeTripWorkspace, setActiveTripWorkspace] = useState<Trip | null>(null);
  const [selectedDestinationId, setSelectedDestinationId] = useState<string | null>(
    null
  );
  const [modalDestination, setModalDestination] = useState<Destination | null>(
    null
  );

  // Firestore data
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [destinationsLoading, setDestinationsLoading] = useState(true);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [engagements, setEngagements] = useState<DestinationEngagement[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [pendingDeepLinkDestId, setPendingDeepLinkDestId] = useState<string | null>(
    () => {
      if (typeof window === 'undefined') return null;
      return new URLSearchParams(window.location.search).get('dest');
    }
  );
  const [firestoreDays, setFirestoreDays] = useState<ItineraryDay[]>([]);
  const [localDays, setLocalDays] = useState<ItineraryDay[]>([
    {
      id: 'day_1',
      dayNumber: 1,
      title: 'Eksplorasi Hari Pertama',
      destinationIds: [],
      notes: '',
    },
  ]);

  // Filter controls
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<
    HolidayCategory | 'all'
  >('all');
  const [selectedBudget, setSelectedBudget] = useState<BudgetTier | 'all'>(
    'all'
  );
  const [selectedActivities, setSelectedActivities] = useState<string[]>([]);
  const [onlySaved, setOnlySaved] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('rating');
  const [showMapSplit, setShowMapSplit] = useState(true);

  // Side-by-side comparison state (max 3 destinations)
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [compareLimitNotice, setCompareLimitNotice] = useState(false);

  const explorerSectionRef = useRef<HTMLDivElement | null>(null);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser && nextUser.emailVerified) {
        if (nextUser.email === ADMIN_ROOT_EMAIL) {
          setIsAdminDoc(true);
        } else {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
            setIsAdminDoc(adminSnap.exists());
          } catch {
            setIsAdminDoc(false);
          }
        }
      } else {
        setIsAdminDoc(false);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Sync #admin hash routing
  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#admin') {
        setActiveSection('admin');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const isRootAdminToken = Boolean(
    user && user.emailVerified && user.email === ADMIN_ROOT_EMAIL
  );
  const isFirestoreAdmin = isRootAdminToken || isAdminDoc;
  const isAdminAuthenticated = Boolean(adminSession);

  // Subscribe to destinations
  useEffect(() => {
    if (!authReady) return;

    setDestinationsLoading(true);
    const destQuery =
      isAdminAuthenticated && isRootAdminToken
        ? collection(db, 'destinations')
        : query(collection(db, 'destinations'), where('status', '==', 'active'));

    const unsub = onSnapshot(
      destQuery,
      (snapshot) => {
        const items: Destination[] = snapshot.docs.map((d) => {
          const data = d.data() as Omit<Destination, 'id'>;
          return {id: d.id, ...data};
        });
        setDestinations(items);
        setDestinationsLoading(false);
      },
      (error) => {
        setDestinationsLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'destinations');
      }
    );

    return () => unsub();
  }, [authReady, isAdminAuthenticated, isRootAdminToken]);

  // Subscribe to reviews
  useEffect(() => {
    const reviewsQuery = query(
      collection(db, 'reviews'),
      where('rating', '>=', 1)
    );

    const unsub = onSnapshot(
      reviewsQuery,
      (snapshot) => {
        const items: Review[] = snapshot.docs.map((d) => {
          const data = d.data() as Omit<Review, 'id'>;
          return {id: d.id, ...data};
        });
        items.sort((a, b) => {
          const tA = a.createdAt?.toMillis?.() ?? 0;
          const tB = b.createdAt?.toMillis?.() ?? 0;
          return tB - tA;
        });
        setReviews(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'reviews');
      }
    );

    return () => unsub();
  }, []);

  // Subscribe to destination engagements (saves & itinerary additions) for Trending Now
  useEffect(() => {
    let saveItems: DestinationEngagement[] = [];
    let itineraryItems: DestinationEngagement[] = [];

    const syncMerged = () => {
      setEngagements([...saveItems, ...itineraryItems]);
    };

    const saveQuery = query(
      collection(db, 'destinationEngagements'),
      where('action', '==', 'save')
    );
    const itineraryQuery = query(
      collection(db, 'destinationEngagements'),
      where('action', '==', 'itinerary')
    );

    const unsubSave = onSnapshot(
      saveQuery,
      (snapshot) => {
        saveItems = snapshot.docs.map((d) => {
          const data = d.data() as Omit<DestinationEngagement, 'id'>;
          return {id: d.id, ...data};
        });
        syncMerged();
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          'destinationEngagements'
        );
      }
    );

    const unsubItinerary = onSnapshot(
      itineraryQuery,
      (snapshot) => {
        itineraryItems = snapshot.docs.map((d) => {
          const data = d.data() as Omit<DestinationEngagement, 'id'>;
          return {id: d.id, ...data};
        });
        syncMerged();
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          'destinationEngagements'
        );
      }
    );

    return () => {
      unsubSave();
      unsubItinerary();
    };
  }, []);

  // Subscribe to user's private saved bookmarks
  useEffect(() => {
    if (!user || !user.emailVerified) {
      setSavedIds([]);
      setOnlySaved(false);
      return;
    }

    const prefRef = doc(db, 'users', user.uid, 'private', 'preferences');
    const unsub = onSnapshot(
      prefRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data() as {savedDestinationIds?: string[]};
          setSavedIds(
            Array.isArray(data.savedDestinationIds) ? data.savedDestinationIds : []
          );
        } else {
          setSavedIds([]);
        }
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.GET,
          `users/${user.uid}/private/preferences`
        );
      }
    );

    return () => unsub();
  }, [user]);

  // Subscribe to user's private day-by-day itinerary
  useEffect(() => {
    if (!user || !user.emailVerified) {
      setFirestoreDays([]);
      return;
    }

    const daysCol = collection(db, 'users', user.uid, 'itineraryDays');
    const unsub = onSnapshot(
      daysCol,
      (snapshot) => {
        const items: ItineraryDay[] = snapshot.docs.map((d) => {
          const data = d.data() as Omit<ItineraryDay, 'id'>;
          return {
            id: d.id,
            dayNumber: Number(data.dayNumber) || 1,
            title: data.title || 'Hari Perjalanan',
            destinationIds: Array.isArray(data.destinationIds)
              ? data.destinationIds
              : [],
            notes: typeof data.notes === 'string' ? data.notes : '',
            updatedAt: data.updatedAt ?? null,
          };
        });
        items.sort((a, b) => a.dayNumber - b.dayNumber);
        setFirestoreDays(items);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${user.uid}/itineraryDays`
        );
      }
    );

    return () => unsub();
  }, [user]);

  const itineraryDays = useMemo(() => {
    if (user && user.emailVerified) {
      return firestoreDays.length > 0 ? firestoreDays : localDays;
    }
    return localDays;
  }, [user, firestoreDays, localDays]);

  const itineraryDestinationSet = useMemo(() => {
    const set = new Set<string>();
    itineraryDays.forEach((d) => d.destinationIds.forEach((id) => set.add(id)));
    return set;
  }, [itineraryDays]);

  const handleSignIn = useCallback(async () => {
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch {
      // popup closed or blocked
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
  }, []);

  const handleToggleSave = useCallback(
    async (destinationId: string) => {
      if (!user) {
        void handleSignIn();
        return;
      }
      const wasSaved = savedIds.includes(destinationId);
      const nextIds = wasSaved
        ? savedIds.filter((id) => id !== destinationId)
        : [destinationId, ...savedIds].slice(0, 50);

      const prefRef = doc(db, 'users', user.uid, 'private', 'preferences');
      try {
        await setDoc(prefRef, {
          savedDestinationIds: nextIds,
          updatedAt: serverTimestamp(),
        });
        if (user.emailVerified) {
          if (wasSaved) {
            void removeDestinationEngagement(destinationId, user.uid, 'save');
          } else {
            void recordDestinationEngagement(destinationId, user.uid, 'save');
          }
        }
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.WRITE,
          `users/${user.uid}/private/preferences`
        );
      }
    },
    [user, savedIds, handleSignIn]
  );

  const handleCreateItineraryDay = useCallback(
    async (initialDestId?: string): Promise<string> => {
      const nextDayNum =
        itineraryDays.reduce((max, d) => Math.max(max, d.dayNumber), 0) + 1;
      const clampedNum = Math.min(30, nextDayNum);
      const newDayId = `day_${Date.now()}`;
      const newDay: ItineraryDay = {
        id: newDayId,
        dayNumber: clampedNum,
        title: `Rencana Hari ${clampedNum}`,
        destinationIds: initialDestId ? [initialDestId] : [],
        notes: '',
      };

      if (user && user.emailVerified) {
        if (firestoreDays.length === 0 && localDays.length > 0) {
          const firstLocal = localDays[0];
          const firstRef = doc(
            db,
            'users',
            user.uid,
            'itineraryDays',
            firstLocal.id
          );
          try {
            await setDoc(firstRef, buildItineraryDayPayload(firstLocal));
          } catch (error) {
            handleFirestoreError(
              error,
              OperationType.CREATE,
              `users/${user.uid}/itineraryDays/${firstLocal.id}`
            );
          }
        }
        const ref = doc(db, 'users', user.uid, 'itineraryDays', newDayId);
        try {
          await setDoc(ref, buildItineraryDayPayload(newDay));
          if (initialDestId) {
            void recordDestinationEngagement(initialDestId, user.uid, 'itinerary');
          }
        } catch (error) {
          handleFirestoreError(
            error,
            OperationType.CREATE,
            `users/${user.uid}/itineraryDays/${newDayId}`
          );
        }
      } else {
        setLocalDays((prev) => [...prev, newDay]);
      }
      return newDayId;
    },
    [itineraryDays, firestoreDays.length, localDays, user]
  );

  const handleUpdateItineraryDay = useCallback(
    async (
      dayId: string,
      patch: {title?: string; notes?: string; destinationIds?: string[]}
    ): Promise<void> => {
      const existing = itineraryDays.find((d) => d.id === dayId);
      if (!existing) return;

      const updated: ItineraryDay = {
        ...existing,
        title: patch.title !== undefined ? patch.title : existing.title,
        notes: patch.notes !== undefined ? patch.notes : existing.notes,
        destinationIds:
          patch.destinationIds !== undefined
            ? patch.destinationIds
            : existing.destinationIds,
      };

      if (user && user.emailVerified) {
        const ref = doc(db, 'users', user.uid, 'itineraryDays', dayId);
        try {
          await setDoc(ref, buildItineraryDayPayload(updated));
          if (patch.destinationIds !== undefined) {
            const addedIds = patch.destinationIds.filter(
              (id) => !existing.destinationIds.includes(id)
            );
            addedIds.forEach((id) => {
              void recordDestinationEngagement(id, user.uid, 'itinerary');
            });
          }
        } catch (error) {
          handleFirestoreError(
            error,
            OperationType.WRITE,
            `users/${user.uid}/itineraryDays/${dayId}`
          );
        }
      } else {
        setLocalDays((prev) =>
          prev.map((d) => (d.id === dayId ? updated : d))
        );
      }
    },
    [itineraryDays, user]
  );

  const handleDeleteItineraryDay = useCallback(
    async (dayId: string): Promise<void> => {
      if (itineraryDays.length <= 1) return;
      if (user && user.emailVerified) {
        const ref = doc(db, 'users', user.uid, 'itineraryDays', dayId);
        try {
          await deleteDoc(ref);
        } catch (error) {
          handleFirestoreError(
            error,
            OperationType.DELETE,
            `users/${user.uid}/itineraryDays/${dayId}`
          );
        }
      } else {
        setLocalDays((prev) => prev.filter((d) => d.id !== dayId));
      }
    },
    [itineraryDays.length, user]
  );

  const handleReorderItineraryDays = useCallback(
    async (orderedDayIds: string[]): Promise<void> => {
      const dayById = new Map(itineraryDays.map((d) => [d.id, d]));
      const reordered: ItineraryDay[] = [];
      orderedDayIds.forEach((id) => {
        const found = dayById.get(id);
        if (found) {
          reordered.push({
            ...found,
            dayNumber: Math.min(30, reordered.length + 1),
          });
          dayById.delete(id);
        }
      });
      dayById.forEach((remaining) => {
        reordered.push({
          ...remaining,
          dayNumber: Math.min(30, reordered.length + 1),
        });
      });

      if (user && user.emailVerified) {
        const batch = writeBatch(db);
        reordered.forEach((day) => {
          const ref = doc(db, 'users', user.uid, 'itineraryDays', day.id);
          batch.set(ref, buildItineraryDayPayload(day));
        });
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(
            error,
            OperationType.WRITE,
            `users/${user.uid}/itineraryDays`
          );
        }
      } else {
        setLocalDays(reordered);
      }
    },
    [itineraryDays, user]
  );

  const handleAddToItineraryDay = useCallback(
    async (destinationId: string, dayId: string): Promise<void> => {
      const target = itineraryDays.find((d) => d.id === dayId);
      if (!target) {
        await handleCreateItineraryDay(destinationId);
        return;
      }
      if (target.destinationIds.includes(destinationId)) return;
      await handleUpdateItineraryDay(dayId, {
        destinationIds: [...target.destinationIds, destinationId].slice(0, 15),
      });
    },
    [itineraryDays, handleCreateItineraryDay, handleUpdateItineraryDay]
  );

  const handleQuickAddItinerary = useCallback(
    async (destinationId: string): Promise<void> => {
      if (itineraryDestinationSet.has(destinationId)) {
        setActiveSection('itinerary');
        return;
      }
      const firstDay = itineraryDays[0];
      if (!firstDay) {
        await handleCreateItineraryDay(destinationId);
      } else {
        await handleAddToItineraryDay(destinationId, firstDay.id);
      }
    },
    [
      itineraryDestinationSet,
      itineraryDays,
      handleCreateItineraryDay,
      handleAddToItineraryDay,
    ]
  );

  // Aggregate review stats per destination
  const reviewStats = useMemo(() => {
    const map: Record<string, {avg: number; count: number; sum: number}> = {};
    reviews.forEach((rev) => {
      if (!map[rev.destinationId]) {
        map[rev.destinationId] = {avg: 0, count: 0, sum: 0};
      }
      map[rev.destinationId].sum += rev.rating;
      map[rev.destinationId].count += 1;
      map[rev.destinationId].avg =
        map[rev.destinationId].sum / map[rev.destinationId].count;
    });
    return map;
  }, [reviews]);

  const activeDestinations = useMemo(
    () => destinations.filter((d) => d.status === 'active'),
    [destinations]
  );

  // Open shared destination deep link (?dest=<id>) once destinations load
  useEffect(() => {
    if (!pendingDeepLinkDestId || activeDestinations.length === 0) return;
    const match = activeDestinations.find((d) => d.id === pendingDeepLinkDestId);
    if (match) {
      setModalDestination(match);
      setSelectedDestinationId(match.id);
    }
    setPendingDeepLinkDestId(null);
  }, [pendingDeepLinkDestId, activeDestinations]);

  const openDestinationDetail = useCallback((dest: Destination) => {
    setModalDestination(dest);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('dest', dest.id);
      window.history.replaceState(null, '', url.toString());
    }
  }, []);

  const closeDestinationDetail = useCallback(() => {
    setModalDestination(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('dest')) {
        url.searchParams.delete('dest');
        window.history.replaceState(null, '', url.toString());
      }
    }
  }, []);

  // Compute Trending Now destinations (highest recent saves + itinerary additions)
  const trendingDestinations = useMemo(() => {
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const metrics: Record<
      string,
      {
        recentSaves: number;
        recentItineraries: number;
        totalSaves: number;
        totalItineraries: number;
        latestMs: number;
      }
    > = {};

    engagements.forEach((eng) => {
      if (!metrics[eng.destinationId]) {
        metrics[eng.destinationId] = {
          recentSaves: 0,
          recentItineraries: 0,
          totalSaves: 0,
          totalItineraries: 0,
          latestMs: 0,
        };
      }
      const createdMs = eng.createdAt?.toMillis?.() ?? Date.now();
      const isRecent = createdMs >= thirtyDaysAgo;
      if (eng.action === 'save') {
        metrics[eng.destinationId].totalSaves += 1;
        if (isRecent) metrics[eng.destinationId].recentSaves += 1;
      } else if (eng.action === 'itinerary') {
        metrics[eng.destinationId].totalItineraries += 1;
        if (isRecent) metrics[eng.destinationId].recentItineraries += 1;
      }
      if (createdMs > metrics[eng.destinationId].latestMs) {
        metrics[eng.destinationId].latestMs = createdMs;
      }
    });

    return activeDestinations
      .map((dest) => {
        const m = metrics[dest.id] ?? {
          recentSaves: 0,
          recentItineraries: 0,
          totalSaves: 0,
          totalItineraries: 0,
          latestMs: 0,
        };
        const recentTotal = m.recentSaves + m.recentItineraries;
        const allTotal = m.totalSaves + m.totalItineraries;
        const avgRating = reviewStats[dest.id]?.avg ?? 0;
        return {
          destination: dest,
          recentSaves: m.recentSaves,
          recentItineraries: m.recentItineraries,
          recentTotal,
          allTotal,
          latestMs: m.latestMs,
          avgRating,
        };
      })
      .sort((a, b) => {
        if (b.recentTotal !== a.recentTotal) return b.recentTotal - a.recentTotal;
        if (b.allTotal !== a.allTotal) return b.allTotal - a.allTotal;
        if (b.latestMs !== a.latestMs) return b.latestMs - a.latestMs;
        return b.avgRating - a.avgRating;
      })
      .slice(0, 3);
  }, [activeDestinations, engagements, reviewStats]);

  const filteredDestinations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeDestinations.filter((dest) => {
      if (selectedCategory !== 'all' && dest.category !== selectedCategory) {
        return false;
      }
      if (selectedBudget !== 'all' && dest.budgetTier !== selectedBudget) {
        return false;
      }
      if (
        selectedActivities.length > 0 &&
        !selectedActivities.every((act) => dest.activities.includes(act))
      ) {
        return false;
      }
      if (onlySaved && !savedIds.includes(dest.id)) {
        return false;
      }
      if (q) {
        const haystack = `${dest.title} ${dest.city} ${dest.region} ${dest.address} ${getCategoryLabel(dest.category)} ${dest.description} ${dest.activities.join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'budget-asc') return a.estimatedCostIdr - b.estimatedCostIdr;
      if (sortBy === 'budget-desc') return b.estimatedCostIdr - a.estimatedCostIdr;
      if (sortBy === 'latest') {
        return (
          (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
      }
      const rA = reviewStats[a.id]?.avg ?? 0;
      const rB = reviewStats[b.id]?.avg ?? 0;
      return rB - rA;
    });
  }, [
    activeDestinations,
    searchQuery,
    selectedCategory,
    selectedBudget,
    selectedActivities,
    onlySaved,
    savedIds,
    sortBy,
    reviewStats,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCategory !== 'all' ||
    selectedBudget !== 'all' ||
    selectedActivities.length > 0 ||
    onlySaved;

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedBudget('all');
    setSelectedActivities([]);
    setOnlySaved(false);
  };

  const toggleActivityFilter = (activity: string) => {
    setSelectedActivities((prev) =>
      prev.includes(activity)
        ? prev.filter((item) => item !== activity)
        : [...prev, activity]
    );
  };

  const handleFocusOnMap = (dest: Destination) => {
    setSelectedDestinationId(dest.id);
    if (activeSection !== 'peta') {
      setShowMapSplit(true);
    }
  };

  const comparedDestinations = useMemo(
    () =>
      compareIds
        .map((id) => activeDestinations.find((d) => d.id === id))
        .filter((d): d is Destination => Boolean(d)),
    [compareIds, activeDestinations]
  );

  const handleToggleCompare = useCallback((destinationId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(destinationId)) {
        setCompareLimitNotice(false);
        return prev.filter((id) => id !== destinationId);
      }
      if (prev.length >= 3) {
        setCompareLimitNotice(true);
        window.setTimeout(() => setCompareLimitNotice(false), 3200);
        return prev;
      }
      setCompareLimitNotice(false);
      return [...prev, destinationId];
    });
  }, []);

  const handleAddCompareDestination = useCallback((destinationId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(destinationId) || prev.length >= 3) return prev;
      return [...prev, destinationId];
    });
  }, []);

  const handleRemoveCompareDestination = useCallback((destinationId: string) => {
    setCompareIds((prev) => prev.filter((id) => id !== destinationId));
    setCompareLimitNotice(false);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header
        activeSection={activeSection}
        onNavigate={setActiveSection}
        user={user}
        isAdmin={isAdminAuthenticated}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        authLoading={authLoading}
      />

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-8 space-y-10">
        {/* SECTION 1: JELAJAH */}
        {activeSection === 'jelajah' && (
          <div key="jelajah" className="section-fade-in space-y-10">
            {/* Editorial Split Hero */}
            <section className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <p className="text-xs font-semibold tracking-wide text-teal-800">
                      Direktori Wisata Terkurasi · Indonesia
                    </p>
                    <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold text-slate-900 leading-[1.15]">
                      Temukan Destinasi Wisata Sesuai Budget dan Minat Anda
                    </h1>
                    <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                      Jelajahi rekomendasi tempat wisata yang dikelola langsung oleh kurator, lengkap dengan estimasi biaya harian, titik peta interaktif, dan ulasan jujur wisatawan.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        explorerSectionRef.current?.scrollIntoView({
                          behavior: 'smooth',
                        })
                      }
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Mulai Cari Destinasi
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSection('peta')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <MapIcon className="w-4 h-4" aria-hidden="true" />
                      Buka Peta Wisata
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6 min-h-[260px] lg:min-h-[380px] bg-slate-100">
                  <img
                    src={HERO_IMAGE_URL}
                    alt="Panorama pesisir kepulauan Indonesia dengan perahu kayu dan tebing hijau"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              {/* 4-Column Summary Strip below Hero Split */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
                  <span className="text-xs text-slate-500">Destinasi Terkurasi</span>
                  <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {activeDestinations.length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
                  <span className="text-xs text-slate-500">Kategori Liburan</span>
                  <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {CATEGORY_OPTIONS.length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
                  <span className="text-xs text-slate-500">Pilihan Aktivitas</span>
                  <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {ACTIVITY_OPTIONS.length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
                  <span className="text-xs text-slate-500">Ulasan Wisatawan</span>
                  <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {reviews.length}
                  </div>
                </div>
              </div>
            </section>

            {/* Trending Now Showcase */}
            {trendingDestinations.length > 0 && (
              <section className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
                      <Flame className="w-5 h-5 text-amber-600" aria-hidden="true" />
                      Trending Now — Paling Diminati Wisatawan
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600">
                      Destinasi dengan jumlah simpan favorit dan penambahan itinerary terbanyak dalam 30 hari terakhir.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection('itinerary')}
                    className="text-xs font-semibold text-teal-800 hover:underline self-start sm:self-auto cursor-pointer"
                  >
                    Susun Itinerary Anda →
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {trendingDestinations.map((item, idx) => {
                    const {destination, recentSaves, recentItineraries, avgRating} = item;
                    const coverSrc =
                      destination.imageUrl ||
                      getDefaultCoverForCategory(destination.category);
                    return (
                      <article
                        key={destination.id}
                        className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5"
                      >
                        <div>
                          <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
                            <img
                              src={coverSrc}
                              alt={`${destination.title} di ${destination.city}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-slate-900/85 text-white font-mono text-xs font-semibold tabular-nums">
                              #{idx + 1} Trending
                            </div>
                          </div>

                          <div className="p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                              <span className="truncate">
                                <span className="font-medium text-teal-800">
                                  {getCategoryLabel(destination.category)}
                                </span>
                                {' · '}
                                {destination.city}
                              </span>
                              {avgRating > 0 && (
                                <span className="inline-flex items-center gap-1 font-semibold text-slate-800 tabular-nums shrink-0">
                                  <Star
                                    className="w-3.5 h-3.5 fill-amber-500 text-amber-500"
                                    aria-hidden="true"
                                  />
                                  {avgRating.toFixed(1)}
                                </span>
                              )}
                            </div>

                            <h3 className="text-base font-semibold text-slate-900 line-clamp-1">
                              {destination.title}
                            </h3>

                            <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums pt-1">
                              <span className="inline-flex items-center gap-1">
                                <Bookmark className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                                <strong className="font-semibold text-slate-900">
                                  {recentSaves}
                                </strong>{' '}
                                disimpan
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <CalendarPlus className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                                <strong className="font-semibold text-slate-900">
                                  {recentItineraries}
                                </strong>{' '}
                                itinerary
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="px-4 pb-4 pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                          <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {formatIdr(destination.estimatedCostIdr)}
                            <span className="font-sans font-normal text-slate-500"> / hari</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => openDestinationDetail(destination)}
                            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                          >
                            Lihat Detail
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Filter & Explorer Toolbar */}
            <section ref={explorerSectionRef} className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="relative flex-1">
                    <Search
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari destinasi, kota, provinsi, atau aktivitas..."
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      aria-label="Urutkan destinasi"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                      className="px-3.5 py-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-teal-700"
                    >
                      <option value="rating">Rating Tertinggi</option>
                      <option value="budget-asc">Budget Terendah</option>
                      <option value="budget-desc">Budget Tertinggi</option>
                      <option value="latest">Terbaru Ditambahkan</option>
                    </select>

                    {user && (
                      <button
                        type="button"
                        onClick={() => setOnlySaved((p) => !p)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                          onlySaved
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                        Tersimpan ({savedIds.length})
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setCompareModalOpen(true)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                        compareIds.length > 0
                          ? 'bg-teal-50 border-teal-300 text-teal-900 hover:bg-teal-100'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                      Bandingkan ({compareIds.length}/3)
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowMapSplit((p) => !p)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                        showMapSplit
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      {showMapSplit ? 'Sembunyikan Peta' : 'Tampilkan Peta'}
                    </button>
                  </div>
                </div>

                {/* Holiday Category Filter */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                      Kategori Liburan
                    </span>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:underline cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Reset Filter
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('all')}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                        selectedCategory === 'all'
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Semua Kategori
                    </button>
                    {CATEGORY_OPTIONS.map((cat) => (
                      <button
                        key={cat.value}
                        type="button"
                        onClick={() => setSelectedCategory(cat.value)}
                        className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                          selectedCategory === cat.value
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Budget & Activity Preferences */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t border-slate-100">
                  <div className="lg:col-span-5 space-y-2">
                    <span className="text-xs font-semibold text-slate-700 block">
                      Rentang Budget Harian
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedBudget('all')}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                          selectedBudget === 'all'
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Semua Budget
                      </button>
                      {BUDGET_OPTIONS.map((b) => (
                        <button
                          key={b.value}
                          type="button"
                          onClick={() => setSelectedBudget(b.value)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                            selectedBudget === b.value
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {b.label} ({b.rangeLabel.replace(' / hari', '')})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="lg:col-span-7 space-y-2">
                    <span className="text-xs font-semibold text-slate-700 block">
                      Preferensi Kegiatan Pengguna
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {ACTIVITY_OPTIONS.map((act) => {
                        const active = selectedActivities.includes(act);
                        return (
                          <button
                            key={act}
                            type="button"
                            onClick={() => toggleActivityFilter(act)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                              active
                                ? 'bg-teal-50 border-teal-700 text-teal-800'
                                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {act}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Discovery Results + Split Map */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div
                  className={
                    showMapSplit ? 'lg:col-span-7 space-y-4' : 'lg:col-span-12 space-y-4'
                  }
                >
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      Menampilkan{' '}
                      <strong className="font-semibold text-slate-900 tabular-nums">
                        {filteredDestinations.length}
                      </strong>{' '}
                      destinasi terkurasi
                    </span>
                  </div>

                  {destinationsLoading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      {[1, 2, 3, 4].map((idx) => (
                        <div
                          key={idx}
                          className="h-80 rounded-xl bg-white border border-slate-200 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : filteredDestinations.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                      <Compass
                        className="w-8 h-8 text-slate-300 mx-auto"
                        aria-hidden="true"
                      />
                      <h3 className="text-base font-semibold text-slate-900">
                        {activeDestinations.length === 0
                          ? 'Katalog Kurasi Admin Masih Kosong'
                          : 'Tidak Ada Destinasi yang Cocok dengan Filter'}
                      </h3>
                      <p className="text-sm text-slate-500 max-w-md mx-auto">
                        {activeDestinations.length === 0
                          ? 'Katalog destinasi wisata sedang dalam proses kurasi pengelola. Silakan kembali beberapa saat lagi atau masuk ke Dashboard Admin untuk menambahkan destinasi.'
                          : 'Coba longgarkan filter kategori, budget, atau preferensi kegiatan untuk melihat lebih banyak pilihan.'}
                      </p>
                      <div className="flex items-center justify-center gap-3 pt-1">
                        {hasActiveFilters && (
                          <button
                            type="button"
                            onClick={resetFilters}
                            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                          >
                            Reset Semua Filter
                          </button>
                        )}
                        {isAdminAuthenticated && activeDestinations.length === 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveSection('admin')}
                            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                          >
                            Buka Dashboard Admin
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`grid gap-5 ${
                        showMapSplit
                          ? 'grid-cols-1 sm:grid-cols-2'
                          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                      }`}
                    >
                      {filteredDestinations.map((dest) => {
                        const stat = reviewStats[dest.id];
                        return (
                          <DestinationCard
                            key={dest.id}
                            destination={dest}
                            averageRating={stat?.avg ?? 0}
                            reviewCount={stat?.count ?? 0}
                            isSelected={selectedDestinationId === dest.id}
                            isSaved={savedIds.includes(dest.id)}
                            isCompared={compareIds.includes(dest.id)}
                            isInItinerary={itineraryDestinationSet.has(dest.id)}
                            onSelectDetail={openDestinationDetail}
                            onFocusOnMap={handleFocusOnMap}
                            onToggleSave={
                              user ? (id) => void handleToggleSave(id) : undefined
                            }
                            onToggleCompare={handleToggleCompare}
                            onQuickAddItinerary={(id) =>
                              void handleQuickAddItinerary(id)
                            }
                          />
                        );
                      })}
                    </div>
                  )}
                </div>

                {showMapSplit && (
                  <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span className="font-semibold text-slate-900">
                        Peta Lokasi Interaktif
                      </span>
                      <span className="tabular-nums">
                        {filteredDestinations.length} titik lokasi
                      </span>
                    </div>
                    <Suspense
                      fallback={
                        <div className="h-[480px] lg:h-[580px] w-full rounded-xl border border-slate-200 bg-slate-100 animate-pulse flex items-center justify-center text-xs font-medium text-slate-500">
                          Memuat peta interaktif OpenStreetMap...
                        </div>
                      }
                    >
                      <LazyExploreMap
                        destinations={filteredDestinations}
                        reviewStats={reviewStats}
                        selectedDestinationId={selectedDestinationId}
                        onSelectDestination={openDestinationDetail}
                        heightClass="h-[480px] lg:h-[580px]"
                      />
                    </Suspense>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* SECTION 2: FULL MAP VIEW */}
        {activeSection === 'peta' && (
          <div key="peta" className="section-fade-in">
            <section className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
                    Peta Interaktif Destinasi Wisata
                  </h2>
                  <p className="text-sm text-slate-600">
                    Klik penanda lokasi pada peta untuk melihat estimasi budget, rating pengunjung, dan detail perjalanan.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                      selectedCategory === 'all'
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    Semua
                  </button>
                  {CATEGORY_OPTIONS.map((cat) => (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => setSelectedCategory(cat.value)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                        selectedCategory === cat.value
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <Suspense
                fallback={
                  <div className="h-[580px] w-full rounded-xl border border-slate-200 bg-slate-100 animate-pulse flex items-center justify-center text-xs font-medium text-slate-500">
                    Memuat peta interaktif OpenStreetMap...
                  </div>
                }
              >
                <LazyExploreMap
                  destinations={filteredDestinations}
                  reviewStats={reviewStats}
                  selectedDestinationId={selectedDestinationId}
                  onSelectDestination={openDestinationDetail}
                  heightClass="h-[580px]"
                />
              </Suspense>
            </section>
          </div>
        )}

        {/* SECTION 3: TRAVEL HUB / DASHBOARD PERJALANAN */}
        {activeSection === 'travel-hub' && (
          <div key="travel-hub" className="section-fade-in">
            {activeTripWorkspace && user ? (
              <TripWorkspace
                trip={activeTripWorkspace}
                user={user}
                onBack={() => setActiveTripWorkspace(null)}
                destinations={activeDestinations}
              />
            ) : (
              <TravelHubView
                user={user}
                onSignIn={() => void handleSignIn()}
                onOpenTripWorkspace={(trip) => setActiveTripWorkspace(trip)}
                destinations={activeDestinations}
              />
            )}
          </div>
        )}

        {/* SECTION 4: MY ITINERARY PLANNER */}
        {activeSection === 'itinerary' && (
          <div key="itinerary" className="section-fade-in">
            <ItineraryPlanner
              user={user}
              destinations={activeDestinations}
              savedIds={savedIds}
              itineraryDays={itineraryDays}
              onCreateDay={handleCreateItineraryDay}
              onUpdateDay={handleUpdateItineraryDay}
              onDeleteDay={handleDeleteItineraryDay}
              onReorderDays={handleReorderItineraryDays}
              onOpenDestination={openDestinationDetail}
              onRequestSignIn={() => void handleSignIn()}
            />
          </div>
        )}

        {/* SECTION 4: REVIEWS HUB */}
        {activeSection === 'ulasan' && (
          <div key="ulasan" className="section-fade-in">
            <ReviewsHub
              reviews={reviews}
              destinations={activeDestinations}
              onOpenDestination={openDestinationDetail}
            />
          </div>
        )}

        {/* SECTION 5: ADMIN DASHBOARD */}
        {activeSection === 'admin' && (
          <div key="admin" className="section-fade-in">
            <AdminDashboard
              user={user}
              isFirestoreAdmin={isFirestoreAdmin}
              adminSession={adminSession}
              onAdminLoginSuccess={(session) => setAdminSession(session)}
              onAdminLogout={() => {
                setAdminSession(null);
                setActiveSection('jelajah');
                if (window.location.hash === '#admin') {
                  window.history.replaceState(null, '', window.location.pathname);
                }
              }}
              destinations={destinations}
              reviews={reviews}
              onRequestSignIn={() => void handleSignIn()}
            />
          </div>
        )}
      </main>

      {/* Detail Modal */}
      {modalDestination && (
        <DestinationDetailModal
          destination={modalDestination}
          reviews={reviews}
          user={user}
          isAdmin={isAdminAuthenticated && isFirestoreAdmin}
          isSaved={savedIds.includes(modalDestination.id)}
          isCompared={compareIds.includes(modalDestination.id)}
          itineraryDays={itineraryDays}
          onClose={closeDestinationDetail}
          onFocusMap={(dest) => {
            setSelectedDestinationId(dest.id);
            setActiveSection('peta');
          }}
          onToggleSave={
            user ? (id) => void handleToggleSave(id) : undefined
          }
          onToggleCompare={handleToggleCompare}
          onAddToItinerary={handleAddToItineraryDay}
          onCreateItineraryDayAndAdd={async (destId) => {
            await handleCreateItineraryDay(destId);
          }}
          onRequestSignIn={() => void handleSignIn()}
        />
      )}

      {/* Comparison Modal */}
      {compareModalOpen && (
        <DestinationComparisonModal
          selectedDestinations={comparedDestinations}
          allDestinations={activeDestinations}
          reviewStats={reviewStats}
          itineraryDestinationSet={itineraryDestinationSet}
          onAddDestination={handleAddCompareDestination}
          onRemoveDestination={handleRemoveCompareDestination}
          onClearAll={() => setCompareIds([])}
          onOpenDetail={openDestinationDetail}
          onFocusMap={handleFocusOnMap}
          onQuickAddItinerary={(id) => void handleQuickAddItinerary(id)}
          onClose={() => setCompareModalOpen(false)}
        />
      )}

      {/* Compare Limit Notice Toast */}
      {compareLimitNotice && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[60] bg-amber-50 border border-amber-300 text-amber-950 px-4 py-2.5 rounded-xl shadow-md text-xs font-medium"
        >
          Maksimal 3 destinasi dapat dibandingkan sekaligus. Hapus salah satu untuk mengganti.
        </div>
      )}

      {/* Sticky Bottom Comparison Tray */}
      {comparedDestinations.length > 0 && !compareModalOpen && !modalDestination && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-3xl bg-slate-900 text-white rounded-xl px-4 py-3 shadow-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-teal-300 shrink-0">
                Bandingkan ({comparedDestinations.length}/3):
              </span>
              {comparedDestinations.map((dest) => (
                <span
                  key={dest.id}
                  className="inline-flex items-center gap-1 bg-slate-800 border border-slate-700 px-2 py-0.5 rounded-md text-slate-100 max-w-[160px]"
                >
                  <span className="truncate">{dest.title}</span>
                  <button
                    type="button"
                    aria-label={`Hapus ${dest.title}`}
                    onClick={() => handleRemoveCompareDestination(dest.id)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setCompareModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5" aria-hidden="true" />
              Lihat Perbandingan
            </button>
          </div>
        </div>
      )}

      {/* Clean Editorial Footer */}
      <footer className="bg-white border-t border-slate-200 mt-12">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="space-y-1">
            <p className="font-semibold text-slate-800">LokaRaya</p>
            <p>
              Direktori wisata terkurasi dengan integrasi peta, rencana perjalanan, dan ulasan wisatawan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveSection('jelajah')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Jelajah
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('peta')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Peta Wisata
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('itinerary')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Itinerary Saya
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('ulasan')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Ulasan
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('admin')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              {isAdminAuthenticated ? 'Dashboard Admin' : 'Login Admin'}
            </button>
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900"
            >
              Peta &copy; OpenStreetMap contributors
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
