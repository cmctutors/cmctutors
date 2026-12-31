import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COOLDOWN_MS,
  MAX_APPLICATIONS_PER_TUITION,
  buildApplicationForwardText,
  buildApplicationShareUrl,
  buildAutoTuitionTitle,
  buildShortApplicationShareUrl,
  buildTuitionForwardText,
  buildTuitionShareUrl,
  computeAutoVerificationState,
  computeCooldownState,
  detectMultiClick,
  detectTripleClick,
  formatRemainingTime,
  generateTuitionCode,
  getApprovalRemainingMs,
  getTuitionCode,
  getVisibleTuitionsForTutor,
  hasVerificationDocument,
  isApprovalWindowExpired,
  isAuthorizedAdminEmail,
  isContactWindowExpired,
  isTuitionAvailableForApply,
  isTuitionClosedOnTimeline,
  isTuitionVisibleOnTimeline,
  isValidBdPhone,
  isValidEmail,
  maskEmail,
  maskPhoneUntilAccepted,
  normalizeBdPhone,
  normalizeEmail,
  parseDeepLinkParams,
  toTelHref,
  toWhatsAppHref,
  validateTuitionPostInput,
  validateTutorProfileInput,
} from './rules';
import {
  computePhoneKey,
  constantTimeEqual,
  derivePinHash,
  generateSalt,
  isValidPin,
} from './cryptoAuth';
import { findNearestChattogramArea } from './location';

test('allows tutors to apply to multiple tuitions without 24h cooldown', () => {
  const now = 1_000_000_000;
  const state = computeCooldownState(
    [{ id: 'app-1', status: 'pending', createdAtMs: now - 1_000 }],
    now + COOLDOWN_MS,
    now
  );
  assert.equal(state.locked, false);
  assert.equal(state.remainingMs, 0);
  assert.equal(state.reason, 'ready');
  assert.equal(state.activeApplication, null);
});

test('masks phone number until guardian accepts application', () => {
  assert.equal(maskPhoneUntilAccepted('01712345678', false), '•••••••••••');
  assert.equal(maskPhoneUntilAccepted('01712345678', true), '01712345678');
});

test('formats countdown timer in HH:MM:SS', () => {
  assert.equal(formatRemainingTime(3661_000), '01:01:01');
  assert.equal(formatRemainingTime(0), '00:00:00');
});

test('detects triple click on copyright mark within window', () => {
  const c1 = detectTripleClick([], 1000);
  assert.equal(c1.triggered, false);
  const c2 = detectTripleClick(c1.timestamps, 1250);
  assert.equal(c2.triggered, false);
  const c3 = detectTripleClick(c2.timestamps, 1500);
  assert.equal(c3.triggered, true);
  assert.equal(c3.timestamps.length, 0);

  const slow = detectTripleClick([1000, 1200], 3000);
  assert.equal(slow.triggered, false);
  assert.equal(slow.timestamps.length, 1);
});

test('detects 5 rapid clicks on copyright mark within window', () => {
  let state = detectMultiClick([], 1000);
  assert.equal(state.triggered, false);
  state = detectMultiClick(state.timestamps, 1300);
  assert.equal(state.triggered, false);
  state = detectMultiClick(state.timestamps, 1600);
  assert.equal(state.triggered, false);
  state = detectMultiClick(state.timestamps, 1900);
  assert.equal(state.triggered, false);
  state = detectMultiClick(state.timestamps, 2200);
  assert.equal(state.triggered, true);
  assert.equal(state.timestamps.length, 0);

  const expired = detectMultiClick([1000, 1200, 1400, 1600], 5000);
  assert.equal(expired.triggered, false);
  assert.equal(expired.timestamps.length, 1);
});

test('validates Bangladesh mobile numbers and admin email verification', () => {
  assert.equal(normalizeBdPhone('+880 1712-345678'), '01712345678');
  assert.equal(isValidBdPhone('01812345678'), true);
  assert.equal(isValidBdPhone('01112345678'), false);
  assert.equal(isAuthorizedAdminEmail('fahiim.shahriiar@gmail.com', false), false);
  assert.equal(isAuthorizedAdminEmail('fahiim.shahriiar@gmail.com', true), true);
  assert.equal(isAuthorizedAdminEmail('dontofahim@gmail.com', true), false);
  assert.equal(isAuthorizedAdminEmail('other@gmail.com', true), false);
});

test('validates 4-digit tutor PIN and PBKDF2 hashing', async () => {
  assert.equal(isValidPin('123'), false);
  assert.equal(isValidPin('1234'), true);
  assert.equal(isValidPin('12345'), false);
  assert.equal(isValidPin('123456'), false);
  assert.equal(isValidPin('12ab'), false);

  const tKey = await computePhoneKey('01712345678', 't');
  const gKey = await computePhoneKey('01712345678', 'g');
  assert.match(tKey, /^t_[a-f0-9]{32}$/);
  assert.match(gKey, /^g_[a-f0-9]{32}$/);
  assert.notEqual(tKey, gKey);

  const salt = generateSalt();
  const h1 = await derivePinHash('01712345678', '4567', salt);
  const h2 = await derivePinHash('+880 1712-345678', '4567', salt);
  const h3 = await derivePinHash('01712345678', '9999', salt);
  assert.equal(constantTimeEqual(h1, h2), true);
  assert.equal(constantTimeEqual(h1, h3), false);
});

test('allows saving tutor profile without ID verification docs, experience, or subjects', () => {
  const minimal = {
    name: 'Mahmud Hasan',
    phone: '01712345678',
    year: '3rd Year',
    batch: '2022-23',
    course: 'MBBS',
    subjects: [],
    experience: '',
    birthYear: 2002,
    studentIdImage: '',
    nidImage: '',
  };

  const validMinimal = validateTutorProfileInput(minimal, 'en');
  assert.equal(validMinimal.valid, true);

  const invalidPhoneAndName = validateTutorProfileInput(
    { ...minimal, name: 'A', phone: '12345', birthYear: 2020 },
    'en'
  );
  assert.equal(invalidPhoneAndName.valid, false);
  assert.ok(invalidPhoneAndName.errors.name);
  assert.ok(invalidPhoneAndName.errors.phone);
  assert.ok(invalidPhoneAndName.errors.birthYear);
});

test('auto-verifies tutor immediately when Student ID or NID is uploaded', () => {
  const sampleImg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD';
  assert.equal(hasVerificationDocument('', ''), false);
  assert.equal(hasVerificationDocument(sampleImg, ''), true);
  assert.equal(hasVerificationDocument('', sampleImg), true);

  assert.deepEqual(computeAutoVerificationState(false, 'pending'), {
    verified: false,
    verificationStatus: 'pending',
    autoVerified: false,
  });
  assert.deepEqual(computeAutoVerificationState(true, 'pending'), {
    verified: true,
    verificationStatus: 'approved',
    autoVerified: true,
  });
  assert.deepEqual(computeAutoVerificationState(true, 'approved'), {
    verified: true,
    verificationStatus: 'approved',
    autoVerified: false,
  });
  // Respects explicit admin rejection
  assert.deepEqual(computeAutoVerificationState(true, 'rejected'), {
    verified: false,
    verificationStatus: 'rejected',
    autoVerified: false,
  });
});

test('validates tuition post input boundaries without manual title', () => {
  const invalid = validateTuitionPostInput(
    {
      studentClass: '',
      curriculum: 'Bangla Version',
      subjects: [],
      area: 'Panchlaish',
      daysPerWeek: 9,
      salary: 100,
      guardianPhone: '12345',
    },
    'en'
  );
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.studentClass);
  assert.ok(invalid.errors.subjects);
  assert.ok(invalid.errors.daysPerWeek);
  assert.ok(invalid.errors.salary);
  assert.ok(invalid.errors.guardianPhone);
  assert.equal(
    buildAutoTuitionTitle('HSC 1st Year', ['Biology', 'Chemistry'], 'Panchlaish'),
    'HSC 1st Year — Biology, Chemistry (Panchlaish)'
  );
});

test('hides tuition after 3 applicants and shows it again as closed once accepted', () => {
  const now = 5_000_000_000;
  assert.equal(MAX_APPLICATIONS_PER_TUITION, 3);
  // Open with 0, 1, 2 applicants -> visible and applyable
  assert.equal(isTuitionAvailableForApply({ id: 't1', status: 'open', applicationCount: 0 }, now), true);
  assert.equal(isTuitionAvailableForApply({ id: 't1', status: 'open', applicationCount: 2 }, now), true);
  assert.equal(isTuitionVisibleOnTimeline({ id: 't1', status: 'open', applicationCount: 2 }), true);

  // Open with 3 applicants -> hidden from timeline and NOT applyable
  assert.equal(isTuitionAvailableForApply({ id: 't2', status: 'open', applicationCount: 3 }, now), false);
  assert.equal(isTuitionVisibleOnTimeline({ id: 't2', status: 'open', applicationCount: 3 }), false);

  // Accepted/closed post (even after 3 applicants) -> visible on timeline as Closed, NOT applyable
  const acceptedClosed = { id: 't3', status: 'closed' as const, acceptedTutorId: 'tutor_1', applicationCount: 3 };
  assert.equal(isTuitionClosedOnTimeline(acceptedClosed), true);
  assert.equal(isTuitionVisibleOnTimeline(acceptedClosed), true);
  assert.equal(isTuitionAvailableForApply(acceptedClosed, now), false);

  // Legacy matched post with acceptedTutorId -> also treated as Closed on timeline
  const legacyMatched = { id: 't4', status: 'matched' as const, acceptedTutorId: 'tutor_2' };
  assert.equal(isTuitionClosedOnTimeline(legacyMatched), true);
  assert.equal(isTuitionVisibleOnTimeline(legacyMatched), true);
  assert.equal(isTuitionAvailableForApply(legacyMatched, now), false);

  // Manually closed without accepting a tutor -> hidden from timeline
  assert.equal(isTuitionVisibleOnTimeline({ id: 't5', status: 'closed', acceptedTutorId: '' }), false);

  assert.equal(
    isContactWindowExpired(
      { status: 'accepted', contactConfirmed: false, contactWindowUntilMs: now - 500 },
      now
    ),
    true
  );
  assert.equal(
    isContactWindowExpired(
      { status: 'accepted', contactConfirmed: true, contactWindowUntilMs: now - 500 },
      now
    ),
    false
  );
});

test('hides declined open tuitions and 3-applicant tuitions while keeping closed accepted posts visible', () => {
  const now = 6_000_000_000;
  const tuitions = [
    { id: 'job-1', status: 'open' as const, applicationCount: 1 },
    { id: 'job-2', status: 'open' as const, applicationCount: 2 },
    { id: 'job-3', status: 'open' as const, applicationCount: 3 },
    { id: 'job-4', status: 'closed' as const, acceptedTutorId: 'tutor_9', applicationCount: 3 },
    { id: 'job-5', status: 'closed' as const, acceptedTutorId: '' },
  ];
  const visible = getVisibleTuitionsForTutor(
    tuitions,
    [{ tuitionId: 'job-1', status: 'declined' }],
    now
  );
  assert.deepEqual(
    visible.map((j) => j.id),
    ['job-2', 'job-4']
  );
});

test('builds safe tel: href links from BD phone numbers', () => {
  assert.equal(toTelHref('01712345678'), 'tel:+8801712345678');
  assert.equal(toTelHref('+880 1812-345678'), 'tel:+8801812345678');
  assert.equal(toTelHref('invalid'), '');
});

test('builds safe WhatsApp links and forward message texts', () => {
  assert.equal(toWhatsAppHref('01712345678'), 'https://wa.me/8801712345678');
  assert.equal(
    toWhatsAppHref('+880 1812-345678', 'Hello CMC'),
    'https://wa.me/8801812345678?text=Hello%20CMC'
  );
  assert.equal(toWhatsAppHref('1234'), '');

  const tuitionText = buildTuitionForwardText({
    id: 'tuition_123',
    tuitionCode: 'k4m9p',
    studentClass: 'HSC 1st Year',
    area: 'Panchlaish',
    subjects: ['Biology', 'Chemistry'],
    salary: 8000,
    daysPerWeek: 3,
  });
  assert.match(tuitionText, /#K4M9P/);
  assert.match(tuitionText, /https:\/\/cmctutors\.vercel\.app\/\?c=K4M9P/);

  const gKey = 'g_0123456789abcdef0123456789abcdef';
  const shortAppText = buildApplicationForwardText({
    id: 'app_42',
    appCode: '8k2np',
    tuitionCode: '82nzy',
    guardianPhoneKey: gKey,
    tutorName: 'Fahim Shahriar',
    tutorYear: '3rd Year',
  });
  assert.equal(
    shortAppText,
    'CMC Tutors: Fahim Shahriar (3rd Year) applied to your tuition 82NZY. View & approve: https://cmctutors.vercel.app/?a=8K2NP'
  );
  assert.ok(shortAppText.length <= 160, `Expected single SMS <=160 chars, got ${shortAppText.length}`);

  const legacyAppText = buildApplicationForwardText({
    id: 'app_42',
    tuitionCode: 'k4m9p',
    guardianPhoneKey: gKey,
    tutorName: 'Mahmud Hasan',
    tutorYear: '3rd Year',
  });
  assert.match(legacyAppText, /Mahmud Hasan/);
  assert.match(legacyAppText, /https:\/\/cmctutors\.vercel\.app\/\?app=app_42&g=/);
});

test('builds and sanitizes shareable tuition and application deep links', () => {
  const code = generateTuitionCode(5);
  assert.match(code, /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}$/);
  assert.equal(
    buildTuitionShareUrl('tuition_123_abc', 'k4m9p'),
    'https://cmctutors.vercel.app/?c=K4M9P'
  );
  assert.equal(
    buildTuitionShareUrl('tuition_123_abc'),
    'https://cmctutors.vercel.app/?tuition=tuition_123_abc'
  );
  assert.equal(getTuitionCode({ id: 'tuition_123_abc', tuitionCode: 'k4m9p' }), 'K4M9P');
  const fallbackA = getTuitionCode({ id: 'tuition_legacy_1' });
  const fallbackB = getTuitionCode({ id: 'tuition_legacy_1' });
  assert.equal(fallbackA, fallbackB);
  assert.equal(fallbackA.length, 5);

  const gKey = 'g_0123456789abcdef0123456789abcdef';
  assert.equal(
    buildShortApplicationShareUrl('8k2np'),
    'https://cmctutors.vercel.app/?a=8K2NP'
  );
  assert.equal(
    buildApplicationShareUrl('app_99_xyz', gKey),
    `https://cmctutors.vercel.app/?app=app_99_xyz&g=${gKey}`
  );
  assert.deepEqual(
    parseDeepLinkParams(`?c=k4m9p&tuition=tuition_123_abc&a=8k2np&app=app_99_xyz&g=${gKey}`),
    {
      tuitionId: 'tuition_123_abc',
      tuitionCode: 'K4M9P',
      appCode: '8K2NP',
      applicationId: 'app_99_xyz',
      guardianPhoneKey: gKey,
    }
  );
  // Reject malformed / injection attempts
  assert.deepEqual(
    parseDeepLinkParams('?c=<x>&tuition=<script>&a=!!&app=a/b&g=badkey'),
    {
      tuitionId: null,
      tuitionCode: null,
      appCode: null,
      applicationId: null,
      guardianPhoneKey: null,
    }
  );
});

test('expires pending application approval after 24 hours', () => {
  const createdAt = 10_000_000;
  assert.equal(
    isApprovalWindowExpired({ status: 'pending', createdAtMs: createdAt }, createdAt + 1_000),
    false
  );
  assert.equal(
    getApprovalRemainingMs({ status: 'pending', createdAtMs: createdAt }, createdAt + 1_000),
    COOLDOWN_MS - 1_000
  );
  assert.equal(
    isApprovalWindowExpired({ status: 'pending', createdAtMs: createdAt }, createdAt + COOLDOWN_MS),
    true
  );
  assert.equal(
    getApprovalRemainingMs({ status: 'pending', createdAtMs: createdAt }, createdAt + COOLDOWN_MS + 5_000),
    0
  );
  // Non-pending apps are never marked approval-expired
  assert.equal(
    isApprovalWindowExpired({ status: 'accepted', createdAtMs: createdAt }, createdAt + COOLDOWN_MS * 2),
    false
  );
  assert.equal(
    isApprovalWindowExpired({ status: 'declined', createdAtMs: createdAt }, createdAt + COOLDOWN_MS * 2),
    false
  );
});

test('matches GPS coordinates to nearest Chattogram area within radius', () => {
  assert.equal(findNearestChattogramArea(22.3575, 91.8384), 'Chawkbazar');
  assert.equal(findNearestChattogramArea(22.3591, 91.8214), 'GEC Circle');
  assert.equal(findNearestChattogramArea(23.8103, 90.4125), null); // Dhaka far outside 20km
});

test('validates, normalizes, and masks recovery email addresses', () => {
  assert.equal(normalizeEmail('  User.Name@Gmail.COM  '), 'user.name@gmail.com');
  assert.equal(isValidEmail('student@cmc.edu.bd'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidEmail('a@b'), false);
  assert.equal(maskEmail('fahiim.shahriiar@gmail.com'), 'fa***r@gmail.com');
  assert.equal(maskEmail('ab@gmail.com'), 'a***@gmail.com');
});
