import {
  ApplicationStatus,
  Gender,
  GenderPreference,
  Language,
  VerificationStatus,
} from '../types';

export const CMC_COLLEGE_NAME = 'Chittagong Medical College' as const;
export const ADMIN_EMAILS = ['fahiim.shahriiar@gmail.com'] as const;
export const COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface MinimalApplication {
  id: string;
  status: ApplicationStatus;
  createdAtMs: number;
  tuitionTitle?: string;
}

export interface CooldownState {
  locked: boolean;
  remainingMs: number;
  untilMs: number;
  reason: 'ready' | 'active_24h' | 'declined_reset';
  activeApplication: MinimalApplication | null;
}

export function normalizeBdPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    return '0' + digits.slice(3);
  }
  return digits;
}

export function isValidBdPhone(raw: string): boolean {
  const normalized = normalizeBdPhone(raw);
  return /^01[3-9]\d{8}$/.test(normalized);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 180);
}

export function isValidEmail(raw: string): boolean {
  const clean = normalizeEmail(raw);
  if (clean.length < 5 || clean.length > 180) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export function maskEmail(raw: string): string {
  const clean = normalizeEmail(raw);
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '•••';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0] ?? '•'}***@${domain}`;
  }
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

export function computeCooldownState(
  applications: MinimalApplication[],
  explicitCooldownUntilMs: number,
  nowMs: number
): CooldownState {
  const sorted = [...applications].sort((a, b) => b.createdAtMs - a.createdAtMs);
  const latest = sorted[0] ?? null;

  // If the most recent application was declined by the guardian, unlock immediately.
  if (latest && latest.status === 'declined') {
    return {
      locked: false,
      remainingMs: 0,
      untilMs: 0,
      reason: 'declined_reset',
      activeApplication: null,
    };
  }

  let candidateUntil = explicitCooldownUntilMs > 0 ? explicitCooldownUntilMs : 0;
  let activeApp: MinimalApplication | null = null;

  if (latest && (latest.status === 'pending' || latest.status === 'accepted')) {
    const appExpiry = latest.createdAtMs + COOLDOWN_MS;
    if (appExpiry > candidateUntil) {
      candidateUntil = appExpiry;
    }
    if (appExpiry > nowMs) {
      activeApp = latest;
    }
  }

  if (candidateUntil > nowMs) {
    return {
      locked: true,
      remainingMs: candidateUntil - nowMs,
      untilMs: candidateUntil,
      reason: 'active_24h',
      activeApplication: activeApp ?? latest,
    };
  }

  return {
    locked: false,
    remainingMs: 0,
    untilMs: 0,
    reason: 'ready',
    activeApplication: null,
  };
}

export function formatRemainingTime(remainingMs: number): string {
  const safe = Math.max(0, Math.floor(remainingMs / 1000));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatCurrencyBDT(amount: number, lang: Language): string {
  const formatted = amount.toLocaleString('en-US');
  return lang === 'bn' ? `৳${formatted}/মাস` : `BDT ${formatted}/mo`;
}

export function maskPhoneUntilAccepted(phone: string, accepted: boolean): string {
  if (accepted && phone.trim().length > 0) {
    return phone;
  }
  return '•••••••••••';
}

export function detectMultiClick(
  previousTimestamps: number[],
  nowMs: number,
  requiredClicks = 5,
  windowMs = 2500
): { triggered: boolean; timestamps: number[] } {
  const recent = [...previousTimestamps, nowMs].filter((t) => nowMs - t <= windowMs);
  if (recent.length >= requiredClicks) {
    return { triggered: true, timestamps: [] };
  }
  return { triggered: false, timestamps: recent };
}

export function detectTripleClick(
  previousTimestamps: number[],
  nowMs: number,
  windowMs = 1500
): { triggered: boolean; timestamps: number[] } {
  return detectMultiClick(previousTimestamps, nowMs, 3, windowMs);
}

export function isAuthorizedAdminEmail(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined
): boolean {
  if (!email || !emailVerified) return false;
  const normalized = email.trim().toLowerCase();
  return (ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export interface TutorValidationInput {
  name: string;
  phone: string;
  year: string;
  batch: string;
  course: string;
  subjects: string[];
  experience: string;
  birthYear: number;
  studentIdImage: string;
  nidImage: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateTutorProfileInput(
  input: TutorValidationInput,
  lang: Language
): ValidationResult {
  const errors: Record<string, string> = {};
  const bn = lang === 'bn';

  if (input.name.trim().length < 2) {
    errors.name = bn ? 'পূর্ণ নাম লিখুন।' : 'Enter your full name.';
  }
  if (!isValidBdPhone(input.phone)) {
    errors.phone = bn
      ? 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন 017XXXXXXXX)।'
      : 'Enter a valid Bangladesh mobile number (e.g. 017XXXXXXXX).';
  }
  if (!input.year.trim()) {
    errors.year = bn ? 'বর্ষ নির্বাচন করুন।' : 'Select your academic year.';
  }
  if (!input.course.trim()) {
    errors.course = bn ? 'কোর্স নির্বাচন করুন।' : 'Select your course.';
  }
  if (!Number.isFinite(input.birthYear) || input.birthYear < 1980 || input.birthYear > 2012) {
    errors.birthYear = bn
      ? 'সঠিক জন্ম সাল দিন (১৯৮০–২০১২)।'
      : 'Enter a valid birth year (1980–2012).';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function hasVerificationDocument(
  studentIdImage: string | undefined | null,
  nidImage: string | undefined | null
): boolean {
  const hasStudentId = Boolean(studentIdImage && studentIdImage.trim().length >= 20);
  const hasNid = Boolean(nidImage && nidImage.trim().length >= 20);
  return hasStudentId || hasNid;
}

export function computeAutoVerificationState(
  hasDocs: boolean,
  currentStatus: VerificationStatus = 'pending'
): { verified: boolean; verificationStatus: VerificationStatus; autoVerified: boolean } {
  if (currentStatus === 'rejected') {
    return { verified: false, verificationStatus: 'rejected', autoVerified: false };
  }
  if (hasDocs) {
    return { verified: true, verificationStatus: 'approved', autoVerified: currentStatus !== 'approved' };
  }
  return {
    verified: currentStatus === 'approved',
    verificationStatus: currentStatus,
    autoVerified: false,
  };
}

export interface TuitionValidationInput {
  title?: string;
  studentClass: string;
  curriculum: string;
  subjects: string[];
  area: string;
  daysPerWeek: number;
  salary: number;
  guardianPhone: string;
}

export function buildAutoTuitionTitle(
  studentClass: string,
  subjects: string[],
  area: string
): string {
  const subj = subjects.slice(0, 2).join(', ') || 'Tuition';
  return `${studentClass} — ${subj} (${area})`.trim().slice(0, 140);
}

export function validateTuitionPostInput(
  input: TuitionValidationInput,
  lang: Language
): ValidationResult {
  const errors: Record<string, string> = {};
  const bn = lang === 'bn';

  if (!input.studentClass.trim()) {
    errors.studentClass = bn ? 'শ্রেণি নির্বাচন করুন।' : 'Select the student class.';
  }
  if (!input.curriculum.trim()) {
    errors.curriculum = bn ? 'মাধ্যম নির্বাচন করুন।' : 'Select the curriculum.';
  }
  if (input.subjects.length === 0) {
    errors.subjects = bn ? 'অন্তত ১টি বিষয় নির্বাচন করুন।' : 'Select at least one subject.';
  }
  if (!input.area.trim()) {
    errors.area = bn ? 'চট্টগ্রামের এলাকা নির্বাচন করুন।' : 'Select an area in Chattogram.';
  }
  if (!Number.isFinite(input.daysPerWeek) || input.daysPerWeek < 1 || input.daysPerWeek > 7) {
    errors.daysPerWeek = bn ? 'সপ্তাহে ১ থেকে ৭ দিন হতে হবে।' : 'Days per week must be 1–7.';
  }
  if (!Number.isFinite(input.salary) || input.salary < 500 || input.salary > 200000) {
    errors.salary = bn
      ? 'সম্মানী ৫০০ থেকে ২,০০,০০০ টাকার মধ্যে দিন।'
      : 'Salary must be between BDT 500 and 200,000.';
  }
  if (!isValidBdPhone(input.guardianPhone)) {
    errors.guardianPhone = bn
      ? 'সঠিক যোগাযোগের মোবাইল নম্বর দিন।'
      : 'Enter a valid Bangladesh phone number.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function matchesGenderPreference(pref: GenderPreference, tutorGender: Gender): boolean {
  if (pref === 'any') return true;
  return pref === tutorGender;
}

export interface TuitionAvailabilityLike {
  id: string;
  status: 'open' | 'matched' | 'closed';
  contactWindowUntilMs?: number;
  contactConfirmed?: boolean;
}

export function isTuitionAvailableForApply(
  tuition: TuitionAvailabilityLike,
  nowMs: number
): boolean {
  if (tuition.status === 'open') return true;
  if (
    tuition.status === 'matched' &&
    !tuition.contactConfirmed &&
    typeof tuition.contactWindowUntilMs === 'number' &&
    tuition.contactWindowUntilMs > 0 &&
    nowMs >= tuition.contactWindowUntilMs
  ) {
    return true;
  }
  return false;
}

export function isContactWindowExpired(
  app: {
    status: ApplicationStatus;
    contactWindowUntilMs?: number;
    contactConfirmed?: boolean;
  },
  nowMs: number
): boolean {
  return (
    app.status === 'accepted' &&
    !app.contactConfirmed &&
    typeof app.contactWindowUntilMs === 'number' &&
    app.contactWindowUntilMs > 0 &&
    nowMs >= app.contactWindowUntilMs
  );
}

export function getVisibleTuitionsForTutor<T extends TuitionAvailabilityLike>(
  tuitions: T[],
  applications: { tuitionId: string; status: ApplicationStatus }[],
  nowMs: number
): T[] {
  const declinedIds = new Set(
    applications.filter((a) => a.status === 'declined').map((a) => a.tuitionId)
  );
  return tuitions.filter(
    (job) => !declinedIds.has(job.id) && isTuitionAvailableForApply(job, nowMs)
  );
}

export function toTelHref(rawPhone: string): string {
  const normalized = normalizeBdPhone(rawPhone);
  if (!/^01[3-9]\d{8}$/.test(normalized)) {
    const digits = rawPhone.replace(/\D/g, '');
    return digits.length >= 6 ? `tel:${digits}` : '';
  }
  return `tel:+88${normalized}`;
}

export function toWhatsAppHref(rawPhone: string, text?: string): string {
  const normalized = normalizeBdPhone(rawPhone);
  if (!/^01[3-9]\d{8}$/.test(normalized)) {
    return '';
  }
  const base = `https://wa.me/88${normalized}`;
  const cleanText = text?.trim();
  if (!cleanText) return base;
  return `${base}?text=${encodeURIComponent(cleanText.slice(0, 600))}`;
}

export function buildTuitionForwardText(tuition: {
  id: string;
  tuitionCode?: string;
  studentClass: string;
  area: string;
  subjects: string[];
  salary: number;
  daysPerWeek: number;
}): string {
  const code = getTuitionCode(tuition);
  const url = buildTuitionShareUrl(tuition.id, code);
  const subjects = tuition.subjects.slice(0, 3).join(', ');
  return `CMC Tutors #${code}: ${tuition.studentClass} (${subjects}) in ${tuition.area}, ${tuition.daysPerWeek}d/wk, BDT ${tuition.salary.toLocaleString('en-US')}/mo. View & apply: ${url}`;
}

export function buildApplicationForwardText(app: {
  id: string;
  tuitionCode?: string;
  guardianPhoneKey: string;
  tutorName: string;
  tutorYear: string;
}): string {
  const url = buildApplicationShareUrl(app.id, app.guardianPhoneKey);
  const codeTag = app.tuitionCode ? ` #${app.tuitionCode.toUpperCase()}` : '';
  return `CMC Tutors${codeTag}: ${app.tutorName} (${app.tutorYear}) applied to your tuition. View & approve: ${url}`;
}

export const PUBLIC_SITE_URL = 'https://cmctutors.vercel.app' as const;

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateTuitionCode(length = 5): string {
  const safeLen = Math.max(4, Math.min(8, length));
  const out: string[] = [];
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(safeLen);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < safeLen; i++) {
      out.push(CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length]);
    }
    return out.join('');
  }
  for (let i = 0; i < safeLen; i++) {
    out.push(CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]);
  }
  return out.join('');
}

export function deriveShortCodeFromId(id: string, length = 5): string {
  let hash = 2166136261;
  const src = id.trim();
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  let out = '';
  let n = hash >>> 0;
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[n % CODE_ALPHABET.length];
    n = Math.floor(n / CODE_ALPHABET.length) || ((hash >>> (i * 3 + 1)) + i + 7);
  }
  return out;
}

export function isValidTuitionCode(raw: string | undefined | null): boolean {
  if (!raw) return false;
  return /^[A-Za-z0-9]{4,10}$/.test(raw.trim());
}

export function getTuitionCode(tuition: { id: string; tuitionCode?: string }): string {
  if (tuition.tuitionCode && isValidTuitionCode(tuition.tuitionCode)) {
    return tuition.tuitionCode.trim().toUpperCase();
  }
  return deriveShortCodeFromId(tuition.id);
}

export function buildTuitionShareUrl(tuitionId: string, tuitionCode?: string): string {
  if (tuitionCode && isValidTuitionCode(tuitionCode)) {
    return `${PUBLIC_SITE_URL}/?c=${encodeURIComponent(tuitionCode.trim().toUpperCase())}`;
  }
  const safeId = encodeURIComponent(tuitionId.trim());
  return `${PUBLIC_SITE_URL}/?tuition=${safeId}`;
}

export function buildApplicationShareUrl(applicationId: string, guardianPhoneKey: string): string {
  const safeApp = encodeURIComponent(applicationId.trim());
  const safeKey = encodeURIComponent(guardianPhoneKey.trim());
  return `${PUBLIC_SITE_URL}/?app=${safeApp}&g=${safeKey}`;
}

export interface DeepLinkParams {
  tuitionId: string | null;
  tuitionCode: string | null;
  applicationId: string | null;
  guardianPhoneKey: string | null;
}

export function parseDeepLinkParams(search: string): DeepLinkParams {
  const params = new URLSearchParams(search);
  const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;
  const codePattern = /^[a-zA-Z0-9]{4,10}$/;
  const gKeyPattern = /^g_[a-f0-9]{32}$/;

  const rawTuition = params.get('tuition')?.trim() ?? '';
  const rawCode = (params.get('c') || params.get('code') || '').trim();
  const rawApp = params.get('app')?.trim() ?? '';
  const rawG = params.get('g')?.trim() ?? '';

  return {
    tuitionId: idPattern.test(rawTuition) ? rawTuition : null,
    tuitionCode: codePattern.test(rawCode) ? rawCode.toUpperCase() : null,
    applicationId: idPattern.test(rawApp) ? rawApp : null,
    guardianPhoneKey: gKeyPattern.test(rawG) ? rawG : null,
  };
}
