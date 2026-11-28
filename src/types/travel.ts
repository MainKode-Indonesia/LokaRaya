import type {Timestamp} from 'firebase/firestore';

export type HolidayCategory =
  | 'pantai'
  | 'pegunungan'
  | 'budaya'
  | 'kuliner'
  | 'keluarga'
  | 'petualangan';

export type BudgetTier = 'hemat' | 'menengah' | 'eksklusif';

export type DestinationStatus = 'active' | 'draft';

export type TripType = 'Solo' | 'Pasangan' | 'Keluarga' | 'Grup Teman';

export interface Destination {
  id: string;
  title: string;
  city: string;
  region: string;
  address: string;
  placeId?: string;
  category: HolidayCategory;
  budgetTier: BudgetTier;
  estimatedCostIdr: number;
  estimatedDurationDays?: number;
  activities: string[];
  description: string;
  visitTips: string;
  openHours: string;
  imageUrl: string;
  lat: number;
  lng: number;
  status: DestinationStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DestinationInput {
  title: string;
  city: string;
  region: string;
  address: string;
  placeId?: string;
  category: HolidayCategory;
  budgetTier: BudgetTier;
  estimatedCostIdr: number;
  estimatedDurationDays?: number;
  activities: string[];
  description: string;
  visitTips: string;
  openHours: string;
  imageUrl: string;
  lat: number;
  lng: number;
  status: DestinationStatus;
}

export interface Review {
  id: string;
  destinationId: string;
  destinationTitle: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  rating: number;
  tripType: TripType;
  title: string;
  comment: string;
  activitiesDone: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ReviewInput {
  destinationId: string;
  destinationTitle: string;
  rating: number;
  tripType: TripType;
  title: string;
  comment: string;
  activitiesDone: string[];
}

export interface LocalTravelTips {
  bestTimeToVisit: string;
  localCustoms: string[];
  practicalTips: string[];
  hiddenGemNote: string;
}

export type ItineraryTravelMode = 'DRIVING' | 'TWO_WHEELER' | 'CYCLING' | 'WALKING' | 'TRANSIT';

export interface ItineraryDay {
  id: string;
  dayNumber: number;
  title: string;
  destinationIds: string[];
  notes: string;
  updatedAt?: Timestamp | null;
}

export interface ItineraryDayInput {
  dayNumber: number;
  title: string;
  destinationIds: string[];
  notes: string;
}

export type EngagementAction = 'save' | 'itinerary';

export interface DestinationEngagement {
  id: string;
  destinationId: string;
  userId: string;
  action: EngagementAction;
  createdAt?: Timestamp | null;
}

export const CATEGORY_OPTIONS: {value: HolidayCategory; label: string; shortDesc: string}[] = [
  {value: 'pantai', label: 'Pantai & Laut', shortDesc: 'Teluk, pulau karang, dan pesisir'},
  {value: 'pegunungan', label: 'Pegunungan & Alam', shortDesc: 'Kaldera, kawah, hutan, dan dataran tinggi'},
  {value: 'budaya', label: 'Budaya & Sejarah', shortDesc: 'Candi, desa adat, dan situs warisan'},
  {value: 'kuliner', label: 'Kuliner & Kota', shortDesc: 'Pusat jajanan, kafe teras, dan pasar lokal'},
  {value: 'keluarga', label: 'Keluarga & Taman', shortDesc: 'Taman rekreasi, kebun raya, dan edukasi'},
  {value: 'petualangan', label: 'Petualangan', shortDesc: 'Pendakian, arung jeram, dan eksplorasi alam'},
];

export const BUDGET_OPTIONS: {value: BudgetTier; label: string; rangeLabel: string}[] = [
  {value: 'hemat', label: 'Hemat', rangeLabel: '< Rp 300 rb / hari'},
  {value: 'menengah', label: 'Menengah', rangeLabel: 'Rp 300 rb – Rp 1 jt / hari'},
  {value: 'eksklusif', label: 'Eksklusif', rangeLabel: '> Rp 1 jt / hari'},
];

export const ACTIVITY_OPTIONS: string[] = [
  'Fotografi',
  'Snorkeling',
  'Trekking',
  'Kuliner Lokal',
  'Relaksasi',
  'Wisata Sejarah',
  'Ramah Keluarga',
  'Sunset View',
];

export const TRIP_TYPES: TripType[] = ['Solo', 'Pasangan', 'Keluarga', 'Grup Teman'];

export const CURATED_COVER_IMAGES: {label: string; category: HolidayCategory; url: string}[] = [
  {
    label: 'Pesisir & Tebing Kepulauan',
    category: 'pantai',
    url: '/src/assets/images/hero_archipelago_coast_1795834842486.jpg',
  },
  {
    label: 'Teluk Pasir Putih Tropis',
    category: 'pantai',
    url: '/src/assets/images/dest_coastal_beach_1795834843236.jpg',
  },
  {
    label: 'Kaldera Gunung & Kabut Pagi',
    category: 'pegunungan',
    url: '/src/assets/images/dest_mountain_volcano_1795834843238.jpg',
  },
  {
    label: 'Situs Candi & Taman Warisan',
    category: 'budaya',
    url: '/src/assets/images/dest_heritage_temple_1795834843874.jpg',
  },
  {
    label: 'Teras Kuliner & Perbukitan',
    category: 'kuliner',
    url: '/src/assets/images/dest_culinary_terrace_1795834843630.jpg',
  },
];

export const HERO_IMAGE_URL = '/src/assets/images/hero_archipelago_coast_1795834842486.jpg';

export function getCategoryLabel(category: HolidayCategory): string {
  return CATEGORY_OPTIONS.find((item) => item.value === category)?.label ?? category;
}

export function getBudgetLabel(tier: BudgetTier): string {
  return BUDGET_OPTIONS.find((item) => item.value === tier)?.label ?? tier;
}

export function getDefaultCoverForCategory(category: HolidayCategory): string {
  const match = CURATED_COVER_IMAGES.find((img) => img.category === category);
  return match?.url ?? HERO_IMAGE_URL;
}

export function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export type TripStatus = 'planning' | 'upcoming' | 'ongoing' | 'completed';

export interface Trip {
  id: string;
  userId: string;
  title: string;
  destination: string;
  description: string;
  coverImage: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  departureLocation: string;
  mainTransport: string;
  accommodation: string;
  participantCount: number;
  participants: string[];
  targetBudget: number;
  notes: string;
  status: TripStatus;
  createdAt?: any;
  updatedAt?: any;
}

export type PreparationCategory = 'dokumen' | 'pakaian' | 'gadget' | 'personal' | 'kesehatan' | 'lainnya';

export interface PreparationItem {
  id: string;
  tripId: string;
  category: PreparationCategory;
  title: string;
  completed: boolean;
  notes?: string;
  createdAt?: any;
}

export type WishlistCategory = 'kuliner' | 'aktivitas' | 'belanja' | 'tempat';

export interface WishlistItem {
  id: string;
  tripId: string;
  category: WishlistCategory;
  title: string;
  locationName?: string;
  estimatedCost?: number;
  completed: boolean;
  notes?: string;
  createdAt?: any;
}

export type ExpenseCategory = 'transportasi' | 'penginapan' | 'makanan' | 'aktivitas' | 'belanja' | 'lainnya';

export interface ExpenseEntry {
  id: string;
  tripId: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  paidBy?: string;
  createdAt?: any;
}

export interface JournalEntry {
  id: string;
  tripId: string;
  date: string;
  title: string;
  content: string;
  mood: 'happy' | 'excited' | 'relaxed' | 'tired' | 'inspired';
  photoUrl?: string;
  createdAt?: any;
}

export interface BookingRecord {
  id: string;
  tripId: string;
  type: 'flight' | 'train' | 'hotel' | 'car' | 'ticket';
  title: string;
  confirmationCode: string;
  provider: string;
  dateTime: string;
  cost: number;
  notes?: string;
  createdAt?: any;
}

export interface PackingChecklistItem {
  id: string;
  label: string;
  checked: boolean;
  isCustom?: boolean;
}

export interface DestinationChecklist {
  destinationId: string;
  items: PackingChecklistItem[];
  updatedAt?: Timestamp | null;
}

export function getDefaultPackingChecklist(
  destination: Pick<Destination, 'category' | 'activities'>
): PackingChecklistItem[] {
  const baseItems = [
    'Kartu identitas (KTP / SIM)',
    'Uang tunai secukupnya & QRIS',
    'Powerbank & kabel pengisi daya',
    'Botol minum isi ulang',
  ];

  const categoryItems: Record<HolidayCategory, string[]> = {
    pantai: [
      'Tabir surya (Sunblock SPF 50)',
      'Kacamata hitam & topi pantai',
      'Pakaian ganti & handuk cepat kering',
      'Sandal pantai tahan air',
    ],
    pegunungan: [
      'Jaket hangat / windbreaker',
      'Sepatu trekking nyaman & kaus kaki',
      'Jas hujan ringan / ponco',
      'Senter kepala atau lampu saku',
    ],
    budaya: [
      'Pakaian sopan & nyaman untuk berjalan',
      'Kamera / lensa untuk dokumentasi',
      'Topi atau payung lipat',
      'Kain / selendang cadangan (jika diperlukan)',
    ],
    kuliner: [
      'Tisu basah & hand sanitizer',
      'Tas belanja lipat',
      'Obat pencernaan pribadi',
    ],
    keluarga: [
      'Kotak P3K mini & plester luka',
      'Camilan sehat & tisu kering/basah',
      'Baju ganti cadangan',
    ],
    petualangan: [
      'Sepatu outdoor anti-selip',
      'Dry bag untuk melindungi gadget',
      'Obat pribadi & P3K dasar',
      'Jas hujan atau pelindung angin',
    ],
  };

  const extras: string[] = [];
  if (
    destination.activities.some((a) => a.toLowerCase().includes('snorkeling'))
  ) {
    extras.push('Pouch ponsel tahan air (waterproof case)');
  }
  if (
    destination.activities.some((a) => a.toLowerCase().includes('fotografi'))
  ) {
    extras.push('Memori kamera / ruang penyimpanan kosong');
  }

  const combined = Array.from(
    new Set([...baseItems, ...(categoryItems[destination.category] ?? []), ...extras])
  ).slice(0, 12);

  return combined.map((label, idx) => ({
    id: `default-${idx + 1}`,
    label,
    checked: false,
    isCustom: false,
  }));
}


