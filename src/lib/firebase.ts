import {initializeApp} from 'firebase/app';
import {getAuth, GoogleAuthProvider, signInWithPopup, signOut} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  DestinationInput,
  EngagementAction,
  ItineraryDayInput,
  PackingChecklistItem,
  ReviewInput,
} from '../types/travel';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

export const ADMIN_ROOT_EMAIL = 'muhamadnaufal594@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

// Validation & Blueprint Sanitization Helpers (synchronized with firebase-blueprint.json)
const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export function isValidDocumentId(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && ID_REGEX.test(id);
}

export function buildDestinationPayload(
  input: DestinationInput,
  uid: string,
  isCreate: boolean
) {
  const sanitizedTitle = input.title.trim().slice(0, 120);
  const sanitizedCity = input.city.trim().slice(0, 80);
  const sanitizedRegion = input.region.trim().slice(0, 80);
  const sanitizedAddress = input.address.trim().slice(0, 240);
  const sanitizedDescription = input.description.trim().slice(0, 2000);
  const sanitizedTips = input.visitTips.trim().slice(0, 600);
  const sanitizedOpenHours = (input.openHours.trim() || '08:00 – 17:00 WIB').slice(0, 120);
  const sanitizedImageUrl = input.imageUrl.trim().slice(0, 500);
  const sanitizedActivities = input.activities
    .map((a) => a.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 8);

  const parsedLat = Number(input.lat);
  const parsedLng = Number(input.lng);
  const clampedLat = Number.isFinite(parsedLat) ? Math.max(-90, Math.min(90, parsedLat)) : 0;
  const clampedLng = Number.isFinite(parsedLng) ? Math.max(-180, Math.min(180, parsedLng)) : 0;
  const clampedCost = Math.max(0, Math.min(100000000, Math.round(Number(input.estimatedCostIdr) || 0)));
  const clampedDuration = Math.max(1, Math.min(30, Math.round(Number(input.estimatedDurationDays) || 1)));

  const base: Record<string, unknown> = {
    title: sanitizedTitle,
    city: sanitizedCity,
    region: sanitizedRegion,
    address: sanitizedAddress,
    category: input.category,
    budgetTier: input.budgetTier,
    estimatedCostIdr: clampedCost,
    estimatedDurationDays: clampedDuration,
    activities: sanitizedActivities.length > 0 ? sanitizedActivities : ['Fotografi'],
    description: sanitizedDescription,
    visitTips: sanitizedTips,
    openHours: sanitizedOpenHours,
    imageUrl: sanitizedImageUrl,
    lat: clampedLat,
    lng: clampedLng,
    status: input.status,
    updatedAt: serverTimestamp(),
  };

  if (input.placeId && input.placeId.trim()) {
    base.placeId = input.placeId.trim().slice(0, 128);
  }

  if (isCreate) {
    base.createdBy = uid;
    base.createdAt = serverTimestamp();
  }

  return base;
}

export function buildReviewPayload(
  input: ReviewInput,
  user: {uid: string; displayName: string | null; photoURL: string | null},
  isCreate: boolean
) {
  const sanitizedTitle = input.title.trim().slice(0, 120);
  const sanitizedComment = input.comment.trim().slice(0, 1500);
  const sanitizedActivities = input.activitiesDone
    .map((a) => a.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 8);
  const clampedRating = Math.max(1, Math.min(5, Math.round(Number(input.rating) || 5)));

  if (!isCreate) {
    return {
      rating: clampedRating,
      tripType: input.tripType,
      title: sanitizedTitle,
      comment: sanitizedComment,
      activitiesDone: sanitizedActivities,
      updatedAt: serverTimestamp(),
    };
  }

  return {
    destinationId: input.destinationId.slice(0, 128),
    destinationTitle: input.destinationTitle.trim().slice(0, 120),
    authorId: user.uid,
    authorName: (user.displayName || 'Wisatawan').trim().slice(0, 80),
    authorPhoto: (user.photoURL || '').slice(0, 500),
    rating: clampedRating,
    tripType: input.tripType,
    title: sanitizedTitle,
    comment: sanitizedComment,
    activitiesDone: sanitizedActivities,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function buildItineraryDayPayload(input: ItineraryDayInput) {
  const clampedDay = Math.max(1, Math.min(30, Math.round(Number(input.dayNumber) || 1)));
  const sanitizedTitle = (input.title.trim() || `Hari ${clampedDay}`).slice(0, 80);
  const sanitizedNotes = input.notes.trim().slice(0, 500);
  const sanitizedIds = input.destinationIds
    .map((id) => id.trim())
    .filter((id) => isValidDocumentId(id))
    .slice(0, 15);

  return {
    dayNumber: clampedDay,
    title: sanitizedTitle,
    destinationIds: sanitizedIds,
    notes: sanitizedNotes,
    updatedAt: serverTimestamp(),
  };
}

export function buildDestinationChecklistPayload(
  destinationId: string,
  items: PackingChecklistItem[]
) {
  const sanitizedItems = items
    .map((item, idx) => ({
      id: (item.id || `item-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `item-${idx + 1}`,
      label: item.label.trim().slice(0, 80),
      checked: Boolean(item.checked),
      isCustom: Boolean(item.isCustom),
    }))
    .filter((item) => item.label.length >= 1)
    .slice(0, 40);

  return {
    destinationId: destinationId.trim().slice(0, 128),
    items: sanitizedItems,
    updatedAt: serverTimestamp(),
  };
}

export async function recordDestinationEngagement(
  destinationId: string,
  userId: string,
  action: EngagementAction
): Promise<void> {
  if (!isValidDocumentId(destinationId) || !isValidDocumentId(userId)) return;
  const engagementId = `${userId}_${action}_${destinationId}`;
  if (!isValidDocumentId(engagementId)) return;

  const ref = doc(db, 'destinationEngagements', engagementId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        destinationId,
        userId,
        action,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `destinationEngagements/${engagementId}`
    );
  }
}

export async function removeDestinationEngagement(
  destinationId: string,
  userId: string,
  action: EngagementAction
): Promise<void> {
  if (!isValidDocumentId(destinationId) || !isValidDocumentId(userId)) return;
  const engagementId = `${userId}_${action}_${destinationId}`;
  if (!isValidDocumentId(engagementId)) return;

  const ref = doc(db, 'destinationEngagements', engagementId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await deleteDoc(ref);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `destinationEngagements/${engagementId}`
    );
  }
}
