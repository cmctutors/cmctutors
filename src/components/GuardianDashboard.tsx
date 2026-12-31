import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  Clock,
  ExternalLink,
  Eye,
  Lock,
  MapPin,
  MessageCircle,
  Pencil,
  PhoneCall,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  GenderPreference,
  GuardianNotification,
  GuardianSession,
  GuardianTuitionRecord,
  Language,
  SiteCatalog,
  StudentGender,
  TuitionApplication,
  TuitionPostInput,
  TuitionStatus,
} from '../types';
import { useSiteCopy } from '../i18n/SiteContentContext';
import {
  CHATTOGRAM_AREAS,
  CURRICULUMS,
  DURATION_OPTIONS,
  QUICK_START_TIMES,
  STUDENT_CLASSES,
  SUBJECT_OPTIONS,
} from '../data/seed';
import {
  buildAutoTuitionTitle,
  buildTuitionShareUrl,
  formatCurrencyBDT,
  formatRemainingTime,
  formatTime12h,
  getApprovalRemainingMs,
  getTuitionCode,
  isApprovalWindowExpired,
  isContactWindowExpired,
  normalizeBdPhone,
  normalizeDurationOption,
  parseTimeTo24h,
  sortApplicationsForGuardian,
  sortTuitionsForGuardian,
  toTelHref,
  toWhatsAppHref,
  validateTuitionPostInput,
} from '../utils/rules';
import {
  buildGoogleMapsUrl,
  DetectedLocation,
  formatCoordinates,
} from '../utils/location';
import { ShareLinkBar } from './ShareLinkBar';
import { LocationPinPicker } from './LocationPinPicker';
import { TuitionNotesPicker } from './TuitionNotesPicker';

interface GuardianDashboardProps {
  lang: Language;
  guardianSession: GuardianSession | null;
  myTuitions: GuardianTuitionRecord[];
  applications: TuitionApplication[];
  notifications: GuardianNotification[];
  nowMs: number;
  userLocation: DetectedLocation | null;
  locating: boolean;
  onRefreshLocation: () => Promise<DetectedLocation | null>;
  catalog?: SiteCatalog;
  onRequireAuth: () => void;
  onPostTuition: (data: TuitionPostInput) => Promise<void>;
  onUpdateTuition: (
    tuitionId: string,
    guardianPhoneKey: string,
    data: TuitionPostInput
  ) => Promise<void>;
  onUpdateTuitionStatus: (
    tuitionId: string,
    guardianPhoneKey: string,
    status: TuitionStatus
  ) => Promise<void>;
  onDeleteTuition: (tuitionId: string, guardianPhoneKey?: string) => Promise<void>;
  onRespondApp: (app: TuitionApplication, decision: 'accepted' | 'declined') => Promise<void>;
  onConfirmContact: (app: TuitionApplication) => Promise<void>;
  onMarkNotificationsRead: () => Promise<void>;
}

export const GuardianDashboard: React.FC<GuardianDashboardProps> = ({
  lang,
  guardianSession,
  myTuitions,
  applications,
  notifications,
  nowMs,
  userLocation,
  locating,
  onRefreshLocation,
  catalog,
  onRequireAuth,
  onPostTuition,
  onUpdateTuition,
  onUpdateTuitionStatus,
  onDeleteTuition,
  onRespondApp,
  onConfirmContact,
  onMarkNotificationsRead,
}) => {
  const t = useSiteCopy(lang);
  const bn = lang === 'bn';
  const classOptions = catalog?.studentClasses ?? STUDENT_CLASSES;
  const curriculumOptions = catalog?.curriculums ?? CURRICULUMS;
  const areaOptions = catalog?.areas ?? CHATTOGRAM_AREAS;
  const subjectOptions = catalog?.subjects ?? SUBJECT_OPTIONS;
  const [tab, setTab] = useState<'post' | 'status' | 'notifications'>('post');
  const [editingPost, setEditingPost] = useState<GuardianTuitionRecord | null>(null);
  const [profileAppId, setProfileAppId] = useState<string | null>(null);
  const [appFilter, setAppFilter] = useState<'all' | 'pending' | 'accepted' | 'declined'>('all');
  const [actionError, setActionError] = useState<string | null>(null);
  const profileApp = applications.find((a) => a.id === profileAppId) ?? null;

  // Full Tuition Post Form State
  const [guardianName, setGuardianName] = useState(guardianSession?.name ?? '');
  const [studentName, setStudentName] = useState('');
  const [studentGender, setStudentGender] = useState<StudentGender>('male');
  const [studentSchool, setStudentSchool] = useState('');
  const [numberOfStudents, setNumberOfStudents] = useState(1);
  const [studentClass, setStudentClass] = useState(STUDENT_CLASSES[5]);
  const [curriculum, setCurriculum] = useState(CURRICULUMS[0]);
  const [subjects, setSubjects] = useState<string[]>(['Biology']);
  const [area, setArea] = useState(userLocation?.nearestArea ?? CHATTOGRAM_AREAS[0]);
  const [addressHint, setAddressHint] = useState('');
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [duration, setDuration] = useState<string>('1.5 Hours');
  const [preferredTime, setPreferredTime] = useState('');
  const [startDate, setStartDate] = useState('');
  const [salary, setSalary] = useState(7500);
  const [salaryNegotiable, setSalaryNegotiable] = useState(false);
  const [genderPreference, setGenderPreference] = useState<GenderPreference>('any');
  const [guardianPhone, setGuardianPhone] = useState(guardianSession?.phone ?? '');
  const [fullAddress, setFullAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [capturedLoc, setCapturedLoc] = useState<DetectedLocation | null>(userLocation);

  useEffect(() => {
    if (guardianSession && !editingPost) {
      if (guardianSession.phone) setGuardianPhone(guardianSession.phone);
      if (guardianSession.name && !guardianName) setGuardianName(guardianSession.name);
    }
  }, [guardianSession, editingPost]);

  useEffect(() => {
    if (userLocation && !editingPost && !capturedLoc) {
      setCapturedLoc(userLocation);
      if (userLocation.nearestArea) {
        setArea(userLocation.nearestArea);
      }
    }
  }, [userLocation, editingPost, capturedLoc]);

  useEffect(() => {
    if (!profileAppId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileAppId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [profileAppId]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const resetForm = () => {
    setEditingPost(null);
    setGuardianName(guardianSession?.name ?? '');
    setStudentName('');
    setStudentGender('male');
    setStudentSchool('');
    setNumberOfStudents(1);
    setStudentClass(STUDENT_CLASSES[5]);
    setCurriculum(CURRICULUMS[0]);
    setSubjects(['Biology']);
    setArea(userLocation?.nearestArea ?? CHATTOGRAM_AREAS[0]);
    setAddressHint('');
    setDaysPerWeek(3);
    setDuration('1.5 Hours');
    setPreferredTime('');
    setStartDate('');
    setSalary(7500);
    setSalaryNegotiable(false);
    setGenderPreference('any');
    setGuardianPhone(guardianSession?.phone ?? '');
    setFullAddress('');
    setNotes('');
    setCapturedLoc(userLocation);
    setErrors({});
  };

  const startEditPost = (post: GuardianTuitionRecord) => {
    setEditingPost(post);
    setGuardianName(post.guardianName ?? guardianSession?.name ?? '');
    setStudentName(post.studentName ?? '');
    setStudentGender(post.studentGender ?? 'male');
    setStudentSchool(post.studentSchool ?? '');
    setNumberOfStudents(post.numberOfStudents ?? 1);
    setStudentClass(post.studentClass);
    setCurriculum(post.curriculum);
    setSubjects(post.subjects);
    setArea(post.area);
    setAddressHint(post.addressHint);
    setDaysPerWeek(post.daysPerWeek);
    setDuration(normalizeDurationOption(post.duration));
    setPreferredTime(parseTimeTo24h(post.preferredTime) || post.preferredTime || '');
    setStartDate(post.startDate ?? '');
    setSalary(post.salary);
    setSalaryNegotiable(Boolean(post.salaryNegotiable));
    setGenderPreference(post.genderPreference);
    setGuardianPhone(post.guardianPhone);
    setFullAddress(post.fullAddress);
    setNotes(post.notes);
    if (typeof post.locationLat === 'number' && typeof post.locationLng === 'number') {
      setCapturedLoc({
        lat: post.locationLat,
        lng: post.locationLng,
        accuracyMeters: post.locationAccuracy ?? null,
        nearestArea: post.locationNearestArea ?? post.area,
        distanceKm: null,
        capturedAtMs: post.locationCapturedAtMs ?? Date.now(),
        capturedAtIso: new Date(post.locationCapturedAtMs ?? Date.now()).toISOString(),
      });
    } else {
      setCapturedLoc(userLocation);
    }
    setErrors({});
    setSuccessMsg(null);
    setTab('post');
    window.scrollTo(0, 0);
  };

  const toggleSubject = (subj: string) => {
    setSubjects((prev) =>
      prev.includes(subj)
        ? prev.filter((s) => s !== subj)
        : prev.length < 12
        ? [...prev, subj]
        : prev
    );
  };

  const handleCaptureGps = async () => {
    const loc = await onRefreshLocation();
    if (loc) {
      setCapturedLoc(loc);
      if (loc.nearestArea) {
        setArea(loc.nearestArea);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);
    if (!guardianSession) {
      onRequireAuth();
      return;
    }

    const validation = validateTuitionPostInput(
      {
        studentClass,
        curriculum,
        subjects,
        area,
        daysPerWeek: Number(daysPerWeek),
        salary: Number(salary),
        guardianPhone,
      },
      lang
    );

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const normalized = normalizeBdPhone(guardianPhone);
    const autoTitle = buildAutoTuitionTitle(studentClass, subjects, area);
    const payload: TuitionPostInput = {
      title: autoTitle,
      studentClass,
      curriculum,
      subjects,
      area,
      addressHint,
      daysPerWeek: Number(daysPerWeek),
      duration: normalizeDurationOption(duration),
      salary: Number(salary),
      genderPreference,
      notes,
      guardianPhone: normalized,
      fullAddress,
      guardianName,
      studentName,
      studentGender,
      studentSchool,
      preferredTime: formatTime12h(preferredTime),
      salaryNegotiable,
      startDate,
      numberOfStudents: Number(numberOfStudents),
      locationNearestArea: capturedLoc?.nearestArea ?? area,
      ...(capturedLoc
        ? {
            locationLat: capturedLoc.lat,
            locationLng: capturedLoc.lng,
            locationAccuracy: capturedLoc.accuracyMeters ?? undefined,
            locationCapturedAtMs: capturedLoc.capturedAtMs,
          }
        : {}),
    };

    setErrors({});
    setSubmitting(true);
    try {
      if (editingPost) {
        await onUpdateTuition(editingPost.id, editingPost.guardianPhoneKey, payload);
        setSuccessMsg(bn ? 'টিউশন আপডেট হয়েছে।' : 'Tuition updated.');
      } else {
        await onPostTuition(payload);
        setSuccessMsg(t.guardianDash.postedSuccess);
      }
      resetForm();
      setTab('status');
    } catch (err) {
      setErrors({ submit: err instanceof Error ? err.message : 'Failed to save tuition.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (app: TuitionApplication, decision: 'accepted' | 'declined') => {
    setActionBusyId(app.id);
    setActionError(null);
    try {
      await onRespondApp(app, decision);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not update application. Please try again.';
      const clean =
        msg === 'APPROVAL_EXPIRED'
          ? 'Approval window expired (24h). Contact option is no longer available.'
          : msg.startsWith('{') || msg.includes('permission-denied') || msg.includes('insufficient permissions')
          ? 'Could not save decision. It may have already been responded to or expired.'
          : msg;
      setActionError(clean);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDeletePostSafe = async (id: string, phoneKey: string) => {
    setActionError(null);
    try {
      await onDeleteTuition(id, phoneKey);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete tuition.');
    }
  };

  const orderedTuitions = sortTuitionsForGuardian(myTuitions);

  const filteredApplications = sortApplicationsForGuardian(
    appFilter === 'all' ? applications : applications.filter((a) => a.status === appFilter)
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
          {t.guardianDash.title}
        </h1>
        {guardianSession && (
          <p className="text-xs sm:text-sm font-medium text-[var(--text-secondary)]">
            {guardianSession.name} · <span className="font-mono-nums">{guardianSession.phone}</span>
          </p>
        )}
      </div>

      {!guardianSession ? (
        <div className="glass-panel-strong rounded-3xl p-8 text-center space-y-4">
          <Lock className="w-8 h-8 text-[var(--accent)] mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {bn
              ? 'গার্ডিয়ান ড্যাশবোর্ডের জন্য মোবাইল ও পিনে লগইন বাধ্যতামূলক।'
              : 'Login with mobile & PIN is required for Guardian Portal.'}
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="btn-glass-primary px-6 py-3 rounded-2xl text-sm font-semibold cursor-pointer"
          >
            {bn ? 'গার্ডিয়ান লগইন' : 'Guardian Login'}
          </button>
        </div>
      ) : (
        <>
          {/* Segmented Tabs */}
          <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl glass-subtle max-w-full">
            <button
              type="button"
              onClick={() => setTab('post')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'post'
                  ? 'btn-glass-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {editingPost
                ? bn
                  ? 'টিউশন এডিট'
                  : 'Edit Tuition'
                : bn
                ? 'টিউশন পোস্ট'
                : 'Post Tuition'}
            </button>
            <button
              type="button"
              onClick={() => setTab('status')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'status'
                  ? 'btn-glass-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {bn ? 'আমার পোস্ট ও আবেদন' : 'My Posts & Requests'} ({applications.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('notifications')}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'notifications'
                  ? 'btn-glass-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              <span>{bn ? 'নোটিফিকেশন' : 'Notifications'}</span>
              {unreadCount > 0 && (
                <span className="font-mono-nums text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-red-600 text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>

          {successMsg && (
            <div className="glass-panel rounded-2xl px-4 py-3 text-sm text-[var(--accent)] font-medium">
              {successMsg}
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              className="rounded-2xl px-4 py-3 text-xs sm:text-sm text-red-900 bg-red-50/90 border border-red-300/70 flex items-center justify-between gap-2"
            >
              <span className="min-w-0">{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss error"
                className="shrink-0 text-red-800 hover:text-red-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* TAB 1: Post / Edit Tuition with Full Data + GPS Record */}
          {tab === 'post' && (
            <form onSubmit={handleSubmit} className="glass-panel rounded-3xl p-5 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  {editingPost
                    ? bn
                      ? 'টিউশনের তথ্য আপডেট করুন'
                      : 'Update Tuition Details'
                    : t.guardianDash.formTitle}
                </h2>
                {editingPost && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="btn-glass-3d min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    {bn ? 'নতুন পোস্টে ফিরুন' : 'Cancel Edit'}
                  </button>
                )}
              </div>

              {/* Map Pin Location Picker */}
              <LocationPinPicker
                area={area}
                value={capturedLoc}
                onChange={setCapturedLoc}
                onCaptureGps={handleCaptureGps}
                locating={locating}
                label="Pin Tuition Location on Map (Shown on Card Link)"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="g-name" className="text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'গার্ডিয়ানের নাম (গোপন)' : 'Guardian Name (Private)'}
                  </label>
                  <input
                    id="g-name"
                    type="text"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder={bn ? 'পূর্ণ নাম' : 'Full name'}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-phone" className="text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'মোবাইল নম্বর (গোপন) *' : 'Mobile Number (Private) *'}
                  </label>
                  <input
                    id="g-phone"
                    type="tel"
                    inputMode="tel"
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                  {errors.guardianPhone && (
                    <p className="text-xs text-red-700">{errors.guardianPhone}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-student-name" className="text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'শিক্ষার্থীর নাম (গোপন)' : 'Student Name (Private)'}
                  </label>
                  <input
                    id="g-student-name"
                    type="text"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-student-school" className="text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'স্কুল / কলেজ (গোপন)' : 'School / College (Private)'}
                  </label>
                  <input
                    id="g-student-school"
                    type="text"
                    value={studentSchool}
                    onChange={(e) => setStudentSchool(e.target.value)}
                    placeholder={bn ? 'যেমন: চট্টগ্রাম কলেজ' : 'e.g. Collegiate School (never public)'}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-student-gender" className="text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'শিক্ষার্থী' : 'Student Gender'}
                  </label>
                  <select
                    id="g-student-gender"
                    value={studentGender}
                    onChange={(e) => setStudentGender(e.target.value as StudentGender)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  >
                    <option value="male">{bn ? 'ছেলে (Male)' : 'Male'}</option>
                    <option value="female">{bn ? 'মেয়ে (Female)' : 'Female'}</option>
                    <option value="other">{bn ? 'উভয় (Both)' : 'Both'}</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-student-count" className="text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'শিক্ষার্থীর সংখ্যা' : 'No. of Students'}
                  </label>
                  <input
                    id="g-student-count"
                    type="number"
                    min={1}
                    max={10}
                    value={numberOfStudents}
                    onChange={(e) => setNumberOfStudents(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-class" className="text-sm font-medium text-[var(--text-primary)]">
                    {t.guardianDash.studentClass} *
                  </label>
                  <select
                    id="g-class"
                    value={studentClass}
                    onChange={(e) => setStudentClass(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  >
                    {classOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-curriculum" className="text-sm font-medium text-[var(--text-primary)]">
                    {t.guardianDash.curriculum} *
                  </label>
                  <select
                    id="g-curriculum"
                    value={curriculum}
                    onChange={(e) => setCurriculum(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  >
                    {curriculumOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-area" className="text-sm font-medium text-[var(--text-primary)]">
                    {t.guardianDash.area} *
                  </label>
                  <select
                    id="g-area"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  >
                    {areaOptions.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-hint" className="text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'লোকেশন / পূর্ণ ঠিকানা' : 'Location / Full Address (Clickable on Map)'}
                  </label>
                  <input
                    id="g-hint"
                    type="text"
                    value={addressHint}
                    onChange={(e) => setAddressHint(e.target.value)}
                    placeholder={bn ? 'যেমন: South Nala Para, Near Sorif Masjid' : 'e.g. South Nala Para, Near Sorif Masjid'}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-days" className="text-sm font-medium text-[var(--text-primary)]">
                    {t.guardianDash.daysPerWeek} *
                  </label>
                  <input
                    id="g-days"
                    type="number"
                    min={1}
                    max={7}
                    value={daysPerWeek}
                    onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
                  />
                  {errors.daysPerWeek && (
                    <p className="text-xs text-red-700">{errors.daysPerWeek}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-duration" className="text-sm font-medium text-[var(--text-primary)]">
                    {t.guardianDash.duration}
                  </label>
                  <select
                    id="g-duration"
                    value={normalizeDurationOption(duration)}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  >
                    {DURATION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-time" className="text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'শুরুর সময়' : 'Start Time'}
                  </label>
                  <input
                    id="g-time"
                    type="time"
                    value={parseTimeTo24h(preferredTime)}
                    onChange={(e) => setPreferredTime(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
                  />
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {QUICK_START_TIMES.map((t24) => {
                      const active = parseTimeTo24h(preferredTime) === t24;
                      return (
                        <button
                          key={t24}
                          type="button"
                          onClick={() => setPreferredTime(t24)}
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                            active
                              ? 'btn-glass-primary'
                              : 'glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {formatTime12h(t24)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-start" className="text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'শুরুর তারিখ' : 'Start Date'}
                  </label>
                  <input
                    id="g-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-salary" className="text-sm font-medium text-[var(--text-primary)]">
                    {t.guardianDash.salary} *
                  </label>
                  <input
                    id="g-salary"
                    type="number"
                    min={500}
                    max={200000}
                    value={salary}
                    onChange={(e) => setSalary(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={salaryNegotiable}
                      onChange={(e) => setSalaryNegotiable(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>{bn ? 'সম্মানী আলোচনাসাপেক্ষ' : 'Salary negotiable'}</span>
                  </label>
                  {errors.salary && <p className="text-xs text-red-700">{errors.salary}</p>}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="g-gender" className="text-sm font-medium text-[var(--text-primary)]">
                    {t.guardianDash.genderPref}
                  </label>
                  <select
                    id="g-gender"
                    value={genderPreference}
                    onChange={(e) => setGenderPreference(e.target.value as GenderPreference)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  >
                    <option value="any">{t.tuitionBoard.allGenders}</option>
                    <option value="male">{t.tuitionBoard.maleOnly}</option>
                    <option value="female">{t.tuitionBoard.femaleOnly}</option>
                  </select>
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="g-fulladdr" className="text-sm font-medium text-[var(--text-primary)]">
                    {bn ? 'পূর্ণ ঠিকানা (গোপন থাকবে)' : 'Full Address (Private)'}
                  </label>
                  <input
                    id="g-fulladdr"
                    type="text"
                    value={fullAddress}
                    onChange={(e) => setFullAddress(e.target.value)}
                    placeholder={bn ? 'বাসা নং, ফ্ল্যাট নং, রোড' : 'House, Flat, Road'}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-sm font-medium text-[var(--text-primary)] block">
                  {t.guardianDash.subjects} *
                </span>
                <div className="flex flex-wrap gap-2">
                  {subjectOptions.map((subj) => {
                    const active = subjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => toggleSubject(subj)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                          active
                            ? 'btn-glass-primary'
                            : 'btn-glass-3d text-[var(--text-secondary)]'
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
                {errors.subjects && <p className="text-xs text-red-700">{errors.subjects}</p>}
              </div>

              <TuitionNotesPicker value={notes} onChange={setNotes} />

              {errors.submit && <p className="text-xs text-red-700">{errors.submit}</p>}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-glass-primary min-h-[46px] px-7 py-3 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? t.guardianDash.posting
                    : editingPost
                    ? bn
                      ? 'আপডেট করুন'
                      : 'Save Changes'
                    : t.guardianDash.submitPost}
                </button>
                {editingPost && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="btn-glass-3d min-h-[46px] px-5 py-3 rounded-2xl text-sm font-semibold cursor-pointer"
                  >
                    {bn ? 'বাতিল' : 'Cancel'}
                  </button>
                )}
              </div>
            </form>
          )}

          {/* TAB 2: Status & Tutor Applications */}
          {tab === 'status' && guardianSession && (
            <div className="space-y-8">
              <section className="space-y-3">
                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  {bn
                    ? `আমার পোস্টকৃত টিউশনসমূহ (${myTuitions.length})`
                    : `My Posted Tuitions (${myTuitions.length})`}
                </h2>
                {myTuitions.length === 0 ? (
                  <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[var(--text-secondary)]">
                    {bn
                      ? 'এই মোবাইল নম্বরে কোনো টিউশন পোস্ট পাওয়া যায়নি।'
                      : 'No tuition posts found for this mobile number.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {orderedTuitions.map((job) => {
                      const postAppsCount = applications.filter((a) => a.tuitionId === job.id).length;
                      const jobMapsUrl = buildGoogleMapsUrl(job.locationLat, job.locationLng);
                      const statusLabel =
                        job.status === 'matched'
                          ? 'Matched'
                          : job.status === 'closed'
                          ? 'Closed'
                          : 'Open';
                      const statusClass =
                        job.status === 'closed'
                          ? 'text-rose-700'
                          : job.status === 'matched'
                          ? 'text-amber-800'
                          : 'text-[var(--accent)]';

                      return (
                        <article
                          key={job.id}
                          className="glass-panel list-card-perf rounded-2xl p-4 sm:p-5 space-y-3.5 min-w-0"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-glass)]/70">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-[var(--text-muted)]">
                              <span className={`font-semibold ${statusClass}`}>{statusLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-nums">#{getTuitionCode(job)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-nums">
                                {postAppsCount} {postAppsCount === 1 ? 'applicant' : 'applicants'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEditPost(job)}
                                className="btn-glass-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void onUpdateTuitionStatus(
                                    job.id,
                                    job.guardianPhoneKey,
                                    job.status === 'closed' ? 'open' : 'closed'
                                  )
                                }
                                className="btn-glass-3d min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                              >
                                {job.status === 'closed' ? 'Re-open' : 'Close'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeletePostSafe(job.id, job.guardianPhoneKey)}
                                className="btn-glass-danger min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t.admin.delete}</span>
                              </button>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)] leading-snug">
                                {job.studentClass} · {job.curriculum}
                              </h3>
                              <p className="font-mono-nums text-base font-semibold text-[var(--text-primary)]">
                                {formatCurrencyBDT(job.salary, lang)}
                                {job.salaryNegotiable && (
                                  <span className="text-xs font-normal text-[var(--text-muted)] ml-1">
                                    Neg.
                                  </span>
                                )}
                              </p>
                            </div>
                            <p className="text-sm text-[var(--text-secondary)]">
                              {job.subjects.join(' · ')}
                            </p>
                          </div>

                          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-xs pt-1">
                            <div className="min-w-0">
                              <dt className="text-[var(--text-muted)]">Area</dt>
                              <dd className="font-medium text-[var(--text-primary)] truncate">
                                {job.area}
                              </dd>
                            </div>
                            <div className="min-w-0">
                              <dt className="text-[var(--text-muted)]">Schedule</dt>
                              <dd className="font-medium text-[var(--text-primary)] truncate tabular-nums">
                                {job.daysPerWeek} {t.tuitionBoard.daysWeek} · {job.duration}
                              </dd>
                            </div>
                            {job.preferredTime && (
                              <div className="min-w-0">
                                <dt className="text-[var(--text-muted)]">Time</dt>
                                <dd className="font-medium text-[var(--text-primary)] truncate">
                                  {job.preferredTime}
                                </dd>
                              </div>
                            )}
                            {job.startDate && (
                              <div className="min-w-0">
                                <dt className="text-[var(--text-muted)]">Start</dt>
                                <dd className="font-medium text-[var(--text-primary)] truncate">
                                  {job.startDate}
                                </dd>
                              </div>
                            )}
                            {(job.studentName || job.studentSchool || job.fullAddress || job.addressHint) && (
                              <div className="col-span-2 sm:col-span-4 min-w-0">
                                <dt className="text-[var(--text-muted)]">Details</dt>
                                <dd className="text-[var(--text-secondary)] break-words">
                                  {[job.studentName, job.studentSchool, job.addressHint, job.fullAddress]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </dd>
                              </div>
                            )}
                          </dl>

                          {jobMapsUrl && (
                            <a
                              href={jobMapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                            >
                              <MapPin className="w-3 h-3" aria-hidden="true" />
                              <span className="font-mono-nums">
                                {formatCoordinates(job.locationLat, job.locationLng)}
                              </span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}

                          <ShareLinkBar
                            url={buildTuitionShareUrl(job.id, getTuitionCode(job))}
                            lang={lang}
                            compact
                          />
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Applications Received */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                    Tutor Applications ({applications.length})
                  </h2>
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl glass-subtle">
                    {(['all', 'pending', 'accepted', 'declined'] as const).map((statusKey) => (
                      <button
                        key={statusKey}
                        type="button"
                        onClick={() => setAppFilter(statusKey)}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-medium capitalize cursor-pointer ${
                          appFilter === statusKey
                            ? 'btn-glass-primary'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {statusKey}
                      </button>
                    ))}
                  </div>
                </div>
                {filteredApplications.length === 0 ? (
                  <div className="glass-panel rounded-2xl p-6 text-center text-sm text-[var(--text-secondary)]">
                    {t.guardianDash.noRequests}
                  </div>
                ) : (
                  filteredApplications.map((app) => {
                    const isAccepted = app.status === 'accepted';
                    const isPending = app.status === 'pending';
                    const approvalExpired = isPending && isApprovalWindowExpired(app, nowMs);
                    const approvalRemainingMs = isPending ? getApprovalRemainingMs(app, nowMs) : 0;
                    const contactExpired = isContactWindowExpired(app, nowMs);
                    const remainingMs =
                      isAccepted &&
                      !app.contactConfirmed &&
                      typeof app.contactWindowUntilMs === 'number' &&
                      app.contactWindowUntilMs > nowMs
                        ? app.contactWindowUntilMs - nowMs
                        : 0;
                    const telHref = toTelHref(app.tutorPhoneShared);
                    const waHref = toWhatsAppHref(
                      app.tutorPhoneShared,
                      `Hello ${app.tutorName}, I approved your tuition application on CMC Tutors.`
                    );
                    const hasOtherAccepted =
                      app.status === 'pending' &&
                      applications.some(
                        (other) =>
                          other.id !== app.id &&
                          other.tuitionId === app.tuitionId &&
                          other.status === 'accepted'
                      );

                    return (
                      <article
                        key={app.id}
                        className="glass-panel list-card-perf rounded-2xl p-4 sm:p-6 space-y-4 min-w-0"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="flex items-start gap-4">
                            {app.tutorPhotoUrl ? (
                              <img
                                src={app.tutorPhotoUrl}
                                alt={app.tutorName}
                                referrerPolicy="no-referrer"
                                className="w-16 h-16 rounded-2xl object-cover object-top shrink-0 border border-[var(--border-glass)]"
                              />
                            ) : (
                              <div className="w-16 h-16 rounded-2xl glass-subtle border border-[var(--border-glass)] flex items-center justify-center text-[var(--text-muted)] shrink-0">
                                <User className="w-7 h-7" aria-hidden="true" />
                              </div>
                            )}
                            <div className="space-y-1 min-w-0">
                              <p className="text-xs text-[var(--accent)] font-medium">
                                {app.tuitionTitle}
                              </p>
                              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                                {app.tutorName}
                              </h3>
                              <p className="text-xs text-[var(--text-secondary)]">
                                Chittagong Medical College
                              </p>
                              <p className="text-xs text-[var(--text-muted)]">
                                Year: {app.tutorYear} · Session: {app.tutorBatch}
                              </p>
                              {app.tutorExperience && (
                                <p className="text-xs text-[var(--text-secondary)] pt-1 line-clamp-2 whitespace-pre-line">
                                  {app.tutorExperience}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-col sm:items-end gap-2">
                            <span className="text-xs font-semibold text-[var(--text-secondary)] whitespace-nowrap">
                              {isAccepted
                                ? t.guardianDash.acceptedLabel
                                : app.status === 'declined'
                                ? t.guardianDash.declinedLabel
                                : t.guardianDash.pendingLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => setProfileAppId(app.id)}
                              className="btn-glass-3d inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{bn ? 'পূর্ণ প্রোফাইল' : 'Full Profile'}</span>
                            </button>
                          </div>
                        </div>

                        {isAccepted && !app.contactConfirmed && (
                          <div
                            className={`rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                              contactExpired
                                ? 'bg-red-500/10 text-red-800'
                                : 'bg-amber-500/10 text-amber-900'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 font-medium">
                              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              {contactExpired
                                ? bn
                                  ? '২৪ ঘন্টা শেষ — টিউশনটি পুনরায় উন্মুক্ত'
                                  : '24h expired — job re-opened'
                                : bn
                                ? `যোগাযোগ করুন: ${formatRemainingTime(remainingMs)}`
                                : `Contact within: ${formatRemainingTime(remainingMs)}`}
                            </span>
                            {!contactExpired && (
                              <button
                                type="button"
                                disabled={actionBusyId === app.id}
                                onClick={async () => {
                                  setActionBusyId(app.id);
                                  setActionError(null);
                                  try {
                                    await onConfirmContact(app);
                                  } catch (err) {
                                    setActionError(
                                      err instanceof Error
                                        ? 'Could not confirm contact.'
                                        : 'Update failed.'
                                    );
                                  } finally {
                                    setActionBusyId(null);
                                  }
                                }}
                                className="btn-glass-primary px-3.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                              >
                                {bn ? 'যোগাযোগ করেছি' : 'Mark Contacted'}
                              </button>
                            )}
                          </div>
                        )}

                        {isAccepted && app.contactConfirmed && (
                          <p className="text-xs font-semibold text-[var(--accent)]">
                            {bn ? '✓ যোগাযোগ নিশ্চিত হয়েছে' : '✓ Contact confirmed'}
                          </p>
                        )}

                        {isPending && (
                          <div
                            className={`rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                              approvalExpired
                                ? 'bg-red-500/10 text-red-800'
                                : 'bg-amber-500/10 text-amber-900'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 font-medium">
                              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              {approvalExpired
                                ? 'Approval window expired (24h) — contact option unavailable'
                                : `Approve within 24h: ${formatRemainingTime(approvalRemainingMs)}`}
                            </span>
                          </div>
                        )}

                        {hasOtherAccepted && !approvalExpired && (
                          <div className="rounded-xl px-3.5 py-2 text-xs bg-amber-500/12 text-amber-900 flex items-center gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Another tutor is already accepted for this tuition.</span>
                          </div>
                        )}

                        <div className="pt-3 border-t border-[var(--border-glass)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          {isAccepted && app.tutorPhoneShared ? (
                            <div className="flex flex-wrap items-center gap-2.5">
                              <p className="text-sm font-mono-nums font-semibold text-[var(--accent)]">
                                {t.guardianDash.tutorSharedPhone}: {app.tutorPhoneShared}
                              </p>
                              {telHref && (
                                <a
                                  href={telHref}
                                  onClick={() => {
                                    if (!app.contactConfirmed) {
                                      void onConfirmContact(app);
                                    }
                                  }}
                                  className="btn-glass-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold"
                                >
                                  <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{bn ? 'কল করুন' : 'Call'}</span>
                                </a>
                              )}
                              {waHref && (
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn-glass-3d inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-emerald-800"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                            </div>
                          ) : isAccepted ? (
                            <p className="text-xs font-medium text-[var(--accent)]">
                              Accepted — tutor mobile pending
                            </p>
                          ) : approvalExpired ? (
                            <p className="text-xs font-medium text-red-800">
                              Contact option expired after 24 hours without approval.
                            </p>
                          ) : (
                            <p className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t.guardianDash.phoneHiddenNote}</span>
                            </p>
                          )}

                          {app.status === 'pending' && !approvalExpired && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={actionBusyId === app.id}
                                onClick={() => void handleDecision(app, 'accepted')}
                                className="btn-glass-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-60 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>
                                  {actionBusyId === app.id ? '...' : t.guardianDash.acceptBtn}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyId === app.id}
                                onClick={() => void handleDecision(app, 'declined')}
                                className="btn-glass-danger inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-60 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>
                                  {actionBusyId === app.id ? '...' : t.guardianDash.declineBtn}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </section>
            </div>
          )}

          {/* TAB 3: Real-time Notifications */}
          {tab === 'notifications' && guardianSession && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  {bn ? 'নোটিফিকেশন ইনবক্স' : 'Notifications'}
                </h2>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkNotificationsRead}
                    className="btn-glass-3d px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--accent)] cursor-pointer"
                  >
                    {bn ? 'সব পড়া হয়েছে' : 'Mark all read'}
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[var(--text-secondary)]">
                  {bn ? 'কোনো নোটিফিকেশন নেই।' : 'No notifications yet.'}
                </div>
              ) : (
                notifications.map((n) => {
                  const relatedApp = applications.find((a) => a.id === n.applicationId);
                  return (
                    <article
                      key={n.id}
                      className={`glass-panel rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        !n.read ? 'ring-2 ring-[var(--accent)]/60' : ''
                      }`}
                    >
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[var(--accent)]">
                          {!n.read
                            ? bn
                              ? 'নতুন আবেদন'
                              : 'New Application'
                            : bn
                            ? 'পড়া হয়েছে'
                            : 'Read'}
                        </p>
                        <p className="text-sm font-semibold text-[var(--text-primary)]">
                          {bn
                            ? `${n.tutorName} (${n.tutorYear}) আপনার টিউশনে আবেদন করেছেন`
                            : `${n.tutorName} (${n.tutorYear}) applied to your tuition`}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)]">{n.tuitionTitle}</p>
                      </div>
                      {relatedApp && (
                        <button
                          type="button"
                          onClick={() => setProfileAppId(relatedApp.id)}
                          className="btn-glass-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer self-start sm:self-center"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{bn ? 'প্রোফাইল দেখে সিদ্ধান্ত নিন' : 'Review Profile'}</span>
                        </button>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* Focused Applicant Tutor Profile Modal */}
          {profileApp && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
              role="dialog"
              aria-modal="true"
              onClick={(e) => {
                if (e.target === e.currentTarget) setProfileAppId(null);
              }}
            >
              <div className="glass-panel-strong w-full max-w-lg rounded-3xl p-5 sm:p-7 space-y-5 relative max-h-[92dvh] overflow-y-auto overscroll-contain">
                <button
                  type="button"
                  onClick={() => setProfileAppId(null)}
                  aria-label="Close applicant profile"
                  className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="flex items-start gap-4 pr-8">
                  {profileApp.tutorPhotoUrl ? (
                    <img
                      src={profileApp.tutorPhotoUrl}
                      alt={profileApp.tutorName}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-2xl object-cover object-top shrink-0 border border-[var(--border-glass)]"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-2xl glass-subtle border border-[var(--border-glass)] flex items-center justify-center text-[var(--text-muted)] shrink-0">
                      <User className="w-9 h-9" aria-hidden="true" />
                    </div>
                  )}
                  <div className="space-y-1">
                    <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                      {profileApp.tutorName}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Chittagong Medical College
                    </p>
                  </div>
                </div>

                <div className="glass-subtle rounded-2xl p-4 space-y-2 text-xs">
                  <p>
                    <span className="font-semibold text-[var(--text-primary)]">College: </span>
                    <span className="text-[var(--text-secondary)]">
                      Chittagong Medical College
                    </span>
                  </p>
                  <p>
                    <span className="font-semibold text-[var(--text-primary)]">Year: </span>
                    <span className="text-[var(--text-secondary)]">{profileApp.tutorYear}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-[var(--text-primary)]">Session: </span>
                    <span className="text-[var(--text-secondary)]">{profileApp.tutorBatch}</span>
                  </p>
                  {profileApp.tutorExperience && (
                    <div className="pt-2 mt-2 border-t border-[var(--border-glass)] space-y-1">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Experience &amp; Tutoring Methods
                      </p>
                      <p className="text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">
                        {profileApp.tutorExperience}
                      </p>
                    </div>
                  )}
                </div>

                {profileApp.status === 'accepted' && profileApp.tutorPhoneShared ? (
                  <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold text-[var(--accent)]">
                        {t.guardianDash.tutorSharedPhone}
                      </p>
                      <p className="font-mono-nums text-base font-bold text-[var(--text-primary)]">
                        {profileApp.tutorPhoneShared}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {toTelHref(profileApp.tutorPhoneShared) && (
                        <a
                          href={toTelHref(profileApp.tutorPhoneShared)}
                          onClick={() => {
                            if (!profileApp.contactConfirmed) {
                              void onConfirmContact(profileApp);
                            }
                          }}
                          className="btn-glass-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold"
                        >
                          <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Call</span>
                        </a>
                      )}
                      {toWhatsAppHref(
                        profileApp.tutorPhoneShared,
                        `Hello ${profileApp.tutorName}, I approved your tuition application on CMC Tutors.`
                      ) && (
                        <a
                          href={toWhatsAppHref(
                            profileApp.tutorPhoneShared,
                            `Hello ${profileApp.tutorName}, I approved your tuition application on CMC Tutors.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-glass-3d inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-emerald-800"
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                    </div>
                  </div>
                ) : profileApp.status === 'accepted' ? (
                  <div className="glass-panel rounded-2xl p-4 text-xs font-medium text-[var(--accent)]">
                    Accepted — tutor mobile pending
                  </div>
                ) : profileApp.status === 'pending' && isApprovalWindowExpired(profileApp, nowMs) ? (
                  <div
                    role="alert"
                    className="rounded-2xl p-4 text-xs font-medium bg-red-50/90 border border-red-300/70 text-red-800 flex items-start gap-2"
                  >
                    <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Approval window expired (24h). Contact option for this tutor is no longer available.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {profileApp.status === 'pending' && (
                      <div className="rounded-xl px-3.5 py-2.5 text-xs bg-amber-500/12 text-amber-950 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Approve within 24h</span>
                        </span>
                        <span className="font-mono-nums font-bold">
                          {formatRemainingTime(getApprovalRemainingMs(profileApp, nowMs))}
                        </span>
                      </div>
                    )}
                    <p className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.guardianDash.phoneHiddenNote}</span>
                    </p>
                  </div>
                )}

                {profileApp.status === 'pending' && !isApprovalWindowExpired(profileApp, nowMs) && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={actionBusyId === profileApp.id}
                      onClick={() => void handleDecision(profileApp, 'accepted')}
                      className="btn-glass-primary flex-1 inline-flex items-center justify-center gap-1.5 py-3 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {actionBusyId === profileApp.id ? '...' : t.guardianDash.acceptBtn}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === profileApp.id}
                      onClick={() => void handleDecision(profileApp, 'declined')}
                      className="btn-glass-danger flex-1 inline-flex items-center justify-center gap-1.5 py-3 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {actionBusyId === profileApp.id ? '...' : t.guardianDash.declineBtn}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
