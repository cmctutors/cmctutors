import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  Lock,
  Phone,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ConfirmationResult,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
} from 'firebase/auth';
import { Gender, Language, UserRole } from '../types';
import { CMC_COURSES, CMC_SESSIONS, CMC_YEARS, GENERATED_AVATARS } from '../data/seed';
import { isValidBdPhone, normalizeBdPhone } from '../utils/rules';
import { isValidPin } from '../utils/cryptoAuth';
import { auth } from '../lib/firebase';
import { checkAccountExistsByPhone } from '../lib/firestoreService';

type AuthMode = 'login' | 'register' | 'forgot';
type ForgotStep = 'phone' | 'otp' | 'new_pin';

interface AuthModalProps {
  open: boolean;
  defaultRole: UserRole;
  lang: Language;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onTutorLogin: (phone: string, pin: string) => Promise<void>;
  onTutorRegister: (params: {
    phone: string;
    pin: string;
    name: string;
    year: string;
    batch: string;
    course: string;
    gender: Gender;
    photoUrl: string;
  }) => Promise<void>;
  onGuardianLogin: (phone: string, pin: string) => Promise<void>;
  onGuardianRegister: (params: {
    phone: string;
    pin: string;
    name: string;
  }) => Promise<void>;
  onResetPin: (role: UserRole, phone: string, newPin: string) => Promise<void>;
  sessions?: string[];
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  defaultRole,
  lang,
  loading,
  error,
  onClose,
  onTutorLogin,
  onTutorRegister,
  onGuardianLogin,
  onGuardianRegister,
  onResetPin,
  sessions,
}) => {
  const bn = lang === 'bn';
  const [role, setRole] = useState<UserRole>(defaultRole);
  const [mode, setMode] = useState<AuthMode>('login');
  const [forgotStep, setForgotStep] = useState<ForgotStep>('phone');

  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [otp, setOtp] = useState('');
  const [name, setName] = useState('');
  const [year, setYear] = useState(CMC_YEARS[2].value);
  const sessionOptions = sessions && sessions.length > 0 ? sessions : [...CMC_SESSIONS];
  const [batch, setBatch] = useState<string>(sessionOptions[2] ?? sessionOptions[0] ?? '2023-24');
  const [course, setCourse] = useState(CMC_COURSES[0].value);
  const [gender, setGender] = useState<Gender>('male');
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const confirmationRef = useRef<ConfirmationResult | null>(null);

  const clearRecaptcha = () => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // Ignore teardown issues
      }
      recaptchaRef.current = null;
    }
    confirmationRef.current = null;
  };

  useEffect(() => {
    if (open) {
      setRole(defaultRole);
      setLocalError(null);
    } else {
      setPin('');
      setConfirmPin('');
      setOtp('');
      setMode('login');
      setForgotStep('phone');
      setLocalError(null);
      clearRecaptcha();
    }
  }, [open, defaultRole]);

  useEffect(() => {
    return () => clearRecaptcha();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPin('');
        setConfirmPin('');
        setOtp('');
        setMode('login');
        setForgotStep('phone');
        setLocalError(null);
        clearRecaptcha();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleClose = () => {
    setPin('');
    setConfirmPin('');
    setOtp('');
    setMode('login');
    setForgotStep('phone');
    setLocalError(null);
    clearRecaptcha();
    onClose();
  };

  const switchToLogin = () => {
    setMode('login');
    setForgotStep('phone');
    setPin('');
    setConfirmPin('');
    setOtp('');
    setLocalError(null);
    clearRecaptcha();
  };

  if (!open) return null;

  const displayError = localError || error;
  const isBusy = loading || resetBusy;

  const mapPhoneAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/operation-not-allowed') {
      return bn
        ? 'SMS যাচাইকরণ এখনো চালু নেই। Firebase Console-এ Phone Sign-in চালু করুন।'
        : 'SMS verification is not enabled yet. Enable Phone Sign-in in Firebase Console.';
    }
    if (code === 'auth/billing-not-enabled') {
      return bn
        ? 'রিয়েল SMS OTP পাঠাতে Firebase বিলিং অথবা টেস্ট ফোন নম্বর প্রয়োজন।'
        : 'Real SMS OTP requires Firebase billing or configured test phone numbers.';
    }
    if (code === 'auth/invalid-verification-code' || code === 'auth/code-expired') {
      return bn
        ? 'OTP কোডটি সঠিক নয় বা মেয়াদ শেষ হয়ে গেছে।'
        : 'The OTP code is invalid or expired.';
    }
    if (code === 'auth/too-many-requests') {
      return bn
        ? 'অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।'
        : 'Too many attempts. Please try again shortly.';
    }
    if (code === 'auth/captcha-check-failed') {
      return bn
        ? 'নিরাপত্তা যাচাই ব্যর্থ হয়েছে। আবার চেষ্টা করুন।'
        : 'Security check failed. Please try again.';
    }
    if (code === 'auth/invalid-phone-number') {
      return bn ? 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)।' : 'Enter a valid BD mobile number.';
    }
    return bn ? 'যাচাইকরণ সম্পন্ন হয়নি। আবার চেষ্টা করুন।' : 'Verification failed. Please try again.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!isValidBdPhone(phone)) {
      setLocalError(
        bn
          ? 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)।'
          : 'Enter a valid BD mobile number (01XXXXXXXXX).'
      );
      return;
    }

    if (!isValidPin(pin)) {
      setLocalError(bn ? '৪ সংখ্যার পিন দিন।' : 'Enter a 4-digit PIN.');
      return;
    }

    if (mode === 'login') {
      if (role === 'tutor') {
        await onTutorLogin(phone, pin);
      } else {
        await onGuardianLogin(phone, pin);
      }
      setPin('');
      return;
    }

    if (name.trim().length < 2) {
      setLocalError(bn ? 'পূর্ণ নাম লিখুন।' : 'Enter your full name.');
      return;
    }
    if (pin !== confirmPin) {
      setLocalError(bn ? 'পিন দুটি মেলেনি।' : 'PINs do not match.');
      return;
    }

    if (role === 'guardian') {
      await onGuardianRegister({ phone, pin, name });
    } else {
      const defaultAvatar =
        gender === 'female' ? GENERATED_AVATARS[1].url : GENERATED_AVATARS[0].url;
      await onTutorRegister({
        phone,
        pin,
        name,
        year,
        batch,
        course,
        gender,
        photoUrl: defaultAvatar,
      });
    }
    setPin('');
    setConfirmPin('');
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const normalized = normalizeBdPhone(phone);

    if (!isValidBdPhone(normalized)) {
      setLocalError(
        bn
          ? 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)।'
          : 'Enter a valid BD mobile number (01XXXXXXXXX).'
      );
      return;
    }

    setResetBusy(true);
    try {
      const exists = await checkAccountExistsByPhone(role, normalized);
      if (!exists) {
        setLocalError(
          bn
            ? 'এই নম্বরে কোনো অ্যাকাউন্ট পাওয়া যায়নি।'
            : 'No account found for this mobile number.'
        );
        return;
      }

      clearRecaptcha();
      const verifier = new RecaptchaVerifier(auth, 'cmc-forgot-recaptcha', {
        size: 'invisible',
      });
      recaptchaRef.current = verifier;
      const result = await signInWithPhoneNumber(auth, `+88${normalized}`, verifier);
      confirmationRef.current = result;
      setOtp('');
      setForgotStep('otp');
    } catch (err) {
      clearRecaptcha();
      setLocalError(mapPhoneAuthError(err));
    } finally {
      setResetBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!/^\d{6}$/.test(otp.trim())) {
      setLocalError(bn ? '৬ সংখ্যার OTP কোড দিন।' : 'Enter the 6-digit OTP code.');
      return;
    }
    if (!confirmationRef.current) {
      setForgotStep('phone');
      setLocalError(bn ? 'আবার OTP পাঠান।' : 'Please request a new OTP.');
      return;
    }

    setResetBusy(true);
    try {
      const cred = await confirmationRef.current.confirm(otp.trim());
      const expected = `+88${normalizeBdPhone(phone)}`;
      if (cred.user.phoneNumber !== expected) {
        await signOut(auth);
        setLocalError(bn ? 'মোবাইল নম্বর মেলেনি।' : 'Verified phone number does not match.');
        return;
      }
      setPin('');
      setConfirmPin('');
      setForgotStep('new_pin');
    } catch (err) {
      setLocalError(mapPhoneAuthError(err));
    } finally {
      setResetBusy(false);
    }
  };

  const handleSetNewPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!isValidPin(pin)) {
      setLocalError(bn ? 'নতুন ৪ সংখ্যার পিন দিন।' : 'Enter a new 4-digit PIN.');
      return;
    }
    if (pin !== confirmPin) {
      setLocalError(bn ? 'পিন দুটি মেলেনি।' : 'PINs do not match.');
      return;
    }

    setResetBusy(true);
    try {
      await onResetPin(role, phone, pin);
      setPin('');
      setConfirmPin('');
      setOtp('');
      setForgotStep('phone');
      setMode('login');
      clearRecaptcha();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'PHONE_NOT_VERIFIED') {
        setForgotStep('phone');
        setLocalError(bn ? 'আবার মোবাইল নম্বর যাচাই করুন।' : 'Please verify your mobile number again.');
      } else {
        setLocalError(bn ? 'পিন পরিবর্তন করা যায়নি।' : 'Could not reset PIN. Please try again.');
      }
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 sm:backdrop-blur-sm overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="glass-panel-strong w-full max-w-md rounded-3xl p-5 sm:p-7 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close sign in dialog"
          className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-1 pr-9">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
            {mode === 'forgot' ? (
              <KeyRound className="w-4 h-4" aria-hidden="true" />
            ) : role === 'tutor' ? (
              <GraduationCap className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Users className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {role === 'tutor'
                ? bn
                  ? 'সিএমসি টিউটর'
                  : 'CMC Tutor'
                : bn
                ? 'গার্ডিয়ান / স্টুডেন্ট'
                : 'Guardian / Student'}
            </span>
          </div>
          <h2 id="auth-modal-title" className="font-display text-2xl font-bold text-[var(--text-primary)]">
            {mode === 'forgot'
              ? bn
                ? 'পিন রিসেট'
                : 'Reset PIN'
              : mode === 'login'
              ? bn
                ? 'লগইন করুন'
                : 'Sign In'
              : bn
              ? 'নতুন অ্যাকাউন্ট'
              : 'Create Account'}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            {mode === 'forgot'
              ? forgotStep === 'phone'
                ? bn
                  ? 'নিবন্ধিত মোবাইল নম্বর দিয়ে যাচাই করুন।'
                  : 'Verify your registered mobile number.'
                : forgotStep === 'otp'
                ? bn
                  ? 'ফোনে পাঠানো ৬ সংখ্যার OTP দিন।'
                  : 'Enter the 6-digit OTP sent to your phone.'
                : bn
                ? 'নতুন ৪ সংখ্যার পিন সেট করুন।'
                : 'Set a new 4-digit PIN.'
              : bn
              ? 'মোবাইল ও ৪ সংখ্যার পিন।'
              : 'Mobile number & 4-digit PIN.'}
          </p>
        </div>

        {/* Role Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl glass-subtle">
          <button
            type="button"
            onClick={() => {
              setRole('tutor');
              setLocalError(null);
            }}
            className={`min-h-[40px] py-2 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer transition-all ${
              role === 'tutor'
                ? 'btn-glass-primary'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {bn ? 'টিউটর' : 'Tutor'}
          </button>
          <button
            type="button"
            onClick={() => {
              setRole('guardian');
              setLocalError(null);
            }}
            className={`min-h-[40px] py-2 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer transition-all ${
              role === 'guardian'
                ? 'btn-glass-primary'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {bn ? 'গার্ডিয়ান' : 'Guardian'}
          </button>
        </div>

        {mode !== 'forgot' ? (
          <>
            {/* Mode Toggle */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl glass-subtle">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setPin('');
                  setConfirmPin('');
                  setLocalError(null);
                }}
                className={`min-h-[38px] py-1.5 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-all ${
                  mode === 'login'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {bn ? 'লগইন' : 'Login'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setPin('');
                  setConfirmPin('');
                  setLocalError(null);
                }}
                className={`min-h-[38px] py-1.5 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-all ${
                  mode === 'register'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {bn ? 'রেজিস্টার' : 'Register'}
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div className="space-y-1">
                  <label htmlFor="auth-name" className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'পূর্ণ নাম *' : 'Full Name *'}
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={bn ? 'নাম লিখুন' : 'Your name'}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="auth-phone" className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                  {bn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                </label>
                <div className="relative">
                  <Phone
                    className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="auth-pin" className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'পিন (৪ সংখ্যা) *' : 'PIN (4 digits) *'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setForgotStep('phone');
                        setPin('');
                        setConfirmPin('');
                        setOtp('');
                        setLocalError(null);
                      }}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      {bn ? 'পিন ভুলে গেছেন?' : 'Forgot PIN?'}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d{4}"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums tracking-[0.25em] glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <>
                  <div className="space-y-1">
                    <label htmlFor="auth-pin-confirm" className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                      {bn ? 'পিন নিশ্চিত (৪ সংখ্যা) *' : 'Confirm PIN (4 digits) *'}
                    </label>
                    <input
                      id="auth-pin-confirm"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      pattern="\d{4}"
                      autoComplete="new-password"
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums tracking-[0.25em] glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                  </div>

                  {role === 'tutor' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="auth-year" className="text-xs font-medium text-[var(--text-primary)]">
                          {bn ? 'বর্ষ' : 'Year'}
                        </label>
                        <select
                          id="auth-year"
                          value={year}
                          onChange={(e) => setYear(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl text-base sm:text-xs glass-subtle text-[var(--text-primary)]"
                        >
                          {CMC_YEARS.map((y) => (
                            <option key={y.value} value={y.value}>
                              {bn ? y.bn : y.en}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="auth-course" className="text-xs font-medium text-[var(--text-primary)]">
                          {bn ? 'কোর্স' : 'Course'}
                        </label>
                        <select
                          id="auth-course"
                          value={course}
                          onChange={(e) => setCourse(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl text-base sm:text-xs glass-subtle text-[var(--text-primary)]"
                        >
                          {CMC_COURSES.map((c) => (
                            <option key={c.value} value={c.value}>
                              {bn ? c.bn : c.en}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="auth-batch" className="text-xs font-medium text-[var(--text-primary)]">
                          {bn ? 'সেশন' : 'Session'}
                        </label>
                        <select
                          id="auth-batch"
                          value={batch}
                          onChange={(e) => setBatch(e.target.value)}
                          className="filter-select w-full min-h-[42px] pl-3 py-2 rounded-xl text-base sm:text-xs font-mono-nums glass-subtle text-[var(--text-primary)] cursor-pointer"
                        >
                          {sessionOptions.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="auth-gender" className="text-xs font-medium text-[var(--text-primary)]">
                          {bn ? 'লিঙ্গ' : 'Gender'}
                        </label>
                        <select
                          id="auth-gender"
                          value={gender}
                          onChange={(e) => setGender(e.target.value as Gender)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl text-base sm:text-xs glass-subtle text-[var(--text-primary)]"
                        >
                          <option value="male">{bn ? 'পুরুষ' : 'Male'}</option>
                          <option value="female">{bn ? 'মহিলা' : 'Female'}</option>
                        </select>
                      </div>
                    </div>
                  )}
                </>
              )}

              {displayError && (
                <p className="text-xs sm:text-sm text-red-800 bg-red-50/80 border border-red-300/70 rounded-xl px-3.5 py-2.5">
                  {displayError}
                </p>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="btn-glass-primary w-full min-h-[46px] inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {mode === 'register' && <UserPlus className="w-4 h-4" aria-hidden="true" />}
                <span>
                  {isBusy
                    ? '...'
                    : mode === 'login'
                    ? bn
                      ? 'লগইন'
                      : 'Sign In'
                    : bn
                    ? 'রেজিস্টার করুন'
                    : 'Register'}
                </span>
              </button>
            </form>
          </>
        ) : (
          <div className="space-y-3.5">
            {forgotStep === 'phone' && (
              <form onSubmit={handleSendOtp} className="space-y-3.5">
                <div className="space-y-1">
                  <label htmlFor="forgot-phone" className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'নিবন্ধিত মোবাইল নম্বর *' : 'Registered Mobile Number *'}
                  </label>
                  <div className="relative">
                    <Phone
                      className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="forgot-phone"
                      type="tel"
                      inputMode="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                  </div>
                </div>

                {displayError && (
                  <p className="text-xs sm:text-sm text-red-800 bg-red-50/80 border border-red-300/70 rounded-xl px-3.5 py-2.5">
                    {displayError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className="btn-glass-primary w-full min-h-[46px] py-3 px-4 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {isBusy ? '...' : bn ? 'OTP পাঠান' : 'Send OTP'}
                </button>
              </form>
            )}

            {forgotStep === 'otp' && (
              <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                <div className="space-y-1">
                  <label htmlFor="forgot-otp" className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                    {bn ? '৬ সংখ্যার OTP কোড *' : '6-digit OTP Code *'}
                  </label>
                  <input
                    id="forgot-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums text-center tracking-[0.35em] glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>

                {displayError && (
                  <p className="text-xs sm:text-sm text-red-800 bg-red-50/80 border border-red-300/70 rounded-xl px-3.5 py-2.5">
                    {displayError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className="btn-glass-primary w-full min-h-[46px] py-3 px-4 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {isBusy ? '...' : bn ? 'যাচাই করুন' : 'Verify OTP'}
                </button>
              </form>
            )}

            {forgotStep === 'new_pin' && (
              <form onSubmit={handleSetNewPin} className="space-y-3.5">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--accent)] glass-subtle rounded-xl px-3.5 py-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{bn ? 'মোবাইল নম্বর যাচাই হয়েছে' : 'Mobile number verified'}</span>
                </div>

                <div className="space-y-1">
                  <label htmlFor="new-pin" className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'নতুন পিন (৪ সংখ্যা) *' : 'New PIN (4 digits) *'}
                  </label>
                  <input
                    id="new-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d{4}"
                    autoComplete="new-password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums tracking-[0.25em] glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="new-pin-confirm" className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'পিন নিশ্চিত (৪ সংখ্যা) *' : 'Confirm New PIN (4 digits) *'}
                  </label>
                  <input
                    id="new-pin-confirm"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d{4}"
                    autoComplete="new-password"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums tracking-[0.25em] glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>

                {displayError && (
                  <p className="text-xs sm:text-sm text-red-800 bg-red-50/80 border border-red-300/70 rounded-xl px-3.5 py-2.5">
                    {displayError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className="btn-glass-primary w-full min-h-[46px] py-3 px-4 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {isBusy ? '...' : bn ? 'নতুন পিন সেট করুন' : 'Save New PIN'}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={switchToLogin}
              className="btn-glass-3d w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl text-xs sm:text-sm font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{bn ? 'লগইনে ফিরে যান' : 'Back to Login'}</span>
            </button>
          </div>
        )}

        <div id="cmc-forgot-recaptcha" />
      </div>
    </div>
  );
};
