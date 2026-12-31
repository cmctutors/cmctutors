import {
  ApplicationStatus,
  Gender,
  GenderPreference,
  Language,
  VerificationStatus,
} from '../types';

export const CMC_COLLEGE_NAME = 'Chittagong Medical College' as const;
export const ADMIN_EMAILS = ['fahiim.shahriiar@gmail.com'] as const;
export const COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours (used for approval & contact windows)
export const MAX_APPLICATIONS_PER_TUITION = 3 as const;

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
  _applications: MinimalApplication[],
  _explicitCooldownUntilMs: number,
  _nowMs: number
): CooldownState {
  // Tutor application cooldown is disabled — tutors can apply to multiple tuitions freely.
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
  return lang === 'bn' ? `৳${formatted}/মাস` : `BDT ${formatted}/Month`;
}

export function normalizeDurationOption(raw: string | undefined | null): '1 Hour' | '1.2 Hours' | '1.5 Hours' | '2 Hours' {
  const clean = (raw ?? '').trim().toLowerCase();
  if (/^1(?:\.0)?\s*(?:h|hr|hrs|hour|hours)?$/.test(clean)) return '1 Hour';
  if (/^1\.2\s*(?:h|hr|hrs|hour|hours)?$/.test(clean)) return '1.2 Hours';
  if (/^2(?:\.0)?\s*(?:h|hr|hrs|hour|hours)?$/.test(clean)) return '2 Hours';
  return '1.5 Hours';
}

export function formatTime12h(raw: string | undefined | null): string {
  const clean = (raw ?? '').trim();
  if (!clean) return '';
  const m24 = clean.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m24) return clean;
  const h = Number(m24[1]);
  const min = m24[2];
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${min} ${period}`;
}

export function parseTimeTo24h(raw: string | undefined | null): string {
  const clean = (raw ?? '').trim();
  if (!clean) return '';
  const m24 = clean.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (m24) return `${m24[1].padStart(2, '0')}:${m24[2]}`;
  const m12 = clean.match(/(\d{1,2}):([0-5]\d)\s*(AM|PM)/i);
  if (!m12) return '';
  let h = Number(m12[1]);
  const min = m12[2];
  const period = m12[3].toUpperCase();
  if (h < 1 || h > 12) return '';
  if (period === 'PM' && h < 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${min}`;
}

export function splitPresetAndCustomNotes(
  rawNotes: string | undefined | null,
  presets: readonly string[]
): { selected: string[]; custom: string } {
  const raw = (rawNotes ?? '').trim();
  if (!raw) return { selected: [], custom: '' };
  const parts = raw
    .split(/\s*[·|\n]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const presetMap = new Map(presets.map((p) => [p.toLowerCase(), p]));
  const selected: string[] = [];
  const customParts: string[] = [];
  for (const part of parts) {
    const matched = presetMap.get(part.toLowerCase());
    if (matched) {
      if (!selected.includes(matched)) selected.push(matched);
    } else {
      customParts.push(part);
    }
  }
  return { selected, custom: customParts.join(' · ') };
}

export function composeTuitionNotes(selected: string[], custom: string): string {
  const cleanCustom = custom.trim();
  const items = [...selected.filter(Boolean), ...(cleanCustom ? [cleanCustom] : [])];
  return items.join(' · ').slice(0, 600);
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

export function canTutorApplyWithDocs(
  studentIdImage: string | undefined | null,
  nidImage: string | undefined | null,
  verificationStatus?: VerificationStatus
): boolean {
  if (verificationStatus === 'rejected') return false;
  return hasVerificationDocument(studentIdImage, nidImage);
}

export function normalizeCourseLabel(course: string | undefined | null): string {
  const trimmed = (course ?? '').trim();
  if (!trimmed) return '';
  if (/^bds\s*\(?\s*(dental|ডেন্টাল)\s*\)?$/i.test(trimmed)) {
    return 'BDS';
  }
  return trimmed;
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
  acceptedTutorId?: string;
  applicationCount?: number;
  contactWindowUntilMs?: number;
  contactConfirmed?: boolean;
}

export function isTuitionClosedOnTimeline(tuition: TuitionAvailabilityLike): boolean {
  return (
    (tuition.status === 'closed' || tuition.status === 'matched') &&
    Boolean(tuition.acceptedTutorId && tuition.acceptedTutorId.trim().length > 0)
  );
}

export function isTuitionAvailableForApply(
  tuition: TuitionAvailabilityLike,
  _nowMs: number
): boolean {
  if (tuition.status !== 'open') return false;
  return (tuition.applicationCount ?? 0) < MAX_APPLICATIONS_PER_TUITION;
}

export function isTuitionVisibleOnTimeline(tuition: TuitionAvailabilityLike): boolean {
  // Once a guardian accepts a tutor, show the post back on timeline with status "Closed".
  if (isTuitionClosedOnTimeline(tuition)) return true;
  // Open posts stay visible until 3 tutors have applied, then hide until guardian accepts one.
  if (tuition.status === 'open') {
    return (tuition.applicationCount ?? 0) < MAX_APPLICATIONS_PER_TUITION;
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

export function getApprovalRemainingMs(
  app: { status: ApplicationStatus; createdAtMs?: number },
  nowMs: number
): number {
  if (app.status !== 'pending') return 0;
  if (typeof app.createdAtMs !== 'number' || !Number.isFinite(app.createdAtMs) || app.createdAtMs <= 0) {
    return COOLDOWN_MS;
  }
  return Math.max(0, app.createdAtMs + COOLDOWN_MS - nowMs);
}

export function isApprovalWindowExpired(
  app: { status: ApplicationStatus; createdAtMs?: number },
  nowMs: number
): boolean {
  if (app.status !== 'pending') return false;
  if (typeof app.createdAtMs !== 'number' || !Number.isFinite(app.createdAtMs) || app.createdAtMs <= 0) {
    return false;
  }
  return nowMs >= app.createdAtMs + COOLDOWN_MS;
}

export function getVisibleTuitionsForTutor<T extends TuitionAvailabilityLike>(
  tuitions: T[],
  applications: { tuitionId: string; status: ApplicationStatus }[],
  _nowMs: number
): T[] {
  const declinedIds = new Set(
    applications.filter((a) => a.status === 'declined').map((a) => a.tuitionId)
  );
  return tuitions.filter((job) => {
    if (isTuitionClosedOnTimeline(job)) return true;
    return !declinedIds.has(job.id) && isTuitionVisibleOnTimeline(job);
  });
}

export type TuitionSortOption = 'newest' | 'salary_desc' | 'salary_asc' | 'days_asc';

export function sortTuitionsForTimeline<
  T extends TuitionAvailabilityLike & {
    tuitionCode?: string;
    salary?: number;
    daysPerWeek?: number;
    createdAtMs?: number;
  }
>(tuitions: T[], sortBy: TuitionSortOption = 'newest'): T[] {
  return [...tuitions].sort((a, b) => {
    const aClosed = isTuitionClosedOnTimeline(a) ? 1 : 0;
    const bClosed = isTuitionClosedOnTimeline(b) ? 1 : 0;
    if (aClosed !== bClosed) return aClosed - bClosed;

    if (sortBy === 'salary_desc') {
      const diff = (b.salary ?? 0) - (a.salary ?? 0);
      if (diff !== 0) return diff;
    } else if (sortBy === 'salary_asc') {
      const diff = (a.salary ?? 0) - (b.salary ?? 0);
      if (diff !== 0) return diff;
    } else if (sortBy === 'days_asc') {
      const diff = (a.daysPerWeek ?? 0) - (b.daysPerWeek ?? 0);
      if (diff !== 0) return diff;
      const salDiff = (b.salary ?? 0) - (a.salary ?? 0);
      if (salDiff !== 0) return salDiff;
    }

    const timeDiff = (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0);
    if (timeDiff !== 0) return timeDiff;
    return getTuitionCode(a).localeCompare(getTuitionCode(b));
  });
}

const GUARDIAN_TUITION_STATUS_RANK: Record<'open' | 'matched' | 'closed', number> = {
  open: 0,
  matched: 1,
  closed: 2,
};

export function sortTuitionsForGuardian<
  T extends {
    id: string;
    tuitionCode?: string;
    status: 'open' | 'matched' | 'closed';
    createdAtMs?: number;
  }
>(tuitions: T[]): T[] {
  return [...tuitions].sort((a, b) => {
    const rankDiff =
      (GUARDIAN_TUITION_STATUS_RANK[a.status] ?? 9) -
      (GUARDIAN_TUITION_STATUS_RANK[b.status] ?? 9);
    if (rankDiff !== 0) return rankDiff;
    const timeDiff = (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0);
    if (timeDiff !== 0) return timeDiff;
    return getTuitionCode(a).localeCompare(getTuitionCode(b));
  });
}

const GUARDIAN_APP_STATUS_RANK: Record<ApplicationStatus, number> = {
  pending: 0,
  accepted: 1,
  declined: 2,
};

export function sortApplicationsForGuardian<
  T extends { id: string; status: ApplicationStatus; createdAtMs?: number }
>(applications: T[]): T[] {
  return [...applications].sort((a, b) => {
    const rankDiff =
      (GUARDIAN_APP_STATUS_RANK[a.status] ?? 9) -
      (GUARDIAN_APP_STATUS_RANK[b.status] ?? 9);
    if (rankDiff !== 0) return rankDiff;
    const timeDiff = (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0);
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });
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
  appCode?: string;
  tuitionCode?: string;
  guardianPhoneKey: string;
  tutorName: string;
  tutorYear: string;
}): string {
  const url =
    app.appCode && isValidTuitionCode(app.appCode)
      ? buildShortApplicationShareUrl(app.appCode)
      : buildApplicationShareUrl(app.id, app.guardianPhoneKey);
  const codeTag = app.tuitionCode ? ` ${app.tuitionCode.trim().toUpperCase().replace(/^#/, '')}` : '';
  const yearTag = app.tutorYear?.trim() ? ` (${app.tutorYear.trim()})` : '';
  const name = app.tutorName.trim() || 'A CMC tutor';
  return `CMC Tutors: ${name}${yearTag} applied to your tuition${codeTag}. View & approve: ${url}`;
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

export function buildShortApplicationShareUrl(appCode: string): string {
  return `${PUBLIC_SITE_URL}/?a=${encodeURIComponent(appCode.trim().toUpperCase())}`;
}

export function buildApplicationShareUrl(applicationId: string, guardianPhoneKey: string): string {
  const safeApp = encodeURIComponent(applicationId.trim());
  const safeKey = encodeURIComponent(guardianPhoneKey.trim());
  return `${PUBLIC_SITE_URL}/?app=${safeApp}&g=${safeKey}`;
}

export interface DeepLinkParams {
  tuitionId: string | null;
  tuitionCode: string | null;
  appCode: string | null;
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
  const rawAppCode = params.get('a')?.trim() ?? '';
  const rawApp = params.get('app')?.trim() ?? '';
  const rawG = params.get('g')?.trim() ?? '';

  return {
    tuitionId: idPattern.test(rawTuition) ? rawTuition : null,
    tuitionCode: codePattern.test(rawCode) ? rawCode.toUpperCase() : null,
    appCode: codePattern.test(rawAppCode) ? rawAppCode.toUpperCase() : null,
    applicationId: idPattern.test(rawApp) ? rawApp : null,
    guardianPhoneKey: gKeyPattern.test(rawG) ? rawG : null,
  };
}
