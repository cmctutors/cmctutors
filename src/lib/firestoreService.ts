import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  DocumentReference,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ApplicationStatus,
  Gender,
  GuardianAuthRecord,
  GuardianNotification,
  GuardianSession,
  GuardianTuitionRecord,
  SiteCatalog,
  SiteContent,
  StudentGender,
  TuitionApplication,
  TuitionPost,
  TuitionPostInput,
  TuitionStatus,
  TutorAuthRecord,
  TutorDocument,
  TutorProfile,
  TutorSession,
  UserRole,
  VerificationStatus,
} from '../types';
import { cleanCatalogList, DEFAULT_SITE_CATALOG } from '../data/seed';
import { sanitizeSiteContent } from '../i18n/SiteContentContext';
import {
  computePhoneKey,
  constantTimeEqual,
  derivePinHash,
  generateSalt,
  isValidPin,
} from '../utils/cryptoAuth';
import {
  buildAutoTuitionTitle,
  CMC_COLLEGE_NAME,
  COOLDOWN_MS,
  MAX_APPLICATIONS_PER_TUITION,
  computeAutoVerificationState,
  generateTuitionCode,
  getTuitionCode,
  hasVerificationDocument,
  isApprovalWindowExpired,
  isTuitionClosedOnTimeline,
  isTuitionVisibleOnTimeline,
  isValidBdPhone,
  isValidEmail,
  isValidTuitionCode,
  maskEmail,
  normalizeBdPhone,
  normalizeCourseLabel,
  normalizeEmail,
} from '../utils/rules';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function toMillis(val: unknown): number {
  if (typeof val === 'number') return val;
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function registerTutorWithPhonePin(params: {
  phone: string;
  pin: string;
  name: string;
  email?: string;
  year: string;
  batch: string;
  course: string;
  gender: Gender;
  photoUrl: string;
}): Promise<TutorSession> {
  const normalizedPhone = normalizeBdPhone(params.phone);
  if (!isValidBdPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }
  if (!isValidPin(params.pin)) {
    throw new Error('INVALID_PIN');
  }
  const cleanEmail = params.email ? normalizeEmail(params.email) : '';
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    throw new Error('INVALID_EMAIL');
  }

  const phoneKey = await computePhoneKey(normalizedPhone, 't');
  const authRef = doc(db, 'tutor_auth', phoneKey);

  try {
    const existing = await getDoc(authRef);
    if (existing.exists()) {
      throw new Error('PHONE_EXISTS');
    }

    const salt = generateSalt();
    const pinHash = await derivePinHash(normalizedPhone, params.pin, salt);
    const tutorId = `tutor_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const safeName = params.name.trim().slice(0, 100);

    const batch = writeBatch(db);
    batch.set(authRef, {
      phoneKey,
      tutorId,
      name: safeName,
      ...(cleanEmail ? { email: cleanEmail } : {}),
      salt,
      pinHash,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'tutors', tutorId), {
      uid: tutorId,
      name: safeName,
      college: CMC_COLLEGE_NAME,
      year: params.year.slice(0, 40),
      batch: params.batch.trim().slice(0, 30),
      course: params.course.slice(0, 60),
      subjects: ['Biology', 'Chemistry'],
      experience: '',
      preferredAreas: ['Panchlaish'],
      expectedSalary: 8000,
      gender: params.gender,
      bio: '',
      photoUrl: params.photoUrl.slice(0, 200000),
      verified: false,
      verificationStatus: 'pending',
      hasDocuments: false,
      cooldownUntilMs: 0,
      activeApplicationId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'tutor_documents', tutorId), {
      uid: tutorId,
      phone: normalizedPhone,
      birthYear: 2002,
      studentIdImage: '',
      nidImage: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return { uid: tutorId, phoneKey, name: safeName };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'PHONE_EXISTS' ||
        error.message === 'INVALID_PHONE' ||
        error.message === 'INVALID_PIN' ||
        error.message === 'INVALID_EMAIL')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `tutor_auth/${phoneKey}`);
  }
}

export async function loginTutorWithPhonePin(
  phone: string,
  pin: string
): Promise<TutorSession> {
  const normalizedPhone = normalizeBdPhone(phone);
  if (!isValidBdPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }
  if (!isValidPin(pin)) {
    throw new Error('INVALID_PIN');
  }

  const phoneKey = await computePhoneKey(normalizedPhone, 't');
  try {
    const snap = await getDoc(doc(db, 'tutor_auth', phoneKey));
    if (!snap.exists()) {
      throw new Error('INVALID_CREDENTIALS');
    }
    const record = snap.data() as TutorAuthRecord;
    const computedHash = await derivePinHash(normalizedPhone, pin, record.salt);
    if (!constantTimeEqual(computedHash, record.pinHash)) {
      throw new Error('INVALID_CREDENTIALS');
    }
    return {
      uid: record.tutorId,
      phoneKey: record.phoneKey,
      name: record.name,
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'INVALID_CREDENTIALS' ||
        error.message === 'INVALID_PHONE' ||
        error.message === 'INVALID_PIN')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `tutor_auth/${phoneKey}`);
  }
}

export async function registerGuardianWithPhonePin(params: {
  phone: string;
  pin: string;
  name: string;
  email?: string;
}): Promise<GuardianSession> {
  const normalizedPhone = normalizeBdPhone(params.phone);
  if (!isValidBdPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }
  if (!isValidPin(params.pin)) {
    throw new Error('INVALID_PIN');
  }
  const cleanEmail = params.email ? normalizeEmail(params.email) : '';
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    throw new Error('INVALID_EMAIL');
  }

  const phoneKey = await computePhoneKey(normalizedPhone, 'g');
  const authRef = doc(db, 'guardian_auth', phoneKey);

  try {
    const existing = await getDoc(authRef);
    if (existing.exists()) {
      throw new Error('PHONE_EXISTS');
    }

    const salt = generateSalt();
    const pinHash = await derivePinHash(normalizedPhone, params.pin, salt);
    const safeName = params.name.trim().slice(0, 100);

    await setDoc(authRef, {
      phoneKey,
      name: safeName,
      ...(cleanEmail ? { email: cleanEmail } : {}),
      salt,
      pinHash,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { phoneKey, phone: normalizedPhone, name: safeName };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'PHONE_EXISTS' ||
        error.message === 'INVALID_PHONE' ||
        error.message === 'INVALID_PIN' ||
        error.message === 'INVALID_EMAIL')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `guardian_auth/${phoneKey}`);
  }
}

export async function loginGuardianWithPhonePin(
  phone: string,
  pin: string
): Promise<GuardianSession> {
  const normalizedPhone = normalizeBdPhone(phone);
  if (!isValidBdPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }
  if (!isValidPin(pin)) {
    throw new Error('INVALID_PIN');
  }

  const phoneKey = await computePhoneKey(normalizedPhone, 'g');
  try {
    const snap = await getDoc(doc(db, 'guardian_auth', phoneKey));
    if (!snap.exists()) {
      throw new Error('INVALID_CREDENTIALS');
    }
    const record = snap.data() as GuardianAuthRecord;
    const computedHash = await derivePinHash(normalizedPhone, pin, record.salt);
    if (!constantTimeEqual(computedHash, record.pinHash)) {
      throw new Error('INVALID_CREDENTIALS');
    }
    return {
      phoneKey: record.phoneKey,
      phone: normalizedPhone,
      name: record.name,
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'INVALID_CREDENTIALS' ||
        error.message === 'INVALID_PHONE' ||
        error.message === 'INVALID_PIN')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `guardian_auth/${phoneKey}`);
  }
}

export async function checkAccountExistsByPhone(
  role: UserRole,
  phone: string
): Promise<boolean> {
  const normalizedPhone = normalizeBdPhone(phone);
  if (!isValidBdPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }
  const prefix = role === 'tutor' ? 't' : 'g';
  const collectionName = role === 'tutor' ? 'tutor_auth' : 'guardian_auth';
  const phoneKey = await computePhoneKey(normalizedPhone, prefix);
  try {
    const snap = await getDoc(doc(db, collectionName, phoneKey));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${collectionName}/${phoneKey}`);
  }
}

export async function checkEmailMatchesAccount(
  role: UserRole,
  phone: string,
  email: string
): Promise<{ status: 'ok'; maskedEmail: string } | { status: 'not_found' | 'no_email' | 'mismatch' }> {
  const normalizedPhone = normalizeBdPhone(phone);
  const cleanEmail = normalizeEmail(email);
  if (!isValidBdPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }
  if (!isValidEmail(cleanEmail)) {
    throw new Error('INVALID_EMAIL');
  }
  const prefix = role === 'tutor' ? 't' : 'g';
  const collectionName = role === 'tutor' ? 'tutor_auth' : 'guardian_auth';
  const phoneKey = await computePhoneKey(normalizedPhone, prefix);
  try {
    const snap = await getDoc(doc(db, collectionName, phoneKey));
    if (!snap.exists()) {
      return { status: 'not_found' };
    }
    const data = snap.data() as { email?: string };
    const storedEmail = typeof data.email === 'string' ? normalizeEmail(data.email) : '';
    if (!storedEmail) {
      return { status: 'no_email' };
    }
    if (!constantTimeEqual(storedEmail, cleanEmail)) {
      return { status: 'mismatch' };
    }
    return { status: 'ok', maskedEmail: maskEmail(storedEmail) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${collectionName}/${phoneKey}`);
  }
}

export async function resetPinWithVerifiedPhone(params: {
  role: UserRole;
  phone: string;
  newPin: string;
}): Promise<{ tutorSession?: TutorSession; guardianSession?: GuardianSession }> {
  const normalizedPhone = normalizeBdPhone(params.phone);
  if (!isValidBdPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }
  if (!isValidPin(params.newPin)) {
    throw new Error('INVALID_PIN');
  }
  const expectedE164 = `+88${normalizedPhone}`;
  const phoneVerified = Boolean(
    auth.currentUser && auth.currentUser.phoneNumber === expectedE164
  );

  const prefix = params.role === 'tutor' ? 't' : 'g';
  const collectionName = params.role === 'tutor' ? 'tutor_auth' : 'guardian_auth';
  const phoneKey = await computePhoneKey(normalizedPhone, prefix);
  const authRef = doc(db, collectionName, phoneKey);

  try {
    const snap = await getDoc(authRef);
    if (!snap.exists()) {
      throw new Error('ACCOUNT_NOT_FOUND');
    }
    const rawData = snap.data() as { email?: string };
    const storedEmail = typeof rawData.email === 'string' ? normalizeEmail(rawData.email) : '';
    const authEmail =
      auth.currentUser?.email ? normalizeEmail(auth.currentUser.email) : '';
    const emailVerified = Boolean(
      auth.currentUser &&
        auth.currentUser.emailVerified &&
        storedEmail &&
        authEmail &&
        storedEmail === authEmail
    );

    if (!phoneVerified && !emailVerified) {
      throw new Error(storedEmail ? 'EMAIL_OR_PHONE_NOT_VERIFIED' : 'PHONE_NOT_VERIFIED');
    }

    const salt = generateSalt();
    const pinHash = await derivePinHash(normalizedPhone, params.newPin, salt);

    await updateDoc(authRef, {
      salt,
      pinHash,
      updatedAt: serverTimestamp(),
    });

    if (params.role === 'tutor') {
      const record = snap.data() as TutorAuthRecord;
      return {
        tutorSession: {
          uid: record.tutorId,
          phoneKey: record.phoneKey,
          name: record.name,
        },
      };
    }

    const record = snap.data() as GuardianAuthRecord;
    return {
      guardianSession: {
        phoneKey: record.phoneKey,
        phone: normalizedPhone,
        name: record.name,
      },
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'INVALID_PHONE' ||
        error.message === 'INVALID_PIN' ||
        error.message === 'PHONE_NOT_VERIFIED' ||
        error.message === 'EMAIL_OR_PHONE_NOT_VERIFIED' ||
        error.message === 'ACCOUNT_NOT_FOUND')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `${collectionName}/${phoneKey}`);
  }
}

export async function fetchAllTutorsAdmin(): Promise<TutorProfile[]> {
  try {
    const q = query(collection(db, 'tutors'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TutorProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tutors');
  }
}

export async function fetchOwnTutorProfile(uid: string): Promise<TutorProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'tutors', uid));
    return snap.exists() ? (snap.data() as TutorProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `tutors/${uid}`);
  }
}

export async function fetchTutorDocument(uid: string): Promise<TutorDocument | null> {
  try {
    const snap = await getDoc(doc(db, 'tutor_documents', uid));
    return snap.exists() ? (snap.data() as TutorDocument) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `tutor_documents/${uid}`);
  }
}

export async function saveTutorProfileAndDocs(params: {
  uid: string;
  name: string;
  phone: string;
  year: string;
  batch: string;
  course: string;
  subjects: string[];
  experience: string;
  preferredAreas: string[];
  expectedSalary: number;
  gender: Gender;
  bio: string;
  photoUrl: string;
  birthYear: number;
  studentIdImage: string;
  nidImage: string;
  currentVerificationStatus?: VerificationStatus;
  locationNearestArea?: string;
  locationUpdatedAtMs?: number;
}): Promise<{ verified: boolean; verificationStatus: VerificationStatus; autoVerified: boolean }> {
  const { uid } = params;
  const hasDocs = hasVerificationDocument(params.studentIdImage, params.nidImage);
  const autoState = computeAutoVerificationState(hasDocs, params.currentVerificationStatus ?? 'pending');
  const tutorPatch: Record<string, unknown> = {
    name: params.name.trim().slice(0, 100),
    year: params.year.slice(0, 40),
    batch: params.batch.trim().slice(0, 30),
    course: (normalizeCourseLabel(params.course) || 'MBBS').slice(0, 60),
    subjects: params.subjects.slice(0, 12),
    experience: params.experience.trim().slice(0, 600),
    preferredAreas: params.preferredAreas.slice(0, 10),
    expectedSalary: Math.max(0, Math.min(100000, Math.round(params.expectedSalary))),
    gender: params.gender,
    bio: params.bio.trim().slice(0, 800),
    photoUrl: params.photoUrl.slice(0, 200000),
    hasDocuments: hasDocs,
    ...(autoState.autoVerified
      ? {
          verified: autoState.verified,
          verificationStatus: autoState.verificationStatus,
        }
      : {}),
    updatedAt: serverTimestamp(),
  };
  if (params.locationNearestArea) {
    tutorPatch.locationNearestArea = params.locationNearestArea.slice(0, 80);
  }
  if (typeof params.locationUpdatedAtMs === 'number' && params.locationUpdatedAtMs >= 0) {
    tutorPatch.locationUpdatedAtMs = Math.round(params.locationUpdatedAtMs);
  }
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'tutor_documents', uid), {
      uid,
      phone: normalizeBdPhone(params.phone).slice(0, 32),
      birthYear: Math.round(params.birthYear),
      studentIdImage: params.studentIdImage.slice(0, 350000),
      nidImage: params.nidImage.slice(0, 350000),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tutors', uid), tutorPatch);
    await batch.commit();
    return autoState;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tutors/${uid}`);
  }
}

export async function uploadTutorVerificationDoc(params: {
  uid: string;
  phone: string;
  birthYear: number;
  existingStudentIdImage: string;
  existingNidImage: string;
  kind: 'studentId' | 'nid';
  dataUrl: string;
  currentVerificationStatus?: VerificationStatus;
}): Promise<{
  phone: string;
  birthYear: number;
  studentIdImage: string;
  nidImage: string;
  verified: boolean;
  verificationStatus: VerificationStatus;
  autoVerified: boolean;
}> {
  const { uid } = params;
  const docRef = doc(db, 'tutor_documents', uid);
  let resolvedPhone = normalizeBdPhone(params.phone);
  let resolvedBirthYear = params.birthYear;
  let resolvedStudentId = params.existingStudentIdImage;
  let resolvedNid = params.existingNidImage;

  const needsSiblingOrMeta =
    resolvedPhone.length < 6 ||
    (params.kind === 'studentId' ? !resolvedNid : !resolvedStudentId);

  if (needsSiblingOrMeta) {
    const existingSnap = await getDoc(docRef).catch(() => null);
    if (existingSnap?.exists()) {
      const existing = existingSnap.data() as Partial<TutorDocument>;
      if (resolvedPhone.length < 6 && typeof existing.phone === 'string') {
        resolvedPhone = normalizeBdPhone(existing.phone);
      }
      if (
        (!Number.isFinite(resolvedBirthYear) ||
          resolvedBirthYear < 1980 ||
          resolvedBirthYear > 2012) &&
        typeof existing.birthYear === 'number'
      ) {
        resolvedBirthYear = existing.birthYear;
      }
      if (params.kind === 'studentId' && !resolvedNid && typeof existing.nidImage === 'string') {
        resolvedNid = existing.nidImage;
      }
      if (params.kind === 'nid' && !resolvedStudentId && typeof existing.studentIdImage === 'string') {
        resolvedStudentId = existing.studentIdImage;
      }
    }
  }

  const studentIdImage = (params.kind === 'studentId' ? params.dataUrl : resolvedStudentId).slice(
    0,
    350000
  );
  const nidImage = (params.kind === 'nid' ? params.dataUrl : resolvedNid).slice(0, 350000);
  const hasDocs = hasVerificationDocument(studentIdImage, nidImage);
  const autoState = computeAutoVerificationState(
    hasDocs,
    params.currentVerificationStatus ?? 'pending'
  );
  const safePhone = (resolvedPhone.length >= 6 ? resolvedPhone : '01700000000').slice(0, 32);
  const safeBirthYear =
    Number.isFinite(resolvedBirthYear) && resolvedBirthYear >= 1980 && resolvedBirthYear <= 2012
      ? Math.round(resolvedBirthYear)
      : 2002;

  try {
    const batch = writeBatch(db);
    batch.set(docRef, {
      uid,
      phone: safePhone,
      birthYear: safeBirthYear,
      studentIdImage,
      nidImage,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tutors', uid), {
      hasDocuments: hasDocs,
      ...(autoState.autoVerified
        ? {
            verified: autoState.verified,
            verificationStatus: autoState.verificationStatus,
          }
        : {}),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      phone: safePhone,
      birthYear: safeBirthYear,
      studentIdImage,
      nidImage,
      ...autoState,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tutor_documents/${uid}`);
  }
}

export async function updateTutorCooldown(
  uid: string,
  cooldownUntilMs: number,
  activeApplicationId: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tutors', uid), {
      cooldownUntilMs,
      activeApplicationId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tutors/${uid}`);
  }
}

export async function updateTutorVerificationAdmin(
  tutorId: string,
  status: VerificationStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tutors', tutorId), {
      verificationStatus: status,
      verified: status === 'approved',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tutors/${tutorId}`);
  }
}

export async function fetchOpenTuitions(): Promise<TuitionPost[]> {
  try {
    const q = query(
      collection(db, 'tuitions'),
      where('status', 'in', ['open', 'matched', 'closed']),
      limit(80)
    );
    const snap = await getDocs(q);
    return snap.docs
      .filter((d) => !d.id.startsWith('seed-'))
      .map((d) => {
        const data = d.data() as TuitionPost;
        return { ...data, createdAtMs: toMillis(data.createdAt) };
      })
      .filter((job) => isTuitionVisibleOnTimeline(job))
      .sort((a, b) => {
        const aClosed = isTuitionClosedOnTimeline(a) ? 1 : 0;
        const bClosed = isTuitionClosedOnTimeline(b) ? 1 : 0;
        if (aClosed !== bClosed) return aClosed - bClosed;
        return (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0);
      });
  } catch (error) {
    console.warn('Open tuitions query fallback:', error);
    return [];
  }
}

export async function fetchTuitionById(tuitionId: string): Promise<TuitionPost | null> {
  try {
    const snap = await getDoc(doc(db, 'tuitions', tuitionId));
    if (!snap.exists()) return null;
    const data = snap.data() as TuitionPost;
    return { ...data, createdAtMs: toMillis(data.createdAt) };
  } catch (error) {
    console.warn('Tuition deep-link fetch failed:', error);
    return null;
  }
}

export async function fetchTuitionByCode(code: string): Promise<TuitionPost | null> {
  const safeCode = code.trim().toUpperCase();
  if (!isValidTuitionCode(safeCode)) return null;
  try {
    const q = query(
      collection(db, 'tuitions'),
      where('tuitionCode', '==', safeCode),
      limit(1)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const data = snap.docs[0].data() as TuitionPost;
      return { ...data, createdAtMs: toMillis(data.createdAt) };
    }
    // Fallback for legacy tuitions created before tuitionCode field existed
    const openSnap = await getDocs(
      query(collection(db, 'tuitions'), where('status', 'in', ['open', 'matched']), limit(80))
    );
    for (const d of openSnap.docs) {
      const data = d.data() as TuitionPost;
      if (getTuitionCode(data) === safeCode) {
        return { ...data, createdAtMs: toMillis(data.createdAt) };
      }
    }
    return null;
  } catch (error) {
    console.warn('Tuition code lookup failed:', error);
    return null;
  }
}

export async function fetchAllTuitionsAdmin(): Promise<TuitionPost[]> {
  try {
    const q = query(collection(db, 'tuitions'), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as TuitionPost;
        return { ...data, createdAtMs: toMillis(data.createdAt) };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tuitions');
  }
}

function buildOptionalTuitionFields(params: Partial<TuitionPostInput>) {
  const publicExtras: Record<string, unknown> = {};
  if (params.studentGender) {
    publicExtras.studentGender = params.studentGender as StudentGender;
  }
  if (typeof params.preferredTime === 'string') {
    publicExtras.preferredTime = params.preferredTime.trim().slice(0, 80);
  }
  if (typeof params.salaryNegotiable === 'boolean') {
    publicExtras.salaryNegotiable = params.salaryNegotiable;
  }
  if (typeof params.startDate === 'string') {
    publicExtras.startDate = params.startDate.trim().slice(0, 40);
  }
  if (typeof params.numberOfStudents === 'number' && Number.isFinite(params.numberOfStudents)) {
    publicExtras.numberOfStudents = Math.max(1, Math.min(10, Math.round(params.numberOfStudents)));
  }
  if (typeof params.locationNearestArea === 'string' && params.locationNearestArea.trim()) {
    publicExtras.locationNearestArea = params.locationNearestArea.trim().slice(0, 80);
  }
  if (
    typeof params.locationLat === 'number' &&
    Number.isFinite(params.locationLat) &&
    params.locationLat >= -90 &&
    params.locationLat <= 90 &&
    typeof params.locationLng === 'number' &&
    Number.isFinite(params.locationLng) &&
    params.locationLng >= -180 &&
    params.locationLng <= 180 &&
    !(params.locationLat === 0 && params.locationLng === 0)
  ) {
    publicExtras.locationLat = Math.round(params.locationLat * 1_000_000) / 1_000_000;
    publicExtras.locationLng = Math.round(params.locationLng * 1_000_000) / 1_000_000;
  }

  const privateExtras: Record<string, unknown> = { ...publicExtras };
  if (typeof params.studentSchool === 'string') {
    privateExtras.studentSchool = params.studentSchool.trim().slice(0, 100);
  }
  if (typeof params.guardianName === 'string') {
    privateExtras.guardianName = params.guardianName.trim().slice(0, 100);
  }
  if (typeof params.studentName === 'string') {
    privateExtras.studentName = params.studentName.trim().slice(0, 100);
  }
  if (typeof params.locationAccuracy === 'number' && Number.isFinite(params.locationAccuracy)) {
    privateExtras.locationAccuracy = Math.max(0, Math.min(50000, Math.round(params.locationAccuracy)));
  }
  if (
    typeof params.locationCapturedAtMs === 'number' &&
    Number.isFinite(params.locationCapturedAtMs) &&
    params.locationCapturedAtMs >= 0
  ) {
    privateExtras.locationCapturedAtMs = Math.round(params.locationCapturedAtMs);
  }

  return { publicExtras, privateExtras };
}

export async function createTuitionPost(
  params: TuitionPostInput
): Promise<{ id: string; guardianPhoneKey: string; tuitionCode: string }> {
  const normalizedPhone = normalizeBdPhone(params.guardianPhone);
  const guardianPhoneKey = await computePhoneKey(normalizedPhone, 'g');
  const id = `tuition_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const tuitionCode =
    params.tuitionCode && isValidTuitionCode(params.tuitionCode)
      ? params.tuitionCode.trim().toUpperCase()
      : generateTuitionCode(5);
  const { publicExtras, privateExtras } = buildOptionalTuitionFields(params);

  const shared = {
    id,
    tuitionCode,
    guardianPhoneKey,
    title: params.title.trim().slice(0, 140),
    studentClass: params.studentClass.slice(0, 60),
    curriculum: params.curriculum.slice(0, 60),
    subjects: params.subjects.slice(0, 12),
    area: params.area.slice(0, 80),
    addressHint: params.addressHint.trim().slice(0, 160),
    daysPerWeek: Math.max(1, Math.min(7, Math.round(params.daysPerWeek))),
    duration: params.duration.trim().slice(0, 40) || '1.5 hours',
    salary: Math.max(500, Math.min(200000, Math.round(params.salary))),
    genderPreference: params.genderPreference,
    notes: params.notes.trim().slice(0, 600),
    status: 'open' as const,
    acceptedTutorId: '',
    contactWindowUntilMs: 0,
    contactConfirmed: false,
    applicationCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    // Anonymized public tuition post (no guardian name, phone, student name, or exact GPS/address)
    batch.set(doc(db, 'tuitions', id), { ...shared, ...publicExtras });
    // Guardian's private lookup copy keyed by hashed mobile number
    batch.set(doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', id), {
      ...shared,
      ...privateExtras,
      guardianPhone: normalizedPhone.slice(0, 32),
      fullAddress: params.fullAddress.trim().slice(0, 240),
    });
    await batch.commit();
    return { id, guardianPhoneKey, tuitionCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tuitions/${id}`);
  }
}

export async function updateTuitionPost(
  tuitionId: string,
  guardianPhoneKey: string,
  params: TuitionPostInput
): Promise<void> {
  const { publicExtras, privateExtras } = buildOptionalTuitionFields(params);
  const publicPatch = {
    title: params.title.trim().slice(0, 140),
    studentClass: params.studentClass.slice(0, 60),
    curriculum: params.curriculum.slice(0, 60),
    subjects: params.subjects.slice(0, 12),
    area: params.area.slice(0, 80),
    addressHint: params.addressHint.trim().slice(0, 160),
    daysPerWeek: Math.max(1, Math.min(7, Math.round(params.daysPerWeek))),
    duration: params.duration.trim().slice(0, 40) || '1.5 hours',
    salary: Math.max(500, Math.min(200000, Math.round(params.salary))),
    genderPreference: params.genderPreference,
    notes: params.notes.trim().slice(0, 600),
    ...publicExtras,
    updatedAt: serverTimestamp(),
  };
  const privatePatch = {
    ...publicPatch,
    ...privateExtras,
    guardianPhone: normalizeBdPhone(params.guardianPhone).slice(0, 32),
    fullAddress: params.fullAddress.trim().slice(0, 240),
  };

  await applyUpdatesResiliently(
    [
      { ref: doc(db, 'tuitions', tuitionId), data: publicPatch },
      { ref: doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', tuitionId), data: privatePatch },
    ],
    0,
    `tuitions/${tuitionId}`
  );
}

async function applyUpdatesResiliently(
  ops: Array<{ ref: DocumentReference; data: Record<string, unknown> }>,
  primaryIndex: number,
  errorPath: string
): Promise<void> {
  if (ops.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const op of ops) {
      batch.update(op.ref, op.data);
    }
    await batch.commit();
    return;
  } catch (batchErr) {
    console.warn(`Batch update fallback for ${errorPath}:`, batchErr);
  }
  const results = await Promise.allSettled(ops.map((op) => updateDoc(op.ref, op.data)));
  const primary = results[primaryIndex];
  if (primary && primary.status === 'rejected') {
    handleFirestoreError(primary.reason, OperationType.UPDATE, errorPath);
  }
}

async function applyDeletesResiliently(
  refs: DocumentReference[],
  errorPath: string
): Promise<void> {
  if (refs.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const ref of refs) {
      batch.delete(ref);
    }
    await batch.commit();
    return;
  } catch (batchErr) {
    console.warn(`Batch delete fallback for ${errorPath}:`, batchErr);
  }
  const results = await Promise.allSettled(refs.map((ref) => deleteDoc(ref)));
  const anyOk = results.some((r) => r.status === 'fulfilled');
  if (!anyOk && results[0]?.status === 'rejected') {
    handleFirestoreError(results[0].reason, OperationType.DELETE, errorPath);
  }
}

export async function updateTuitionStatus(
  tuitionId: string,
  guardianPhoneKey: string,
  status: TuitionStatus
): Promise<void> {
  const patch: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (status === 'open') {
    patch.acceptedTutorId = '';
    patch.contactWindowUntilMs = 0;
    patch.contactConfirmed = false;
  }
  const ops: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [
    { ref: doc(db, 'tuitions', tuitionId), data: patch },
  ];
  if (guardianPhoneKey) {
    ops.push({
      ref: doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', tuitionId),
      data: patch,
    });
  }
  await applyUpdatesResiliently(ops, 0, `tuitions/${tuitionId}`);
}

export async function fetchGuardianTuitionForAdmin(
  guardianPhoneKey: string,
  tuitionId: string
): Promise<GuardianTuitionRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', tuitionId));
    if (!snap.exists()) return null;
    const data = snap.data() as GuardianTuitionRecord;
    return { ...data, createdAtMs: toMillis(data.createdAt) };
  } catch (error) {
    console.warn('Admin tuition detail fetch failed:', error);
    return null;
  }
}

export async function fetchGuardianPhoneForSms(
  guardianPhoneKey: string,
  tuitionId: string
): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', tuitionId));
    if (!snap.exists()) return '';
    const data = snap.data() as GuardianTuitionRecord;
    return normalizeBdPhone(data.guardianPhone ?? '');
  } catch {
    return '';
  }
}

export async function fetchGuardianTuitionsByPhoneKey(
  phoneKey: string
): Promise<GuardianTuitionRecord[]> {
  try {
    const q = query(collection(db, 'guardian_tuitions', phoneKey, 'posts'), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as GuardianTuitionRecord;
        return { ...data, createdAtMs: toMillis(data.createdAt) };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `guardian_tuitions/${phoneKey}/posts`);
  }
}

export async function deleteTuitionPost(
  tuitionId: string,
  guardianPhoneKey?: string
): Promise<void> {
  const refs: DocumentReference[] = [doc(db, 'tuitions', tuitionId)];
  if (guardianPhoneKey) {
    refs.push(doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', tuitionId));
  }
  await applyDeletesResiliently(refs, `tuitions/${tuitionId}`);
}

export async function submitTuitionApplication(params: {
  tuition: TuitionPost;
  tutor: TutorProfile;
  message: string;
}): Promise<{ id: string; appCode: string; cooldownUntilMs: number; applicationCount: number }> {
  const id = `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const notifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const appCode = generateTuitionCode(5);
  const expiresAtMs = Date.now() + COOLDOWN_MS;
  const gKey = (params.tuition.guardianPhoneKey ?? '').trim();
  if (!/^g_[a-f0-9]{32}$/.test(gKey)) {
    throw new Error('This tuition post is missing guardian contact metadata and cannot accept applications.');
  }

  // Enforce latest live tuition status & 3-applicant cap before writing
  const tuitionSnap = await getDoc(doc(db, 'tuitions', params.tuition.id)).catch(() => null);
  let currentCount = Math.max(0, Math.round(params.tuition.applicationCount ?? 0));
  if (tuitionSnap?.exists()) {
    const liveData = tuitionSnap.data() as TuitionPost;
    if (isTuitionClosedOnTimeline(liveData) || liveData.status === 'closed') {
      throw new Error('TUITION_CLOSED');
    }
    currentCount = Math.max(0, Math.round(liveData.applicationCount ?? 0));
    if (currentCount >= MAX_APPLICATIONS_PER_TUITION) {
      throw new Error('TUITION_FULL');
    }
  } else if (currentCount >= MAX_APPLICATIONS_PER_TUITION) {
    throw new Error('TUITION_FULL');
  }
  const nextCount = Math.min(100, currentCount + 1);

  const safeClass = (params.tuition.studentClass ?? '').trim().slice(0, 60);
  const safeSubjects = Array.isArray(params.tuition.subjects)
    ? params.tuition.subjects.filter((s): s is string => typeof s === 'string').slice(0, 12)
    : [];
  const safeArea = (params.tuition.area ?? '').trim().slice(0, 80);
  const safeTitle = (
    (params.tuition.title ?? '').trim() ||
    buildAutoTuitionTitle(safeClass || 'Tuition', safeSubjects, safeArea || 'Chattogram')
  ).slice(0, 140);
  const safeTutorName = (params.tutor.name ?? '').trim().slice(0, 100) || 'CMC Tutor';
  const safeTutorYear = (params.tutor.year ?? '').trim().slice(0, 40);
  const safeTutorBatch = (params.tutor.batch ?? '').trim().slice(0, 30);
  const safeTutorCourse = (normalizeCourseLabel(params.tutor.course) || 'MBBS').slice(0, 60);
  const safeTutorSubjects = Array.isArray(params.tutor.subjects)
    ? params.tutor.subjects.filter((s): s is string => typeof s === 'string').slice(0, 12)
    : [];
  const safePreferredAreas = Array.isArray(params.tutor.preferredAreas)
    ? params.tutor.preferredAreas.filter((s): s is string => typeof s === 'string').slice(0, 10)
    : [];
  const safeTuitionCode = getTuitionCode(params.tuition);
  const safeGender = params.tutor.gender === 'female' ? 'female' : 'male';
  const safeGenderPref =
    params.tuition.genderPreference === 'male' || params.tuition.genderPreference === 'female'
      ? params.tuition.genderPreference
      : 'any';

  const appPayload = {
    id,
    appCode,
    tuitionId: params.tuition.id,
    tuitionCode: safeTuitionCode,
    tuitionTitle: safeTitle,
    guardianPhoneKey: gKey,
    tutorId: params.tutor.uid,
    tutorName: safeTutorName,
    tutorYear: safeTutorYear,
    tutorBatch: safeTutorBatch,
    tutorCourse: safeTutorCourse,
    tutorSubjects: safeTutorSubjects,
    tutorExperience: (params.tutor.experience ?? '').slice(0, 600),
    tutorBio: (params.tutor.bio ?? '').slice(0, 800),
    tutorPhotoUrl: (params.tutor.photoUrl ?? '').slice(0, 200000),
    tutorGender: safeGender,
    tutorVerified: Boolean(params.tutor.verified),
    tutorPreferredAreas: safePreferredAreas,
    tutorExpectedSalary: Math.max(0, Math.min(100000, Math.round(params.tutor.expectedSalary || 0))),
    tuitionClass: safeClass,
    tuitionCurriculum: (params.tuition.curriculum ?? '').slice(0, 60),
    tuitionSubjects: safeSubjects,
    tuitionArea: safeArea,
    tuitionAddressHint: (params.tuition.addressHint ?? '').slice(0, 160),
    tuitionDaysPerWeek: Math.max(1, Math.min(7, Math.round(params.tuition.daysPerWeek || 3))),
    tuitionDuration: (params.tuition.duration ?? '').slice(0, 40),
    tuitionSalary: Math.max(0, Math.min(200000, Math.round(params.tuition.salary || 0))),
    tuitionGenderPref: safeGenderPref,
    tuitionNotes: (params.tuition.notes ?? '').slice(0, 600),
    ...(params.tuition.studentGender ? { tuitionStudentGender: params.tuition.studentGender } : {}),
    ...(params.tuition.preferredTime
      ? { tuitionPreferredTime: params.tuition.preferredTime.slice(0, 80) }
      : {}),
    ...(typeof params.tuition.salaryNegotiable === 'boolean'
      ? { tuitionSalaryNegotiable: params.tuition.salaryNegotiable }
      : {}),
    ...(params.tuition.startDate
      ? { tuitionStartDate: params.tuition.startDate.slice(0, 40) }
      : {}),
    ...(typeof params.tuition.numberOfStudents === 'number'
      ? { tuitionNumberOfStudents: Math.max(1, Math.min(10, Math.round(params.tuition.numberOfStudents))) }
      : {}),
    message: (params.message ?? '').trim().slice(0, 500),
    status: 'pending' as const,
    tutorPhoneShared: '',
    guardianPhoneShared: '',
    guardianAddressShared: '',
    acceptedAtMs: 0,
    contactWindowUntilMs: 0,
    contactConfirmed: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    // 1. Master ledger for admin
    batch.set(doc(db, 'applications', id), appPayload);
    // 2. Tutor's own application history
    batch.set(doc(db, 'tutor_applications', params.tutor.uid, 'items', id), appPayload);
    // 3. Guardian's incoming applications
    batch.set(doc(db, 'guardian_applications', gKey, 'items', id), appPayload);
    // 4. Short SMS approval lookup code (?a=CODE)
    batch.set(doc(db, 'app_links', appCode), {
      code: appCode,
      applicationId: id,
      guardianPhoneKey: gKey,
      expiresAtMs,
      createdAt: serverTimestamp(),
    });
    // 5. Real-time notification for the guardian
    batch.set(doc(db, 'guardian_notifications', gKey, 'items', notifId), {
      id: notifId,
      guardianPhoneKey: gKey,
      tuitionId: params.tuition.id,
      tuitionTitle: safeTitle,
      applicationId: id,
      tutorName: safeTutorName,
      tutorYear: safeTutorYear,
      tutorCourse: safeTutorCourse,
      type: 'new_application',
      read: false,
      createdAt: serverTimestamp(),
    });
    // 6. Keep tutor unlocked (no 24h apply cooldown)
    batch.update(doc(db, 'tutors', params.tutor.uid), {
      cooldownUntilMs: 0,
      activeApplicationId: '',
      updatedAt: serverTimestamp(),
    });
    // 7. Increment applicant count on public & private tuition docs (hides at 3 applicants)
    batch.update(doc(db, 'tuitions', params.tuition.id), {
      applicationCount: nextCount,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'guardian_tuitions', gKey, 'posts', params.tuition.id), {
      applicationCount: nextCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { id, appCode, cooldownUntilMs: 0, applicationCount: nextCount };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'TUITION_CLOSED' || error.message === 'TUITION_FULL')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `applications/${id}`);
  }
}

export async function fetchTutorApplications(tutorId: string): Promise<TuitionApplication[]> {
  try {
    const q = query(collection(db, 'tutor_applications', tutorId, 'items'), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as TuitionApplication;
        return { ...data, createdAtMs: toMillis(data.createdAt) };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tutor_applications/${tutorId}/items`);
  }
}

export async function fetchGuardianApplicationsByPhoneKey(
  phoneKey: string
): Promise<TuitionApplication[]> {
  try {
    const q = query(collection(db, 'guardian_applications', phoneKey, 'items'), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as TuitionApplication;
        return { ...data, createdAtMs: toMillis(data.createdAt) };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `guardian_applications/${phoneKey}/items`);
  }
}

export async function fetchGuardianApplicationById(
  phoneKey: string,
  applicationId: string
): Promise<TuitionApplication | null> {
  try {
    const snap = await getDoc(doc(db, 'guardian_applications', phoneKey, 'items', applicationId));
    if (!snap.exists()) return null;
    const data = snap.data() as TuitionApplication;
    return { ...data, createdAtMs: toMillis(data.createdAt) };
  } catch (error) {
    console.warn('Application deep-link fetch failed:', error);
    return null;
  }
}

export async function fetchApplicationByShortCode(
  rawCode: string
): Promise<{ app: TuitionApplication | null; expired: boolean }> {
  const safeCode = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,10}$/.test(safeCode)) {
    return { app: null, expired: false };
  }
  try {
    const linkSnap = await getDoc(doc(db, 'app_links', safeCode));
    if (!linkSnap.exists()) {
      return { app: null, expired: false };
    }
    const linkData = linkSnap.data() as {
      applicationId?: string;
      guardianPhoneKey?: string;
      expiresAtMs?: number;
    };
    if (!linkData.applicationId || !linkData.guardianPhoneKey) {
      return { app: null, expired: false };
    }
    const app = await fetchGuardianApplicationById(
      linkData.guardianPhoneKey,
      linkData.applicationId
    );
    const expired = Boolean(
      app && isApprovalWindowExpired(app, Date.now())
    );
    return { app, expired };
  } catch (error) {
    console.warn('Short link lookup failed:', error);
    return { app: null, expired: false };
  }
}

export function subscribeGuardianNotifications(
  phoneKey: string,
  onData: (items: GuardianNotification[]) => void
): () => void {
  const path = `guardian_notifications/${phoneKey}/items`;
  const q = query(collection(db, 'guardian_notifications', phoneKey, 'items'), limit(30));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => {
          const data = d.data() as GuardianNotification;
          return { ...data, createdAtMs: toMillis(data.createdAt) };
        })
        .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function markGuardianNotificationsRead(
  phoneKey: string,
  unreadIds: string[]
): Promise<void> {
  if (unreadIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of unreadIds.slice(0, 30)) {
      batch.update(doc(db, 'guardian_notifications', phoneKey, 'items', id), { read: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `guardian_notifications/${phoneKey}/items`);
  }
}

export async function fetchAllApplicationsAdmin(): Promise<TuitionApplication[]> {
  try {
    const q = query(collection(db, 'applications'), limit(80));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as TuitionApplication;
        return { ...data, createdAtMs: toMillis(data.createdAt) };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applications');
  }
}

export interface RespondApplicationResult {
  status: Extract<ApplicationStatus, 'accepted' | 'declined'>;
  tutorPhoneShared: string;
  guardianPhoneShared: string;
  guardianAddressShared: string;
  guardianNameShared?: string;
  acceptedAtMs: number;
  contactWindowUntilMs: number;
  contactConfirmed: boolean;
}

export async function respondToApplication(
  application: TuitionApplication,
  decision: Extract<ApplicationStatus, 'accepted' | 'declined'>,
  guardianContact?: {
    phone: string;
    fullAddress: string;
    guardianName?: string;
    lat?: number;
    lng?: number;
  },
  options?: { allowExpired?: boolean }
): Promise<RespondApplicationResult> {
  if (
    decision === 'accepted' &&
    !options?.allowExpired &&
    isApprovalWindowExpired(application, Date.now())
  ) {
    throw new Error('APPROVAL_EXPIRED');
  }

  const gKey = application.guardianPhoneKey;
  let gPhone = guardianContact?.phone ? normalizeBdPhone(guardianContact.phone) : '';
  let gAddress = guardianContact?.fullAddress ?? '';
  let gName = guardianContact?.guardianName ?? '';
  let gLat = guardianContact?.lat;
  let gLng = guardianContact?.lng;
  let tPhone = '';

  if (decision === 'accepted') {
    const lookups: Promise<void>[] = [];
    if (!gPhone || !gAddress || gLat === undefined) {
      lookups.push(
        getDoc(doc(db, 'guardian_tuitions', gKey, 'posts', application.tuitionId))
          .then((postSnap) => {
            if (postSnap.exists()) {
              const postData = postSnap.data() as GuardianTuitionRecord;
              gPhone = gPhone || normalizeBdPhone(postData.guardianPhone ?? '');
              gAddress = gAddress || postData.fullAddress || '';
              gName = gName || postData.guardianName || '';
              if (gLat === undefined && typeof postData.locationLat === 'number') {
                gLat = postData.locationLat;
              }
              if (gLng === undefined && typeof postData.locationLng === 'number') {
                gLng = postData.locationLng;
              }
            }
          })
          .catch(() => undefined)
      );
    }
    // Reveal the tutor's registered mobile number ONLY upon acceptance
    lookups.push(
      getDoc(doc(db, 'tutor_documents', application.tutorId))
        .then((docSnap) => {
          if (docSnap.exists()) {
            const docData = docSnap.data() as TutorDocument;
            tPhone = normalizeBdPhone(docData.phone ?? '').slice(0, 32);
          }
        })
        .catch(() => undefined)
    );
    await Promise.all(lookups);
  }

  const nowMs = Date.now();
  const contactWindowUntilMs = nowMs + COOLDOWN_MS;
  const safeLat =
    typeof gLat === 'number' && Number.isFinite(gLat) && gLat >= -90 && gLat <= 90
      ? gLat
      : undefined;
  const safeLng =
    typeof gLng === 'number' && Number.isFinite(gLng) && gLng >= -180 && gLng <= 180
      ? gLng
      : undefined;

  const safeGuardianPhone = gPhone.slice(0, 32);
  const safeGuardianAddress = gAddress.slice(0, 240);
  const safeGuardianName = gName ? gName.slice(0, 100) : '';

  const appUpdate: Record<string, unknown> =
    decision === 'accepted'
      ? {
          status: 'accepted' as const,
          tutorPhoneShared: tPhone,
          guardianPhoneShared: safeGuardianPhone,
          guardianAddressShared: safeGuardianAddress,
          ...(safeGuardianName ? { guardianNameShared: safeGuardianName } : {}),
          ...(safeLat !== undefined ? { guardianLatShared: safeLat } : {}),
          ...(safeLng !== undefined ? { guardianLngShared: safeLng } : {}),
          acceptedAtMs: nowMs,
          contactWindowUntilMs,
          contactConfirmed: false,
          updatedAt: serverTimestamp(),
        }
      : {
          status: 'declined' as const,
          tutorPhoneShared: '',
          guardianPhoneShared: '',
          guardianAddressShared: '',
          acceptedAtMs: 0,
          contactWindowUntilMs: 0,
          contactConfirmed: false,
          updatedAt: serverTimestamp(),
        };

  const ops: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [
    // Primary index 0: guardian's own view (must succeed)
    { ref: doc(db, 'guardian_applications', gKey, 'items', application.id), data: appUpdate },
    { ref: doc(db, 'tutor_applications', application.tutorId, 'items', application.id), data: appUpdate },
    { ref: doc(db, 'applications', application.id), data: appUpdate },
  ];

  if (decision === 'accepted') {
    const tuitionClosedPatch: Record<string, unknown> = {
      status: 'closed' as const,
      acceptedTutorId: application.tutorId,
      contactWindowUntilMs,
      contactConfirmed: false,
      updatedAt: serverTimestamp(),
    };
    ops.push({ ref: doc(db, 'tuitions', application.tuitionId), data: tuitionClosedPatch });
    ops.push({
      ref: doc(db, 'guardian_tuitions', gKey, 'posts', application.tuitionId),
      data: tuitionClosedPatch,
    });
  } else {
    ops.push({
      ref: doc(db, 'tutors', application.tutorId),
      data: {
        cooldownUntilMs: 0,
        activeApplicationId: '',
        updatedAt: serverTimestamp(),
      },
    });
    // Free up 1 applicant slot if the tuition is still open
    const tSnap = await getDoc(doc(db, 'tuitions', application.tuitionId)).catch(() => null);
    if (tSnap?.exists()) {
      const tData = tSnap.data() as TuitionPost;
      if (tData.status === 'open') {
        const decremented = Math.max(0, Math.round(tData.applicationCount ?? 1) - 1);
        ops.push({
          ref: doc(db, 'tuitions', application.tuitionId),
          data: { applicationCount: decremented, updatedAt: serverTimestamp() },
        });
        ops.push({
          ref: doc(db, 'guardian_tuitions', gKey, 'posts', application.tuitionId),
          data: { applicationCount: decremented, updatedAt: serverTimestamp() },
        });
      }
    }
  }

  await applyUpdatesResiliently(
    ops,
    0,
    `guardian_applications/${gKey}/items/${application.id}`
  );

  return {
    status: decision,
    tutorPhoneShared: decision === 'accepted' ? tPhone : '',
    guardianPhoneShared: decision === 'accepted' ? safeGuardianPhone : '',
    guardianAddressShared: decision === 'accepted' ? safeGuardianAddress : '',
    ...(decision === 'accepted' && safeGuardianName
      ? { guardianNameShared: safeGuardianName }
      : {}),
    acceptedAtMs: decision === 'accepted' ? nowMs : 0,
    contactWindowUntilMs: decision === 'accepted' ? contactWindowUntilMs : 0,
    contactConfirmed: false,
  };
}

export async function confirmApplicationContact(application: TuitionApplication): Promise<void> {
  const gKey = application.guardianPhoneKey;
  const appPatch: Record<string, unknown> = {
    contactConfirmed: true,
    updatedAt: serverTimestamp(),
  };
  const tuitionPatch: Record<string, unknown> = {
    contactConfirmed: true,
    contactWindowUntilMs: 0,
    updatedAt: serverTimestamp(),
  };
  await applyUpdatesResiliently(
    [
      { ref: doc(db, 'guardian_applications', gKey, 'items', application.id), data: appPatch },
      { ref: doc(db, 'tutor_applications', application.tutorId, 'items', application.id), data: appPatch },
      { ref: doc(db, 'applications', application.id), data: appPatch },
      { ref: doc(db, 'tuitions', application.tuitionId), data: tuitionPatch },
      { ref: doc(db, 'guardian_tuitions', gKey, 'posts', application.tuitionId), data: tuitionPatch },
    ],
    0,
    `applications/${application.id}`
  );
}

export async function shareTutorPhoneOnAcceptedApp(
  application: TuitionApplication,
  phone: string
): Promise<void> {
  const safePhone = normalizeBdPhone(phone).slice(0, 32);
  const patch: Record<string, unknown> = {
    tutorPhoneShared: safePhone,
    updatedAt: serverTimestamp(),
  };
  await applyUpdatesResiliently(
    [
      {
        ref: doc(db, 'tutor_applications', application.tutorId, 'items', application.id),
        data: patch,
      },
      {
        ref: doc(db, 'guardian_applications', application.guardianPhoneKey, 'items', application.id),
        data: patch,
      },
      { ref: doc(db, 'applications', application.id), data: patch },
    ],
    0,
    `applications/${application.id}`
  );
}

export async function deleteTutorAdmin(tutorId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'tutors', tutorId));
    batch.delete(doc(db, 'tutor_documents', tutorId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tutors/${tutorId}`);
  }
}

export async function updateTutorAdmin(
  tutorId: string,
  patch: {
    name: string;
    year: string;
    batch: string;
    course: string;
    gender: Gender;
    subjects: string[];
    preferredAreas: string[];
    expectedSalary: number;
    experience: string;
    bio: string;
    verificationStatus: VerificationStatus;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tutors', tutorId), {
      name: patch.name.trim().slice(0, 100),
      year: patch.year.trim().slice(0, 40),
      batch: patch.batch.trim().slice(0, 30),
      course: (normalizeCourseLabel(patch.course) || 'MBBS').slice(0, 60),
      gender: patch.gender,
      subjects: patch.subjects.slice(0, 12),
      preferredAreas: patch.preferredAreas.slice(0, 10),
      expectedSalary: Math.max(0, Math.min(100000, Math.round(patch.expectedSalary || 0))),
      experience: patch.experience.trim().slice(0, 600),
      bio: patch.bio.trim().slice(0, 800),
      verificationStatus: patch.verificationStatus,
      verified: patch.verificationStatus === 'approved',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tutors/${tutorId}`);
  }
}

export async function updateApplicationAdmin(
  application: TuitionApplication,
  patch: {
    status: ApplicationStatus;
    message: string;
    tutorPhoneShared: string;
    guardianPhoneShared: string;
    guardianAddressShared: string;
    contactConfirmed: boolean;
  }
): Promise<void> {
  const safeTutorPhone = patch.tutorPhoneShared.trim()
    ? normalizeBdPhone(patch.tutorPhoneShared).slice(0, 32)
    : '';
  const safeGuardianPhone = patch.guardianPhoneShared.trim()
    ? normalizeBdPhone(patch.guardianPhoneShared).slice(0, 32)
    : '';
  const updatePayload: Record<string, unknown> = {
    status: patch.status,
    message: patch.message.trim().slice(0, 500),
    tutorPhoneShared: safeTutorPhone,
    guardianPhoneShared: safeGuardianPhone,
    guardianAddressShared: patch.guardianAddressShared.trim().slice(0, 240),
    contactConfirmed: Boolean(patch.contactConfirmed),
    updatedAt: serverTimestamp(),
  };

  const ops: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [
    { ref: doc(db, 'applications', application.id), data: updatePayload },
    {
      ref: doc(db, 'tutor_applications', application.tutorId, 'items', application.id),
      data: updatePayload,
    },
    {
      ref: doc(db, 'guardian_applications', application.guardianPhoneKey, 'items', application.id),
      data: updatePayload,
    },
  ];

  if (patch.status === 'accepted') {
    const tuitionClosedPatch: Record<string, unknown> = {
      status: 'closed' as const,
      acceptedTutorId: application.tutorId,
      contactConfirmed: Boolean(patch.contactConfirmed),
      updatedAt: serverTimestamp(),
    };
    ops.push({ ref: doc(db, 'tuitions', application.tuitionId), data: tuitionClosedPatch });
    ops.push({
      ref: doc(db, 'guardian_tuitions', application.guardianPhoneKey, 'posts', application.tuitionId),
      data: tuitionClosedPatch,
    });
  } else if (patch.status === 'declined') {
    ops.push({
      ref: doc(db, 'tutors', application.tutorId),
      data: {
        cooldownUntilMs: 0,
        activeApplicationId: '',
        updatedAt: serverTimestamp(),
      },
    });
  }

  await applyUpdatesResiliently(ops, 0, `applications/${application.id}`);
}

export async function deleteApplicationAdmin(application: TuitionApplication): Promise<void> {
  await applyDeletesResiliently(
    [
      doc(db, 'applications', application.id),
      doc(db, 'tutor_applications', application.tutorId, 'items', application.id),
      doc(db, 'guardian_applications', application.guardianPhoneKey, 'items', application.id),
    ],
    `applications/${application.id}`
  );
}

export async function fetchSiteCatalogWithMeta(): Promise<{ catalog: SiteCatalog; exists: boolean }> {
  try {
    const snap = await getDoc(doc(db, 'site_config', 'catalog'));
    if (!snap.exists()) {
      return {
        exists: false,
        catalog: {
          sessions: [...DEFAULT_SITE_CATALOG.sessions],
          areas: [...DEFAULT_SITE_CATALOG.areas],
          subjects: [...DEFAULT_SITE_CATALOG.subjects],
          studentClasses: [...DEFAULT_SITE_CATALOG.studentClasses],
          curriculums: [...DEFAULT_SITE_CATALOG.curriculums],
        },
      };
    }
    const raw = snap.data() as Partial<SiteCatalog>;
    return {
      exists: true,
      catalog: {
        sessions: cleanCatalogList(raw.sessions, DEFAULT_SITE_CATALOG.sessions),
        areas: cleanCatalogList(raw.areas, DEFAULT_SITE_CATALOG.areas),
        subjects: cleanCatalogList(raw.subjects, DEFAULT_SITE_CATALOG.subjects),
        studentClasses: cleanCatalogList(raw.studentClasses, DEFAULT_SITE_CATALOG.studentClasses),
        curriculums: cleanCatalogList(raw.curriculums, DEFAULT_SITE_CATALOG.curriculums),
      },
    };
  } catch (error) {
    console.warn('Site catalog fetch failed, using defaults:', error);
    return {
      exists: false,
      catalog: {
        sessions: [...DEFAULT_SITE_CATALOG.sessions],
        areas: [...DEFAULT_SITE_CATALOG.areas],
        subjects: [...DEFAULT_SITE_CATALOG.subjects],
        studentClasses: [...DEFAULT_SITE_CATALOG.studentClasses],
        curriculums: [...DEFAULT_SITE_CATALOG.curriculums],
      },
    };
  }
}

export async function fetchSiteCatalog(): Promise<SiteCatalog> {
  const { catalog } = await fetchSiteCatalogWithMeta();
  return catalog;
}

export async function saveSiteCatalog(catalog: SiteCatalog): Promise<SiteCatalog> {
  const sanitized: SiteCatalog = {
    sessions: cleanCatalogList(catalog.sessions, DEFAULT_SITE_CATALOG.sessions),
    areas: cleanCatalogList(catalog.areas, DEFAULT_SITE_CATALOG.areas),
    subjects: cleanCatalogList(catalog.subjects, DEFAULT_SITE_CATALOG.subjects),
    studentClasses: cleanCatalogList(catalog.studentClasses, DEFAULT_SITE_CATALOG.studentClasses),
    curriculums: cleanCatalogList(catalog.curriculums, DEFAULT_SITE_CATALOG.curriculums),
  };
  try {
    await setDoc(doc(db, 'site_config', 'catalog'), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'site_config/catalog');
  }
}

export async function fetchSiteContentWithMeta(): Promise<{ content: SiteContent | null; exists: boolean }> {
  try {
    const snap = await getDoc(doc(db, 'site_config', 'content'));
    if (!snap.exists()) {
      return { content: null, exists: false };
    }
    return { content: sanitizeSiteContent(snap.data()), exists: true };
  } catch (error) {
    console.warn('Site content fetch failed, using fallback copy:', error);
    return { content: null, exists: false };
  }
}

export async function saveSiteContent(content: SiteContent): Promise<SiteContent> {
  const sanitized = sanitizeSiteContent(content);
  try {
    await setDoc(doc(db, 'site_config', 'content'), {
      bn: sanitized.bn,
      en: sanitized.en,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'site_config/content');
  }
}

export async function pushAllConfigToFirebase(
  catalog: SiteCatalog,
  content: SiteContent
): Promise<{ catalog: SiteCatalog; content: SiteContent }> {
  const safeCatalog: SiteCatalog = {
    sessions: cleanCatalogList(catalog.sessions, DEFAULT_SITE_CATALOG.sessions),
    areas: cleanCatalogList(catalog.areas, DEFAULT_SITE_CATALOG.areas),
    subjects: cleanCatalogList(catalog.subjects, DEFAULT_SITE_CATALOG.subjects),
    studentClasses: cleanCatalogList(catalog.studentClasses, DEFAULT_SITE_CATALOG.studentClasses),
    curriculums: cleanCatalogList(catalog.curriculums, DEFAULT_SITE_CATALOG.curriculums),
  };
  const safeContent = sanitizeSiteContent(content);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'site_config', 'catalog'), {
      ...safeCatalog,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'site_config', 'content'), {
      bn: safeContent.bn,
      en: safeContent.en,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { catalog: safeCatalog, content: safeContent };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'site_config/batch');
  }
}

export interface AdminAccountSummary {
  role: 'tutor' | 'guardian';
  phoneKey: string;
  name: string;
  tutorId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export async function fetchAllAccountsAdmin(): Promise<AdminAccountSummary[]> {
  try {
    const [tutorSnap, guardianSnap] = await Promise.all([
      getDocs(query(collection(db, 'tutor_auth'), limit(500))),
      getDocs(query(collection(db, 'guardian_auth'), limit(500))),
    ]);
    const accounts: AdminAccountSummary[] = [];
    for (const d of tutorSnap.docs) {
      const data = d.data() as Partial<TutorAuthRecord>;
      accounts.push({
        role: 'tutor',
        phoneKey: data.phoneKey || d.id,
        name: data.name || 'Unnamed Tutor',
        tutorId: data.tutorId,
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      });
    }
    for (const d of guardianSnap.docs) {
      const data = d.data() as Partial<GuardianAuthRecord>;
      accounts.push({
        role: 'guardian',
        phoneKey: data.phoneKey || d.id,
        name: data.name || 'Unnamed Guardian',
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      });
    }
    return accounts.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tutor_auth/guardian_auth');
  }
}

export async function resetAccountPinAdmin(
  role: 'tutor' | 'guardian',
  phoneKey: string,
  phone: string,
  newPin: string
): Promise<void> {
  if (!isValidBdPhone(phone)) {
    throw new Error('INVALID_PHONE');
  }
  if (!isValidPin(newPin)) {
    throw new Error('INVALID_PIN');
  }
  const normalizedPhone = normalizeBdPhone(phone);
  const derivedKey = await computePhoneKey(normalizedPhone, role === 'tutor' ? 't' : 'g');
  if (derivedKey !== phoneKey) {
    throw new Error('PHONE_MISMATCH');
  }
  const salt = generateSalt();
  const pinHash = await derivePinHash(normalizedPhone, newPin, salt);
  const colName = role === 'tutor' ? 'tutor_auth' : 'guardian_auth';
  try {
    await updateDoc(doc(db, colName, phoneKey), {
      salt,
      pinHash,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/${phoneKey}`);
  }
}

export async function deleteAccountAdmin(
  role: 'tutor' | 'guardian',
  phoneKey: string
): Promise<void> {
  const colName = role === 'tutor' ? 'tutor_auth' : 'guardian_auth';
  try {
    await deleteDoc(doc(db, colName, phoneKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${phoneKey}`);
  }
}

export interface ClearFirebaseTargets {
  tutors: boolean;
  tuitions: boolean;
  applications: boolean;
  notifications: boolean;
  accounts: boolean;
  siteConfig: boolean;
}

async function deleteRefsInBatches(refs: DocumentReference[]): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < refs.length; i += 400) {
    const chunk = refs.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

export async function clearFirebaseDataAdmin(
  targets: ClearFirebaseTargets
): Promise<{ deletedCount: number }> {
  const refsToDelete: DocumentReference[] = [];
  try {
    if (targets.tutors) {
      const [tSnap, dSnap] = await Promise.all([
        getDocs(query(collection(db, 'tutors'), limit(500))),
        getDocs(query(collection(db, 'tutor_documents'), limit(500))),
      ]);
      tSnap.docs.forEach((d) => refsToDelete.push(d.ref));
      dSnap.docs.forEach((d) => refsToDelete.push(d.ref));
    }

    if (targets.tuitions) {
      const [pubSnap, privSnap] = await Promise.all([
        getDocs(query(collection(db, 'tuitions'), limit(500))),
        getDocs(query(collectionGroup(db, 'posts'), limit(1000))),
      ]);
      pubSnap.docs.forEach((d) => refsToDelete.push(d.ref));
      privSnap.docs.forEach((d) => {
        if (d.ref.path.startsWith('guardian_tuitions/')) {
          refsToDelete.push(d.ref);
        }
      });
    }

    if (targets.applications || targets.notifications) {
      const itemsSnap = await getDocs(query(collectionGroup(db, 'items'), limit(2000)));
      if (targets.applications) {
        const masterSnap = await getDocs(query(collection(db, 'applications'), limit(500)));
        masterSnap.docs.forEach((d) => refsToDelete.push(d.ref));
      }
      for (const d of itemsSnap.docs) {
        const p = d.ref.path;
        if (
          targets.applications &&
          (p.startsWith('guardian_applications/') || p.startsWith('tutor_applications/'))
        ) {
          refsToDelete.push(d.ref);
        } else if (targets.notifications && p.startsWith('guardian_notifications/')) {
          refsToDelete.push(d.ref);
        }
      }
    }

    if (targets.accounts) {
      const [taSnap, gaSnap] = await Promise.all([
        getDocs(query(collection(db, 'tutor_auth'), limit(500))),
        getDocs(query(collection(db, 'guardian_auth'), limit(500))),
      ]);
      taSnap.docs.forEach((d) => refsToDelete.push(d.ref));
      gaSnap.docs.forEach((d) => refsToDelete.push(d.ref));
    }

    if (targets.siteConfig) {
      const cfgSnap = await getDocs(query(collection(db, 'site_config'), limit(50)));
      cfgSnap.docs.forEach((d) => refsToDelete.push(d.ref));
    }

    const deletedCount = await deleteRefsInBatches(refsToDelete);
    return { deletedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'admin_clear_firebase');
  }
}

export async function exportAllFirebaseDataAdmin(): Promise<Record<string, unknown>> {
  try {
    const [tutors, tuitions, applications, accounts, catalogRes, contentRes, privTuitionsSnap] =
      await Promise.all([
        fetchAllTutorsAdmin(),
        fetchAllTuitionsAdmin(),
        fetchAllApplicationsAdmin(),
        fetchAllAccountsAdmin(),
        fetchSiteCatalogWithMeta(),
        fetchSiteContentWithMeta(),
        getDocs(query(collectionGroup(db, 'posts'), limit(500))),
      ]);
    const guardianTuitions = privTuitionsSnap.docs
      .filter((d) => d.ref.path.startsWith('guardian_tuitions/'))
      .map((d) => ({ id: d.id, path: d.ref.path, ...d.data() }));

    return {
      exportedAt: new Date().toISOString(),
      tutors,
      tuitions,
      guardianTuitions,
      applications,
      accounts,
      siteConfig: {
        catalog: catalogRes.catalog,
        catalogExists: catalogRes.exists,
        content: contentRes.content,
        contentExists: contentRes.exists,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_export_firebase');
  }
}

export async function fetchSmsGatewayConfig(): Promise<{ enabled: boolean }> {
  try {
    const snap = await getDoc(doc(db, 'site_config', 'sms'));
    if (!snap.exists()) return { enabled: true };
    const data = snap.data() as { enabled?: boolean };
    return { enabled: typeof data.enabled === 'boolean' ? data.enabled : true };
  } catch (error) {
    console.warn('SMS gateway config fetch fallback:', error);
    return { enabled: true };
  }
}

export async function saveSmsGatewayConfig(enabled: boolean): Promise<boolean> {
  try {
    await setDoc(doc(db, 'site_config', 'sms'), {
      enabled: Boolean(enabled),
      updatedAt: serverTimestamp(),
    });
    return Boolean(enabled);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'site_config/sms');
  }
}
