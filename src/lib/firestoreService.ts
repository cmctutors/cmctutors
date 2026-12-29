import {
  collection,
  deleteDoc,
  doc,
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
  type WriteBatch,
} from 'firebase/firestore';
import {
  ApplicationStatus,
  Gender,
  GenderPreference,
  GuardianAuthRecord,
  GuardianNotification,
  GuardianSession,
  GuardianTuitionRecord,
  SiteCatalog,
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
import {
  computePhoneKey,
  constantTimeEqual,
  derivePinHash,
  generateSalt,
  isValidPin,
} from '../utils/cryptoAuth';
import {
  CMC_COLLEGE_NAME,
  COOLDOWN_MS,
  generateTuitionCode,
  getTuitionCode,
  isTuitionAvailableForApply,
  isValidBdPhone,
  isValidEmail,
  isValidTuitionCode,
  maskEmail,
  normalizeBdPhone,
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
  locationNearestArea?: string;
  locationUpdatedAtMs?: number;
}): Promise<void> {
  const { uid } = params;
  const hasDocs = params.studentIdImage.length >= 20 && params.nidImage.length >= 20;
  const tutorPatch: Record<string, unknown> = {
    name: params.name.trim().slice(0, 100),
    year: params.year.slice(0, 40),
    batch: params.batch.trim().slice(0, 30),
    course: params.course.slice(0, 60),
    subjects: params.subjects.slice(0, 12),
    experience: params.experience.trim().slice(0, 600),
    preferredAreas: params.preferredAreas.slice(0, 10),
    expectedSalary: Math.max(0, Math.min(100000, Math.round(params.expectedSalary))),
    gender: params.gender,
    bio: params.bio.trim().slice(0, 800),
    photoUrl: params.photoUrl.slice(0, 200000),
    hasDocuments: hasDocs,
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
    batch.update(doc(db, 'tutors', uid), tutorPatch);
    batch.set(doc(db, 'tutor_documents', uid), {
      uid,
      phone: normalizeBdPhone(params.phone).slice(0, 32),
      birthYear: Math.round(params.birthYear),
      studentIdImage: params.studentIdImage.slice(0, 350000),
      nidImage: params.nidImage.slice(0, 350000),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tutors/${uid}`);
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
    const now = Date.now();
    const q = query(
      collection(db, 'tuitions'),
      where('status', 'in', ['open', 'matched']),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .filter((d) => !d.id.startsWith('seed-'))
      .map((d) => {
        const data = d.data() as TuitionPost;
        return { ...data, createdAtMs: toMillis(data.createdAt) };
      })
      .filter((job) => isTuitionAvailableForApply(job, now))
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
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
  if (typeof params.studentSchool === 'string') {
    publicExtras.studentSchool = params.studentSchool.trim().slice(0, 100);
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

  const privateExtras: Record<string, unknown> = { ...publicExtras };
  if (typeof params.guardianName === 'string') {
    privateExtras.guardianName = params.guardianName.trim().slice(0, 100);
  }
  if (typeof params.studentName === 'string') {
    privateExtras.studentName = params.studentName.trim().slice(0, 100);
  }
  if (
    typeof params.locationLat === 'number' &&
    Number.isFinite(params.locationLat) &&
    params.locationLat >= -90 &&
    params.locationLat <= 90 &&
    typeof params.locationLng === 'number' &&
    Number.isFinite(params.locationLng) &&
    params.locationLng >= -180 &&
    params.locationLng <= 180
  ) {
    privateExtras.locationLat = Math.round(params.locationLat * 1_000_000) / 1_000_000;
    privateExtras.locationLng = Math.round(params.locationLng * 1_000_000) / 1_000_000;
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

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tuitions', tuitionId), publicPatch);
    batch.update(doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', tuitionId), privatePatch);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tuitions/${tuitionId}`);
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
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tuitions', tuitionId), patch);
    batch.update(doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', tuitionId), patch);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tuitions/${tuitionId}`);
  }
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
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'tuitions', tuitionId));
    if (guardianPhoneKey) {
      batch.delete(doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', tuitionId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tuitions/${tuitionId}`);
  }
}

export async function submitTuitionApplication(params: {
  tuition: TuitionPost;
  tutor: TutorProfile;
  message: string;
}): Promise<{ id: string; cooldownUntilMs: number }> {
  const id = `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const notifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const cooldownUntilMs = Date.now() + COOLDOWN_MS;
  const gKey = params.tuition.guardianPhoneKey;

  const appPayload = {
    id,
    tuitionId: params.tuition.id,
    tuitionCode: getTuitionCode(params.tuition),
    tuitionTitle: params.tuition.title.slice(0, 140),
    guardianPhoneKey: gKey,
    tutorId: params.tutor.uid,
    tutorName: params.tutor.name.slice(0, 100),
    tutorYear: params.tutor.year.slice(0, 40),
    tutorBatch: params.tutor.batch.slice(0, 30),
    tutorCourse: params.tutor.course.slice(0, 60),
    tutorSubjects: params.tutor.subjects.slice(0, 12),
    tutorExperience: params.tutor.experience.slice(0, 600),
    tutorBio: params.tutor.bio.slice(0, 800),
    tutorPhotoUrl: params.tutor.photoUrl.slice(0, 200000),
    tutorGender: params.tutor.gender,
    tutorVerified: params.tutor.verified,
    tutorPreferredAreas: params.tutor.preferredAreas.slice(0, 10),
    tutorExpectedSalary: Math.max(0, Math.min(100000, Math.round(params.tutor.expectedSalary || 0))),
    tuitionClass: params.tuition.studentClass.slice(0, 60),
    tuitionCurriculum: params.tuition.curriculum.slice(0, 60),
    tuitionSubjects: params.tuition.subjects.slice(0, 12),
    tuitionArea: params.tuition.area.slice(0, 80),
    tuitionAddressHint: params.tuition.addressHint.slice(0, 160),
    tuitionDaysPerWeek: Math.max(1, Math.min(7, Math.round(params.tuition.daysPerWeek || 3))),
    tuitionDuration: params.tuition.duration.slice(0, 40),
    tuitionSalary: Math.max(0, Math.min(200000, Math.round(params.tuition.salary || 0))),
    tuitionGenderPref: params.tuition.genderPreference,
    tuitionNotes: params.tuition.notes.slice(0, 600),
    ...(params.tuition.studentGender ? { tuitionStudentGender: params.tuition.studentGender } : {}),
    ...(params.tuition.studentSchool
      ? { tuitionStudentSchool: params.tuition.studentSchool.slice(0, 100) }
      : {}),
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
    message: params.message.trim().slice(0, 500),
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
    // 4. Real-time notification for the guardian
    batch.set(doc(db, 'guardian_notifications', gKey, 'items', notifId), {
      id: notifId,
      guardianPhoneKey: gKey,
      tuitionId: params.tuition.id,
      tuitionTitle: params.tuition.title.slice(0, 140),
      applicationId: id,
      tutorName: params.tutor.name.slice(0, 100),
      tutorYear: params.tutor.year.slice(0, 40),
      tutorCourse: params.tutor.course.slice(0, 60),
      type: 'new_application',
      read: false,
      createdAt: serverTimestamp(),
    });
    // 5. Lock tutor for 24h cooldown
    batch.update(doc(db, 'tutors', params.tutor.uid), {
      cooldownUntilMs,
      activeApplicationId: id,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { id, cooldownUntilMs };
  } catch (error) {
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

export async function respondToApplication(
  application: TuitionApplication,
  decision: Extract<ApplicationStatus, 'accepted' | 'declined'>,
  guardianContact?: {
    phone: string;
    fullAddress: string;
    guardianName?: string;
    lat?: number;
    lng?: number;
  }
): Promise<void> {
  const gKey = application.guardianPhoneKey;
  try {
    let gPhone = guardianContact?.phone ?? '';
    let gAddress = guardianContact?.fullAddress ?? '';
    let gName = guardianContact?.guardianName ?? '';
    let gLat = guardianContact?.lat;
    let gLng = guardianContact?.lng;
    let tPhone = '';

    if (decision === 'accepted') {
      const lookups: Promise<void>[] = [];
      if (!gPhone || gLat === undefined) {
        lookups.push(
          getDoc(doc(db, 'guardian_tuitions', gKey, 'posts', application.tuitionId)).then(
            (postSnap) => {
              if (postSnap.exists()) {
                const postData = postSnap.data() as GuardianTuitionRecord;
                gPhone = gPhone || postData.guardianPhone;
                gAddress = gAddress || postData.fullAddress;
                gName = gName || postData.guardianName || '';
                if (gLat === undefined && typeof postData.locationLat === 'number') {
                  gLat = postData.locationLat;
                }
                if (gLng === undefined && typeof postData.locationLng === 'number') {
                  gLng = postData.locationLng;
                }
              }
            }
          )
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

    const appUpdate =
      decision === 'accepted'
        ? {
            status: 'accepted' as const,
            tutorPhoneShared: tPhone,
            guardianPhoneShared: gPhone.slice(0, 32),
            guardianAddressShared: gAddress.slice(0, 240),
            ...(gName ? { guardianNameShared: gName.slice(0, 100) } : {}),
            ...(typeof gLat === 'number' && Number.isFinite(gLat) ? { guardianLatShared: gLat } : {}),
            ...(typeof gLng === 'number' && Number.isFinite(gLng) ? { guardianLngShared: gLng } : {}),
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

    const batch = writeBatch(db);
    batch.update(doc(db, 'applications', application.id), appUpdate);
    batch.update(doc(db, 'tutor_applications', application.tutorId, 'items', application.id), appUpdate);
    batch.update(doc(db, 'guardian_applications', gKey, 'items', application.id), appUpdate);

    if (decision === 'accepted') {
      const tuitionMatchPatch = {
        status: 'matched' as const,
        acceptedTutorId: application.tutorId,
        contactWindowUntilMs,
        contactConfirmed: false,
        updatedAt: serverTimestamp(),
      };
      batch.update(doc(db, 'tuitions', application.tuitionId), tuitionMatchPatch);
      batch.update(
        doc(db, 'guardian_tuitions', gKey, 'posts', application.tuitionId),
        tuitionMatchPatch
      );
    } else {
      // Immediately reset tutor cooldown when declined
      batch.update(doc(db, 'tutors', application.tutorId), {
        cooldownUntilMs: 0,
        activeApplicationId: '',
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `applications/${application.id}`);
  }
}

export async function confirmApplicationContact(application: TuitionApplication): Promise<void> {
  const gKey = application.guardianPhoneKey;
  const appPatch = {
    contactConfirmed: true,
    updatedAt: serverTimestamp(),
  };
  const tuitionPatch = {
    contactConfirmed: true,
    contactWindowUntilMs: 0,
    updatedAt: serverTimestamp(),
  };
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'applications', application.id), appPatch);
    batch.update(doc(db, 'tutor_applications', application.tutorId, 'items', application.id), appPatch);
    batch.update(doc(db, 'guardian_applications', gKey, 'items', application.id), appPatch);
    batch.update(doc(db, 'tuitions', application.tuitionId), tuitionPatch);
    batch.update(doc(db, 'guardian_tuitions', gKey, 'posts', application.tuitionId), tuitionPatch);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `applications/${application.id}`);
  }
}

export async function shareTutorPhoneOnAcceptedApp(
  application: TuitionApplication,
  phone: string
): Promise<void> {
  const safePhone = normalizeBdPhone(phone).slice(0, 32);
  const patch = {
    tutorPhoneShared: safePhone,
    updatedAt: serverTimestamp(),
  };
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'applications', application.id), patch);
    batch.update(doc(db, 'tutor_applications', application.tutorId, 'items', application.id), patch);
    batch.update(
      doc(db, 'guardian_applications', application.guardianPhoneKey, 'items', application.id),
      patch
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `applications/${application.id}`);
  }
}

export async function deleteTutorAdmin(tutorId: string): Promise<void> {
  await deleteTutorCompletelyAdmin(tutorId);
}

async function commitBatchOps(ops: Array<(batch: WriteBatch) => void>): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    for (const op of slice) {
      op(batch);
    }
    await batch.commit();
  }
}

export async function fetchAllTutorDocsAdmin(): Promise<Record<string, TutorDocument>> {
  try {
    const q = query(collection(db, 'tutor_documents'), limit(100));
    const snap = await getDocs(q);
    const out: Record<string, TutorDocument> = {};
    for (const d of snap.docs) {
      out[d.id] = d.data() as TutorDocument;
    }
    return out;
  } catch (error) {
    console.warn('Admin tutor docs fetch failed:', error);
    return {};
  }
}

export async function fetchAllGuardianTuitionsMapAdmin(
  tuitions: TuitionPost[]
): Promise<Record<string, GuardianTuitionRecord>> {
  const out: Record<string, GuardianTuitionRecord> = {};
  await Promise.all(
    tuitions.map(async (job) => {
      try {
        const snap = await getDoc(
          doc(db, 'guardian_tuitions', job.guardianPhoneKey, 'posts', job.id)
        );
        if (snap.exists()) {
          const data = snap.data() as GuardianTuitionRecord;
          out[job.id] = { ...data, createdAtMs: toMillis(data.createdAt) };
        }
      } catch {
        // Skip unreadable private doc
      }
    })
  );
  return out;
}

export async function adminUpdateTutor(
  tutorId: string,
  tutorPatch: {
    name?: string;
    year?: string;
    batch?: string;
    course?: string;
    subjects?: string[];
    experience?: string;
    preferredAreas?: string[];
    expectedSalary?: number;
    gender?: Gender;
    bio?: string;
    verified?: boolean;
    verificationStatus?: VerificationStatus;
    cooldownUntilMs?: number;
    activeApplicationId?: string;
  },
  docPatch?: {
    phone?: string;
    birthYear?: number;
    existingDoc?: TutorDocument | null;
  }
): Promise<void> {
  const cleanTutorPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof tutorPatch.name === 'string' && tutorPatch.name.trim()) {
    cleanTutorPatch.name = tutorPatch.name.trim().slice(0, 100);
  }
  if (typeof tutorPatch.year === 'string' && tutorPatch.year.trim()) {
    cleanTutorPatch.year = tutorPatch.year.trim().slice(0, 40);
  }
  if (typeof tutorPatch.batch === 'string') {
    cleanTutorPatch.batch = tutorPatch.batch.trim().slice(0, 30);
  }
  if (typeof tutorPatch.course === 'string' && tutorPatch.course.trim()) {
    cleanTutorPatch.course = tutorPatch.course.trim().slice(0, 60);
  }
  if (Array.isArray(tutorPatch.subjects)) {
    cleanTutorPatch.subjects = tutorPatch.subjects.slice(0, 12);
  }
  if (typeof tutorPatch.experience === 'string') {
    cleanTutorPatch.experience = tutorPatch.experience.trim().slice(0, 600);
  }
  if (Array.isArray(tutorPatch.preferredAreas)) {
    cleanTutorPatch.preferredAreas = tutorPatch.preferredAreas.slice(0, 10);
  }
  if (typeof tutorPatch.expectedSalary === 'number' && Number.isFinite(tutorPatch.expectedSalary)) {
    cleanTutorPatch.expectedSalary = Math.max(0, Math.min(100000, Math.round(tutorPatch.expectedSalary)));
  }
  if (tutorPatch.gender === 'male' || tutorPatch.gender === 'female') {
    cleanTutorPatch.gender = tutorPatch.gender;
  }
  if (typeof tutorPatch.bio === 'string') {
    cleanTutorPatch.bio = tutorPatch.bio.trim().slice(0, 800);
  }
  if (tutorPatch.verificationStatus) {
    cleanTutorPatch.verificationStatus = tutorPatch.verificationStatus;
    cleanTutorPatch.verified = tutorPatch.verificationStatus === 'approved';
  } else if (typeof tutorPatch.verified === 'boolean') {
    cleanTutorPatch.verified = tutorPatch.verified;
  }
  if (typeof tutorPatch.cooldownUntilMs === 'number' && Number.isFinite(tutorPatch.cooldownUntilMs)) {
    cleanTutorPatch.cooldownUntilMs = Math.max(0, Math.round(tutorPatch.cooldownUntilMs));
  }
  if (typeof tutorPatch.activeApplicationId === 'string') {
    cleanTutorPatch.activeApplicationId = tutorPatch.activeApplicationId.slice(0, 128);
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tutors', tutorId), cleanTutorPatch);
    if (docPatch && (docPatch.phone || docPatch.birthYear)) {
      const existing = docPatch.existingDoc;
      const phone = normalizeBdPhone(docPatch.phone ?? existing?.phone ?? '').slice(0, 32);
      const birthYear = Math.max(
        1980,
        Math.min(2012, Math.round(docPatch.birthYear ?? existing?.birthYear ?? 2002))
      );
      if (phone.length >= 6) {
        batch.set(doc(db, 'tutor_documents', tutorId), {
          uid: tutorId,
          phone,
          birthYear,
          studentIdImage: (existing?.studentIdImage ?? '').slice(0, 350000),
          nidImage: (existing?.nidImage ?? '').slice(0, 350000),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tutors/${tutorId}`);
  }
}

export async function adminUpdateTuition(
  tuitionId: string,
  guardianPhoneKey: string,
  data: Partial<TuitionPostInput> & {
    status?: TuitionStatus;
    acceptedTutorId?: string;
    contactConfirmed?: boolean;
    contactWindowUntilMs?: number;
  }
): Promise<void> {
  const { publicExtras, privateExtras } = buildOptionalTuitionFields(data);
  const publicPatch: Record<string, unknown> = {
    ...publicExtras,
    updatedAt: serverTimestamp(),
  };
  if (typeof data.title === 'string' && data.title.trim().length >= 3) {
    publicPatch.title = data.title.trim().slice(0, 140);
  }
  if (typeof data.tuitionCode === 'string' && isValidTuitionCode(data.tuitionCode)) {
    publicPatch.tuitionCode = data.tuitionCode.trim().toUpperCase();
  }
  if (typeof data.studentClass === 'string' && data.studentClass.trim()) {
    publicPatch.studentClass = data.studentClass.trim().slice(0, 60);
  }
  if (typeof data.curriculum === 'string' && data.curriculum.trim()) {
    publicPatch.curriculum = data.curriculum.trim().slice(0, 60);
  }
  if (Array.isArray(data.subjects) && data.subjects.length >= 1) {
    publicPatch.subjects = data.subjects.slice(0, 12);
  }
  if (typeof data.area === 'string' && data.area.trim()) {
    publicPatch.area = data.area.trim().slice(0, 80);
  }
  if (typeof data.addressHint === 'string') {
    publicPatch.addressHint = data.addressHint.trim().slice(0, 160);
  }
  if (typeof data.daysPerWeek === 'number' && Number.isFinite(data.daysPerWeek)) {
    publicPatch.daysPerWeek = Math.max(1, Math.min(7, Math.round(data.daysPerWeek)));
  }
  if (typeof data.duration === 'string' && data.duration.trim()) {
    publicPatch.duration = data.duration.trim().slice(0, 40);
  }
  if (typeof data.salary === 'number' && Number.isFinite(data.salary)) {
    publicPatch.salary = Math.max(500, Math.min(200000, Math.round(data.salary)));
  }
  if (data.genderPreference) {
    publicPatch.genderPreference = data.genderPreference;
  }
  if (typeof data.notes === 'string') {
    publicPatch.notes = data.notes.trim().slice(0, 600);
  }
  if (data.status === 'open' || data.status === 'matched' || data.status === 'closed') {
    publicPatch.status = data.status;
  }
  if (typeof data.acceptedTutorId === 'string') {
    publicPatch.acceptedTutorId = data.acceptedTutorId.slice(0, 128);
  }
  if (typeof data.contactConfirmed === 'boolean') {
    publicPatch.contactConfirmed = data.contactConfirmed;
  }
  if (typeof data.contactWindowUntilMs === 'number' && Number.isFinite(data.contactWindowUntilMs)) {
    publicPatch.contactWindowUntilMs = Math.max(0, Math.round(data.contactWindowUntilMs));
  }

  const privatePatch: Record<string, unknown> = {
    ...publicPatch,
    ...privateExtras,
  };
  if (typeof data.guardianPhone === 'string' && data.guardianPhone.trim().length >= 6) {
    privatePatch.guardianPhone = normalizeBdPhone(data.guardianPhone).slice(0, 32);
  }
  if (typeof data.fullAddress === 'string') {
    privatePatch.fullAddress = data.fullAddress.trim().slice(0, 240);
  }

  try {
    const ops: Array<(batch: WriteBatch) => void> = [
      (batch) => batch.update(doc(db, 'tuitions', tuitionId), publicPatch),
    ];
    const privateRef = doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', tuitionId);
    const privateSnap = await getDoc(privateRef).catch(() => null);
    if (privateSnap && privateSnap.exists()) {
      ops.push((batch) => batch.update(privateRef, privatePatch));
    }
    await commitBatchOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tuitions/${tuitionId}`);
  }
}

export async function adminUpdateApplication(
  app: TuitionApplication,
  patch: {
    status?: ApplicationStatus;
    message?: string;
    tutorPhoneShared?: string;
    guardianPhoneShared?: string;
    guardianNameShared?: string;
    guardianAddressShared?: string;
    contactConfirmed?: boolean;
    contactWindowUntilMs?: number;
    syncTuitionAndTutor?: boolean;
  }
): Promise<void> {
  const appPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.status === 'pending' || patch.status === 'accepted' || patch.status === 'declined') {
    appPatch.status = patch.status;
  }
  if (typeof patch.message === 'string') {
    appPatch.message = patch.message.trim().slice(0, 500);
  }
  if (typeof patch.tutorPhoneShared === 'string') {
    appPatch.tutorPhoneShared = patch.tutorPhoneShared.trim().slice(0, 32);
  }
  if (typeof patch.guardianPhoneShared === 'string') {
    appPatch.guardianPhoneShared = patch.guardianPhoneShared.trim().slice(0, 32);
  }
  if (typeof patch.guardianNameShared === 'string') {
    appPatch.guardianNameShared = patch.guardianNameShared.trim().slice(0, 100);
  }
  if (typeof patch.guardianAddressShared === 'string') {
    appPatch.guardianAddressShared = patch.guardianAddressShared.trim().slice(0, 240);
  }
  if (typeof patch.contactConfirmed === 'boolean') {
    appPatch.contactConfirmed = patch.contactConfirmed;
  }
  if (typeof patch.contactWindowUntilMs === 'number' && Number.isFinite(patch.contactWindowUntilMs)) {
    appPatch.contactWindowUntilMs = Math.max(0, Math.round(patch.contactWindowUntilMs));
  }

  try {
    const ops: Array<(batch: WriteBatch) => void> = [];
    const masterRef = doc(db, 'applications', app.id);
    const tutorRef = doc(db, 'tutor_applications', app.tutorId, 'items', app.id);
    const guardianRef = doc(db, 'guardian_applications', app.guardianPhoneKey, 'items', app.id);

    const [tSnap, gSnap] = await Promise.all([
      getDoc(tutorRef).catch(() => null),
      getDoc(guardianRef).catch(() => null),
    ]);

    ops.push((b) => b.update(masterRef, appPatch));
    if (tSnap?.exists()) ops.push((b) => b.update(tutorRef, appPatch));
    if (gSnap?.exists()) ops.push((b) => b.update(guardianRef, appPatch));

    if (patch.syncTuitionAndTutor && patch.status) {
      const tuitionRef = doc(db, 'tuitions', app.tuitionId);
      const gTuitionRef = doc(db, 'guardian_tuitions', app.guardianPhoneKey, 'posts', app.tuitionId);
      const [pubTSnap, privTSnap] = await Promise.all([
        getDoc(tuitionRef).catch(() => null),
        getDoc(gTuitionRef).catch(() => null),
      ]);
      const tuitionPatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (patch.status === 'accepted') {
        tuitionPatch.status = 'matched';
        tuitionPatch.acceptedTutorId = app.tutorId;
        if (typeof patch.contactConfirmed === 'boolean') {
          tuitionPatch.contactConfirmed = patch.contactConfirmed;
        }
        if (typeof patch.contactWindowUntilMs === 'number') {
          tuitionPatch.contactWindowUntilMs = Math.max(0, Math.round(patch.contactWindowUntilMs));
        }
      } else if (patch.status === 'declined' || patch.status === 'pending') {
        if (pubTSnap?.exists() && (pubTSnap.data() as TuitionPost).acceptedTutorId === app.tutorId) {
          tuitionPatch.status = 'open';
          tuitionPatch.acceptedTutorId = '';
          tuitionPatch.contactConfirmed = false;
          tuitionPatch.contactWindowUntilMs = 0;
        }
      }
      if (Object.keys(tuitionPatch).length > 1) {
        if (pubTSnap?.exists()) ops.push((b) => b.update(tuitionRef, tuitionPatch));
        if (privTSnap?.exists()) ops.push((b) => b.update(gTuitionRef, tuitionPatch));
      }
      if (patch.status === 'declined') {
        const tutorProfRef = doc(db, 'tutors', app.tutorId);
        const tutorProfSnap = await getDoc(tutorProfRef).catch(() => null);
        if (tutorProfSnap?.exists()) {
          ops.push((b) =>
            b.update(tutorProfRef, {
              cooldownUntilMs: 0,
              activeApplicationId: '',
              updatedAt: serverTimestamp(),
            })
          );
        }
      }
    }

    await commitBatchOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `applications/${app.id}`);
  }
}

export async function deleteApplicationAdmin(app: TuitionApplication): Promise<void> {
  try {
    const ops: Array<(batch: WriteBatch) => void> = [
      (b) => b.delete(doc(db, 'applications', app.id)),
      (b) => b.delete(doc(db, 'tutor_applications', app.tutorId, 'items', app.id)),
      (b) => b.delete(doc(db, 'guardian_applications', app.guardianPhoneKey, 'items', app.id)),
    ];
    await commitBatchOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `applications/${app.id}`);
  }
}

export async function deleteTuitionCompletelyAdmin(
  tuitionId: string,
  guardianPhoneKey?: string
): Promise<void> {
  try {
    const ops: Array<(batch: WriteBatch) => void> = [
      (b) => b.delete(doc(db, 'tuitions', tuitionId)),
    ];
    if (guardianPhoneKey) {
      ops.push((b) => b.delete(doc(db, 'guardian_tuitions', guardianPhoneKey, 'posts', tuitionId)));
      // Delete notifications linked to this tuition
      const notifSnap = await getDocs(
        query(collection(db, 'guardian_notifications', guardianPhoneKey, 'items'), limit(100))
      ).catch(() => null);
      if (notifSnap) {
        for (const n of notifSnap.docs) {
          if ((n.data() as GuardianNotification).tuitionId === tuitionId) {
            ops.push((b) => b.delete(n.ref));
          }
        }
      }
    }
    // Cascade delete all applications linked to this tuition
    const appsSnap = await getDocs(
      query(collection(db, 'applications'), where('tuitionId', '==', tuitionId), limit(100))
    ).catch(() => null);
    if (appsSnap) {
      for (const d of appsSnap.docs) {
        const app = d.data() as TuitionApplication;
        ops.push((b) => b.delete(d.ref));
        ops.push((b) => b.delete(doc(db, 'tutor_applications', app.tutorId, 'items', app.id)));
        ops.push((b) =>
          b.delete(doc(db, 'guardian_applications', app.guardianPhoneKey, 'items', app.id))
        );
      }
    }
    await commitBatchOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tuitions/${tuitionId}`);
  }
}

export async function deleteTutorCompletelyAdmin(tutorId: string): Promise<void> {
  try {
    const ops: Array<(batch: WriteBatch) => void> = [
      (b) => b.delete(doc(db, 'tutors', tutorId)),
      (b) => b.delete(doc(db, 'tutor_documents', tutorId)),
    ];

    // Delete matching tutor_auth record
    const authSnap = await getDocs(
      query(collection(db, 'tutor_auth'), where('tutorId', '==', tutorId), limit(20))
    ).catch(() => null);
    if (authSnap) {
      for (const d of authSnap.docs) {
        ops.push((b) => b.delete(d.ref));
      }
    }

    // Delete all applications by this tutor across master, tutor, and guardian collections
    const appsSnap = await getDocs(
      query(collection(db, 'applications'), where('tutorId', '==', tutorId), limit(100))
    ).catch(() => null);
    const seenAppIds = new Set<string>();
    if (appsSnap) {
      for (const d of appsSnap.docs) {
        const app = d.data() as TuitionApplication;
        seenAppIds.add(app.id);
        ops.push((b) => b.delete(d.ref));
        ops.push((b) => b.delete(doc(db, 'tutor_applications', tutorId, 'items', app.id)));
        ops.push((b) =>
          b.delete(doc(db, 'guardian_applications', app.guardianPhoneKey, 'items', app.id))
        );
      }
    }

    const tutorAppsSnap = await getDocs(
      query(collection(db, 'tutor_applications', tutorId, 'items'), limit(100))
    ).catch(() => null);
    if (tutorAppsSnap) {
      for (const d of tutorAppsSnap.docs) {
        if (!seenAppIds.has(d.id)) {
          ops.push((b) => b.delete(d.ref));
        }
      }
    }

    // Reset any tuitions that were matched to this deleted tutor
    const matchedTuitionsSnap = await getDocs(
      query(collection(db, 'tuitions'), where('acceptedTutorId', '==', tutorId), limit(40))
    ).catch(() => null);
    if (matchedTuitionsSnap) {
      for (const d of matchedTuitionsSnap.docs) {
        const job = d.data() as TuitionPost;
        const resetPatch = {
          status: 'open' as const,
          acceptedTutorId: '',
          contactConfirmed: false,
          contactWindowUntilMs: 0,
          updatedAt: serverTimestamp(),
        };
        ops.push((b) => b.update(d.ref, resetPatch));
        const privRef = doc(db, 'guardian_tuitions', job.guardianPhoneKey, 'posts', job.id);
        const privSnap = await getDoc(privRef).catch(() => null);
        if (privSnap?.exists()) {
          ops.push((b) => b.update(privRef, resetPatch));
        }
      }
    }

    await commitBatchOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tutors/${tutorId}`);
  }
}

export async function wipeAllDataAdmin(): Promise<{ deletedDocs: number }> {
  const ops: Array<(batch: WriteBatch) => void> = [];
  const guardianKeys = new Set<string>();
  const tutorIds = new Set<string>();

  try {
    const [tutorsSnap, docsSnap, tutorAuthSnap, guardianAuthSnap, tuitionsSnap, appsSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'tutors'), limit(500))),
        getDocs(query(collection(db, 'tutor_documents'), limit(500))),
        getDocs(query(collection(db, 'tutor_auth'), limit(500))).catch(() => null),
        getDocs(query(collection(db, 'guardian_auth'), limit(500))).catch(() => null),
        getDocs(query(collection(db, 'tuitions'), limit(500))),
        getDocs(query(collection(db, 'applications'), limit(500))),
      ]);

    for (const d of tutorsSnap.docs) {
      tutorIds.add(d.id);
      ops.push((b) => b.delete(d.ref));
    }
    for (const d of docsSnap.docs) {
      tutorIds.add(d.id);
      ops.push((b) => b.delete(d.ref));
    }
    if (tutorAuthSnap) {
      for (const d of tutorAuthSnap.docs) {
        const rec = d.data() as TutorAuthRecord;
        if (rec.tutorId) tutorIds.add(rec.tutorId);
        ops.push((b) => b.delete(d.ref));
      }
    }
    if (guardianAuthSnap) {
      for (const d of guardianAuthSnap.docs) {
        guardianKeys.add(d.id);
        ops.push((b) => b.delete(d.ref));
      }
    }
    for (const d of tuitionsSnap.docs) {
      const job = d.data() as TuitionPost;
      if (job.guardianPhoneKey) {
        guardianKeys.add(job.guardianPhoneKey);
        ops.push((b) => b.delete(doc(db, 'guardian_tuitions', job.guardianPhoneKey, 'posts', d.id)));
      }
      ops.push((b) => b.delete(d.ref));
    }
    for (const d of appsSnap.docs) {
      const app = d.data() as TuitionApplication;
      if (app.guardianPhoneKey) {
        guardianKeys.add(app.guardianPhoneKey);
        ops.push((b) => b.delete(doc(db, 'guardian_applications', app.guardianPhoneKey, 'items', d.id)));
      }
      if (app.tutorId) {
        tutorIds.add(app.tutorId);
        ops.push((b) => b.delete(doc(db, 'tutor_applications', app.tutorId, 'items', d.id)));
      }
      ops.push((b) => b.delete(d.ref));
    }

    // Delete any remaining guardian_notifications and guardian_tuitions/applications under known keys
    for (const gKey of guardianKeys) {
      const [gNotifs, gPosts, gApps] = await Promise.all([
        getDocs(query(collection(db, 'guardian_notifications', gKey, 'items'), limit(200))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'guardian_tuitions', gKey, 'posts'), limit(200))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'guardian_applications', gKey, 'items'), limit(200))).catch(
          () => null
        ),
      ]);
      for (const s of [gNotifs, gPosts, gApps]) {
        if (!s) continue;
        for (const d of s.docs) {
          ops.push((b) => b.delete(d.ref));
        }
      }
    }

    // Delete any remaining tutor_applications under known tutorIds
    for (const tid of tutorIds) {
      const tApps = await getDocs(
        query(collection(db, 'tutor_applications', tid, 'items'), limit(200))
      ).catch(() => null);
      if (tApps) {
        for (const d of tApps.docs) {
          ops.push((b) => b.delete(d.ref));
        }
      }
    }

    await commitBatchOps(ops);
    return { deletedDocs: ops.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'wipe_all');
  }
}

export async function fetchSiteCatalog(): Promise<SiteCatalog> {
  try {
    const snap = await getDoc(doc(db, 'site_config', 'catalog'));
    if (!snap.exists()) {
      return {
        sessions: [...DEFAULT_SITE_CATALOG.sessions],
        areas: [...DEFAULT_SITE_CATALOG.areas],
        subjects: [...DEFAULT_SITE_CATALOG.subjects],
        studentClasses: [...DEFAULT_SITE_CATALOG.studentClasses],
        curriculums: [...DEFAULT_SITE_CATALOG.curriculums],
      };
    }
    const raw = snap.data() as Partial<SiteCatalog>;
    return {
      sessions: cleanCatalogList(raw.sessions, DEFAULT_SITE_CATALOG.sessions),
      areas: cleanCatalogList(raw.areas, DEFAULT_SITE_CATALOG.areas),
      subjects: cleanCatalogList(raw.subjects, DEFAULT_SITE_CATALOG.subjects),
      studentClasses: cleanCatalogList(raw.studentClasses, DEFAULT_SITE_CATALOG.studentClasses),
      curriculums: cleanCatalogList(raw.curriculums, DEFAULT_SITE_CATALOG.curriculums),
    };
  } catch (error) {
    console.warn('Site catalog fetch failed, using defaults:', error);
    return {
      sessions: [...DEFAULT_SITE_CATALOG.sessions],
      areas: [...DEFAULT_SITE_CATALOG.areas],
      subjects: [...DEFAULT_SITE_CATALOG.subjects],
      studentClasses: [...DEFAULT_SITE_CATALOG.studentClasses],
      curriculums: [...DEFAULT_SITE_CATALOG.curriculums],
    };
  }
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

