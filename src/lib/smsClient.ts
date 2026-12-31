import { auth } from './firebase';

export interface SmsApiResult {
  ok: boolean;
  configured?: boolean;
  error?: string;
  challengeToken?: string;
  verificationToken?: string;
  cooldownSec?: number;
  retryAfterSec?: number;
  expiresInSec?: number;
}

async function postJson<T extends SmsApiResult>(
  url: string,
  payload: Record<string, unknown>,
  headers?: Record<string, string>
): Promise<T> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(headers ?? {}),
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as T;
    if (!res.ok) {
      return {
        ...data,
        ok: false,
        error: data.error || `Request failed (${res.status}).`,
      };
    }
    return data;
  } catch {
    return {
      ok: false,
      error: 'Could not reach server. Please check your connection.',
    } as T;
  }
}

export async function fetchSmsStatus(): Promise<{ configured: boolean }> {
  try {
    const res = await fetch('/api/sms/status', { method: 'GET' });
    if (!res.ok) return { configured: false };
    const data = (await res.json()) as { configured?: boolean };
    return { configured: Boolean(data.configured) };
  } catch {
    return { configured: false };
  }
}

export async function sendRegistrationOtp(phone: string): Promise<SmsApiResult> {
  return postJson<SmsApiResult>('/api/sms/send-otp', { phone });
}

export async function verifyRegistrationOtp(
  phone: string,
  otp: string,
  challengeToken?: string
): Promise<SmsApiResult> {
  return postJson<SmsApiResult>('/api/sms/verify-otp', {
    phone,
    otp,
    ...(challengeToken ? { challengeToken } : {}),
  });
}

export async function notifyGuardianNewApplication(params: {
  guardianPhone: string;
  applicationId: string;
  appCode?: string;
  guardianPhoneKey: string;
  tuitionCode: string;
  tutorName: string;
  tutorYear: string;
}): Promise<SmsApiResult> {
  return postJson<SmsApiResult>('/api/sms/notify-application', params);
}

export async function notifyTutorAccepted(params: {
  tutorPhone: string;
  guardianPhone: string;
  guardianName?: string;
  tuitionCode: string;
  applicationId: string;
}): Promise<SmsApiResult> {
  return postJson<SmsApiResult>('/api/sms/notify-accepted', params);
}

export async function adminSendSms(phone: string, message: string): Promise<SmsApiResult> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return { ok: false, error: 'Admin sign-in required.' };
  }
  return postJson<SmsApiResult>(
    '/api/sms/admin-send',
    { phone, message },
    { Authorization: `Bearer ${token}` }
  );
}
