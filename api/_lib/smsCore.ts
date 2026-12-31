import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ApiRequest {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (payload: Record<string, unknown>) => unknown;
}

const PUBLIC_SITE_URL = (process.env.PUBLIC_SITE_URL || 'https://cmctutors.vercel.app').replace(/\/+$/, '');
const AUTHORIZED_ADMIN_EMAIL = 'fahiim.shahriiar@gmail.com';
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 45 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const VERIFICATION_TOKEN_TTL_MS = 15 * 60 * 1000;

interface OtpRecord {
  hashHex: string;
  expiresAtMs: number;
  lastSentAtMs: number;
  attempts: number;
}

interface RateBucket {
  timestamps: number[];
}

const otpStore = new Map<string, OtpRecord>();
const rateBuckets = new Map<string, RateBucket>();

// Ephemeral fallback keeps HMAC unpredictable per cold boot if OTP_SECRET is unset
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getOtpSecret(): string {
  return (process.env.OTP_SECRET || '').trim() || EPHEMERAL_SECRET;
}

function getBulkSmsConfig(): { apiKey: string; senderId: string } {
  return {
    apiKey: (process.env.BULKSMSBD_API_KEY || '').trim(),
    senderId: (process.env.BULKSMSBD_SENDER_ID || '').trim(),
  };
}

export function isSmsConfigured(): boolean {
  const { apiKey, senderId } = getBulkSmsConfig();
  return Boolean(apiKey && senderId);
}

interface FirebaseAppletConfig {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
    }
  } catch {
    // Ignore config read errors
  }
  return {};
}

function loadFirebaseWebApiKey(): string {
  const fromEnv =
    (process.env.FIREBASE_WEB_API_KEY || '').trim() ||
    (process.env.VITE_FIREBASE_API_KEY || '').trim();
  if (fromEnv) return fromEnv;
  const parsed = loadFirebaseAppletConfig();
  return typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
}

const SMS_FLAG_CACHE_TTL_MS = 5_000;
let smsFlagCache: { enabled: boolean; fetchedAtMs: number } | null = null;

export async function isSmsEnabledInFirestore(bypassCache = false): Promise<boolean> {
  const now = Date.now();
  if (!bypassCache && smsFlagCache && now - smsFlagCache.fetchedAtMs < SMS_FLAG_CACHE_TTL_MS) {
    return smsFlagCache.enabled;
  }
  const cfg = loadFirebaseAppletConfig();
  const projectId = (process.env.FIREBASE_PROJECT_ID || cfg.projectId || '').trim();
  const databaseId = (process.env.FIRESTORE_DATABASE_ID || cfg.firestoreDatabaseId || '(default)').trim();
  if (!projectId) return true;

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/site_config/sms`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4_000);
  try {
    const res = await fetch(url, { method: 'GET', signal: controller.signal });
    if (res.status === 404) {
      smsFlagCache = { enabled: true, fetchedAtMs: now };
      return true;
    }
    if (!res.ok) {
      return smsFlagCache ? smsFlagCache.enabled : true;
    }
    const json = (await res.json()) as {
      fields?: { enabled?: { booleanValue?: boolean } };
    };
    const enabled =
      typeof json.fields?.enabled?.booleanValue === 'boolean'
        ? json.fields.enabled.booleanValue
        : true;
    smsFlagCache = { enabled, fetchedAtMs: now };
    return enabled;
  } catch {
    return smsFlagCache ? smsFlagCache.enabled : true;
  } finally {
    clearTimeout(timeout);
  }
}

function parseBody(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function getHeader(req: ApiRequest, name: string): string {
  const direct = req.headers[name.toLowerCase()];
  if (typeof direct === 'string') return direct;
  if (Array.isArray(direct) && typeof direct[0] === 'string') return direct[0];
  return '';
}

function getClientIp(req: ApiRequest): string {
  const fwd = getHeader(req, 'x-forwarded-for');
  if (fwd.trim()) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function normalizeBdPhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    return '0' + digits.slice(3);
  }
  return digits;
}

function isValidBdPhone(phone: string): boolean {
  return /^01[3-9]\d{8}$/.test(phone);
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeCustomMessage(raw: unknown, maxLen = 450): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function checkRateLimit(key: string, maxCount: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
  if (bucket.timestamps.length >= maxCount) {
    rateBuckets.set(key, bucket);
    return false;
  }
  bucket.timestamps.push(now);
  rateBuckets.set(key, bucket);
  return true;
}

function hmacHex(value: string): string {
  return crypto.createHmac('sha256', getOtpSecret()).update(value).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function issueChallengeToken(phone: string, otpHashHex: string, expiresAtMs: number): string {
  const payload = `${phone}.${otpHashHex}.${expiresAtMs}`;
  const sig = hmacHex(`challenge:${payload}`);
  return `${Buffer.from(payload, 'utf8').toString('base64url')}.${sig}`;
}

function verifyChallengeToken(
  token: string,
  expectedPhone: string
): { valid: boolean; expired?: boolean; otpHashHex?: string } {
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return { valid: false };
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  let payload = '';
  try {
    payload = Buffer.from(encoded, 'base64url').toString('utf8');
  } catch {
    return { valid: false };
  }
  const expectedSig = hmacHex(`challenge:${payload}`);
  if (!safeEqualHex(sig, expectedSig)) return { valid: false };

  const parts = payload.split('.');
  if (parts.length !== 3) return { valid: false };
  const [phone, otpHashHex, expRaw] = parts;
  const expiresAtMs = Number(expRaw);
  if (phone !== expectedPhone || !/^[a-f0-9]{64}$/.test(otpHashHex) || !Number.isFinite(expiresAtMs)) {
    return { valid: false };
  }
  if (Date.now() > expiresAtMs) {
    return { valid: false, expired: true };
  }
  return { valid: true, otpHashHex };
}

function issueVerificationToken(phone: string): string {
  const exp = Date.now() + VERIFICATION_TOKEN_TTL_MS;
  const payload = `${phone}.${exp}`;
  const sig = hmacHex(`verify:${payload}`);
  return `${Buffer.from(payload, 'utf8').toString('base64url')}.${sig}`;
}

async function sendBulkSms(
  bdPhone: string,
  message: string
): Promise<{ ok: boolean; error?: string; code?: number }> {
  const { apiKey, senderId } = getBulkSmsConfig();
  if (!apiKey || !senderId) {
    return { ok: false, error: 'SMS gateway is not configured on the server yet.' };
  }

  const params = new URLSearchParams({
    api_key: apiKey,
    type: 'text',
    number: `88${bdPhone}`,
    senderid: senderId,
    message,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(`https://bulksmsbd.net/api/smsapi?${params.toString()}`, {
      method: 'GET',
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: { response_code?: number; error_message?: string } = {};
    try {
      parsed = JSON.parse(text) as { response_code?: number; error_message?: string };
    } catch {
      const numeric = Number(text.trim());
      if (Number.isFinite(numeric)) parsed = { response_code: numeric };
    }
    const code = typeof parsed.response_code === 'number' ? parsed.response_code : undefined;
    if (res.ok && code === 202) {
      return { ok: true, code };
    }
    return {
      ok: false,
      code,
      error: parsed.error_message || 'SMS provider rejected the request.',
    };
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      error: aborted ? 'SMS gateway timed out.' : 'Could not reach SMS gateway.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function verifyAdminBearerToken(req: ApiRequest): Promise<{ ok: boolean; status: number; error?: string }> {
  const authHeader = getHeader(req, 'authorization');
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing admin sign-in token.' };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return { ok: false, status: 401, error: 'Invalid admin sign-in token.' };
  }
  const apiKey = loadFirebaseWebApiKey();
  if (!apiKey) {
    return { ok: false, status: 500, error: 'Firebase API key is unavailable on server.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      return { ok: false, status: 401, error: 'Admin sign-in expired. Please sign in again.' };
    }
    const data = (await res.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user || !user.emailVerified || user.email?.trim().toLowerCase() !== AUTHORIZED_ADMIN_EMAIL) {
      return { ok: false, status: 403, error: 'Only the authorized admin can send custom SMS.' };
    }
    return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 502, error: 'Could not verify admin session.' };
  } finally {
    clearTimeout(timeout);
  }
}

export async function handleSmsStatus(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }
  const envConfigured = isSmsConfigured();
  const enabled = await isSmsEnabledInFirestore(true);
  res.status(200).json({
    configured: envConfigured && enabled,
    envConfigured,
    enabled,
  });
}

export async function handleSendOtp(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }
  const body = parseBody(req.body);
  const phone = normalizeBdPhone(body.phone);
  if (!isValidBdPhone(phone)) {
    res.status(400).json({ ok: false, error: 'Enter a valid BD mobile number (01XXXXXXXXX).' });
    return;
  }
  if (!isSmsConfigured()) {
    res.status(503).json({
      ok: false,
      configured: false,
      error: 'SMS gateway is not configured yet. Add BULKSMSBD_API_KEY and BULKSMSBD_SENDER_ID in server secrets.',
    });
    return;
  }
  if (!(await isSmsEnabledInFirestore())) {
    res.status(503).json({
      ok: false,
      configured: false,
      enabled: false,
      error: 'SMS gateway is currently turned off by admin.',
    });
    return;
  }

  const ip = getClientIp(req);
  if (!checkRateLimit(`otp_ip:${ip}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ ok: false, error: 'Too many OTP requests. Please wait a few minutes.' });
    return;
  }
  if (!checkRateLimit(`otp_phone:${phone}`, 5, 30 * 60 * 1000)) {
    res.status(429).json({ ok: false, error: 'Too many OTPs sent to this number. Try again later.' });
    return;
  }

  const now = Date.now();
  const existing = otpStore.get(phone);
  if (existing && now - existing.lastSentAtMs < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.lastSentAtMs)) / 1000);
    res.status(429).json({
      ok: false,
      retryAfterSec: waitSec,
      error: `Please wait ${waitSec}s before requesting another OTP.`,
    });
    return;
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const msg = `CMC Tutors verification code: ${code}. Valid for 5 minutes. Do not share.`;
  const sent = await sendBulkSms(phone, msg);
  if (!sent.ok) {
    res.status(502).json({ ok: false, configured: true, error: sent.error || 'Failed to send OTP SMS.' });
    return;
  }

  const hashHex = hmacHex(`${phone}:${code}`);
  const expiresAtMs = now + OTP_TTL_MS;
  otpStore.set(phone, { hashHex, expiresAtMs, lastSentAtMs: now, attempts: 0 });

  res.status(200).json({
    ok: true,
    configured: true,
    challengeToken: issueChallengeToken(phone, hashHex, expiresAtMs),
    cooldownSec: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
    expiresInSec: Math.round(OTP_TTL_MS / 1000),
  });
}

export function handleVerifyOtp(req: ApiRequest, res: ApiResponse): void {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }
  const body = parseBody(req.body);
  const phone = normalizeBdPhone(body.phone);
  const otp = typeof body.otp === 'string' ? body.otp.replace(/\D/g, '') : '';
  const challengeToken = typeof body.challengeToken === 'string' ? body.challengeToken.trim() : '';

  if (!isValidBdPhone(phone) || otp.length !== 6) {
    res.status(400).json({ ok: false, error: 'Enter a valid mobile number and 6-digit OTP.' });
    return;
  }

  const candidateHex = hmacHex(`${phone}:${otp}`);
  const rec = otpStore.get(phone);
  if (rec) {
    if (Date.now() > rec.expiresAtMs) {
      otpStore.delete(phone);
      res.status(400).json({ ok: false, error: 'OTP expired. Please request a new code.' });
      return;
    }
    if (rec.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(phone);
      res.status(429).json({ ok: false, error: 'Too many wrong attempts. Request a new OTP.' });
      return;
    }
    if (!safeEqualHex(candidateHex, rec.hashHex)) {
      rec.attempts += 1;
      otpStore.set(phone, rec);
      const left = Math.max(0, OTP_MAX_ATTEMPTS - rec.attempts);
      res.status(400).json({
        ok: false,
        error: left > 0 ? `Incorrect OTP. ${left} attempt(s) left.` : 'Incorrect OTP. Request a new code.',
      });
      return;
    }
    otpStore.delete(phone);
    res.status(200).json({ ok: true, verificationToken: issueVerificationToken(phone) });
    return;
  }

  // Stateless HMAC challenge fallback for serverless cold starts (e.g. Vercel)
  if (challengeToken) {
    const check = verifyChallengeToken(challengeToken, phone);
    if (check.expired) {
      res.status(400).json({ ok: false, error: 'OTP expired. Please request a new code.' });
      return;
    }
    if (!check.valid || !check.otpHashHex || !safeEqualHex(candidateHex, check.otpHashHex)) {
      res.status(400).json({ ok: false, error: 'Incorrect OTP code. Please try again.' });
      return;
    }
    res.status(200).json({ ok: true, verificationToken: issueVerificationToken(phone) });
    return;
  }

  res.status(400).json({ ok: false, error: 'No active OTP found. Please request a new code.' });
}

export async function handleNotifyApplication(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }
  if (!isSmsConfigured()) {
    res.status(503).json({ ok: false, configured: false, error: 'SMS gateway is not configured.' });
    return;
  }
  if (!(await isSmsEnabledInFirestore())) {
    res.status(503).json({ ok: false, configured: false, enabled: false, error: 'SMS gateway is currently turned off by admin.' });
    return;
  }
  const body = parseBody(req.body);
  const guardianPhone = normalizeBdPhone(body.guardianPhone);
  const applicationId = typeof body.applicationId === 'string' ? body.applicationId.trim() : '';
  const appCode = typeof body.appCode === 'string' ? body.appCode.trim().toUpperCase() : '';
  const guardianPhoneKey = typeof body.guardianPhoneKey === 'string' ? body.guardianPhoneKey.trim() : '';
  const tuitionCode = typeof body.tuitionCode === 'string' ? body.tuitionCode.trim().toUpperCase().replace(/^#/, '') : '';
  const tutorName = sanitizeText(body.tutorName, 35) || 'A CMC tutor';
  const tutorYear = sanitizeText(body.tutorYear, 15);

  if (
    !isValidBdPhone(guardianPhone) ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(applicationId) ||
    !/^g_[a-f0-9]{32}$/.test(guardianPhoneKey) ||
    (appCode && !/^[A-Z0-9]{4,10}$/.test(appCode)) ||
    (tuitionCode && !/^[A-Z0-9]{4,10}$/.test(tuitionCode))
  ) {
    res.status(400).json({ ok: false, error: 'Invalid application notification payload.' });
    return;
  }

  const ip = getClientIp(req);
  if (
    !checkRateLimit(`notify_app_ip:${ip}`, 20, 15 * 60 * 1000) ||
    !checkRateLimit(`notify_app_id:${applicationId}`, 2, 60 * 60 * 1000) ||
    !checkRateLimit(`notify_app_phone:${guardianPhone}`, 10, 60 * 60 * 1000)
  ) {
    res.status(429).json({ ok: false, error: 'Rate limit exceeded for SMS notification.' });
    return;
  }

  const approvalLink = appCode
    ? `${PUBLIC_SITE_URL}/?a=${encodeURIComponent(appCode)}`
    : `${PUBLIC_SITE_URL}/?app=${encodeURIComponent(applicationId)}&g=${encodeURIComponent(guardianPhoneKey)}`;
  const codeTag = tuitionCode ? ` ${tuitionCode}` : '';
  const yearTag = tutorYear ? ` (${tutorYear})` : '';
  const smsText = `CMC Tutors: ${tutorName}${yearTag} applied to your tuition${codeTag}. View & approve: ${approvalLink}`;

  const sent = await sendBulkSms(guardianPhone, smsText);
  if (!sent.ok) {
    res.status(502).json({ ok: false, configured: true, error: sent.error || 'SMS send failed.' });
    return;
  }
  res.status(200).json({ ok: true, configured: true });
}

export async function handleNotifyAccepted(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }
  if (!isSmsConfigured()) {
    res.status(503).json({ ok: false, configured: false, error: 'SMS gateway is not configured.' });
    return;
  }
  if (!(await isSmsEnabledInFirestore())) {
    res.status(503).json({ ok: false, configured: false, enabled: false, error: 'SMS gateway is currently turned off by admin.' });
    return;
  }
  const body = parseBody(req.body);
  const tutorPhone = normalizeBdPhone(body.tutorPhone);
  const guardianPhone = normalizeBdPhone(body.guardianPhone);
  const guardianName = sanitizeText(body.guardianName, 40) || 'Guardian';
  const tuitionCode = typeof body.tuitionCode === 'string' ? body.tuitionCode.trim().toUpperCase() : '';
  const applicationId = typeof body.applicationId === 'string' ? body.applicationId.trim() : '';

  if (
    !isValidBdPhone(tutorPhone) ||
    !isValidBdPhone(guardianPhone) ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(applicationId) ||
    (tuitionCode && !/^[A-Z0-9]{4,10}$/.test(tuitionCode))
  ) {
    res.status(400).json({ ok: false, error: 'Invalid accept notification payload.' });
    return;
  }

  const ip = getClientIp(req);
  if (
    !checkRateLimit(`notify_acc_ip:${ip}`, 20, 15 * 60 * 1000) ||
    !checkRateLimit(`notify_acc_id:${applicationId}`, 2, 60 * 60 * 1000)
  ) {
    res.status(429).json({ ok: false, error: 'Rate limit exceeded for SMS notification.' });
    return;
  }

  const codeTag = tuitionCode ? ` #${tuitionCode}` : '';
  const smsText = `CMC Tutors: Your application${codeTag} was approved! ${guardianName}: ${guardianPhone}. Please call within 24h.`;

  const sent = await sendBulkSms(tutorPhone, smsText);
  if (!sent.ok) {
    res.status(502).json({ ok: false, configured: true, error: sent.error || 'SMS send failed.' });
    return;
  }
  res.status(200).json({ ok: true, configured: true });
}

export async function handleAdminSend(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }
  const authCheck = await verifyAdminBearerToken(req);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ ok: false, error: authCheck.error });
    return;
  }
  if (!isSmsConfigured()) {
    res.status(503).json({
      ok: false,
      configured: false,
      error: 'SMS gateway is not configured on the server yet.',
    });
    return;
  }
  if (!(await isSmsEnabledInFirestore(true))) {
    res.status(503).json({
      ok: false,
      configured: false,
      enabled: false,
      error: 'SMS gateway is currently turned off in Settings.',
    });
    return;
  }

  const body = parseBody(req.body);
  const phone = normalizeBdPhone(body.phone);
  const message = sanitizeCustomMessage(body.message, 450);

  if (!isValidBdPhone(phone)) {
    res.status(400).json({ ok: false, error: 'Enter a valid BD mobile number (01XXXXXXXXX).' });
    return;
  }
  if (message.length < 3) {
    res.status(400).json({ ok: false, error: 'Message is too short.' });
    return;
  }
  if (!checkRateLimit(`admin_sms:${phone}`, 8, 60 * 60 * 1000)) {
    res.status(429).json({ ok: false, error: 'Rate limit reached for this recipient.' });
    return;
  }

  const sent = await sendBulkSms(phone, message);
  if (!sent.ok) {
    res.status(502).json({ ok: false, configured: true, error: sent.error || 'SMS send failed.' });
    return;
  }
  res.status(200).json({ ok: true, configured: true });
}
