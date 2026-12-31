import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Inbox,
  List,
  Lock,
  LockOpen,
  LogOut,
  MapPin,
  Pencil,
  PhoneCall,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Trash2,
  User,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  ApplicationStatus,
  Gender,
  GenderPreference,
  GuardianTuitionRecord,
  Language,
  SiteCatalog,
  SiteContent,
  StudentGender,
  TuitionApplication,
  TuitionPost,
  TuitionPostInput,
  TuitionStatus,
  TutorDocument,
  TutorProfile,
  VerificationStatus,
} from '../types';
import { useSiteCopy } from '../i18n/SiteContentContext';
import {
  CHATTOGRAM_AREAS,
  CURRICULUMS,
  DEFAULT_SITE_CATALOG,
  DURATION_OPTIONS,
  QUICK_START_TIMES,
  STUDENT_CLASSES,
  SUBJECT_OPTIONS,
} from '../data/seed';
import {
  buildApplicationForwardText,
  buildApplicationShareUrl,
  buildAutoTuitionTitle,
  buildShortApplicationShareUrl,
  buildTuitionForwardText,
  buildTuitionShareUrl,
  formatCurrencyBDT,
  formatTime12h,
  getTuitionCode,
  normalizeBdPhone,
  normalizeCourseLabel,
  normalizeDurationOption,
  parseTimeTo24h,
  toTelHref,
  validateTuitionPostInput,
} from '../utils/rules';
import {
  buildGoogleMapsUrl,
  DetectedLocation,
  formatCoordinates,
} from '../utils/location';
import {
  AdminAccountSummary,
  ClearFirebaseTargets,
  fetchGuardianTuitionForAdmin,
  fetchTutorDocument,
} from '../lib/firestoreService';
import { ShareLinkBar } from './ShareLinkBar';
import {
  AdminEditAppModal,
  AdminEditTuitionModal,
  AdminEditTutorModal,
} from './AdminEditModals';
import { AdminContentEditor } from './AdminContentEditor';
import { AdminDataTools } from './AdminDataTools';
import { AdminForwardModal, ForwardTarget } from './AdminForwardModal';
import { DEFAULT_SITE_CONTENT } from '../i18n/SiteContentContext';
import { LocationPinPicker } from './LocationPinPicker';
import { TuitionNotesPicker } from './TuitionNotesPicker';

interface AdminPanelProps {
  lang: Language;
  isAdmin: boolean;
  tutors: TutorProfile[];
  tuitions: TuitionPost[];
  applications: TuitionApplication[];
  userLocation: DetectedLocation | null;
  locating: boolean;
  onRefreshLocation: () => Promise<DetectedLocation | null>;
  adminAuthLoading?: boolean;
  adminAuthError?: string | null;
  onClearAdminAuthError?: () => void;
  onAdminGoogleSignIn: () => Promise<void>;
  onAdminSignOut: () => Promise<void>;
  onVerifyTutor: (tutorId: string, status: VerificationStatus) => Promise<void>;
  onUpdateTutor?: (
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
  ) => Promise<void>;
  onDeleteTutor: (tutorId: string) => Promise<void>;
  onUpdateTuition?: (
    tuitionId: string,
    guardianPhoneKey: string,
    data: TuitionPostInput,
    status: TuitionStatus
  ) => Promise<void>;
  onUpdateTuitionStatus: (
    tuitionId: string,
    guardianPhoneKey: string,
    status: TuitionStatus
  ) => Promise<void>;
  onDeleteTuition: (tuitionId: string, guardianPhoneKey?: string) => Promise<void>;
  onUpdateApplication?: (
    app: TuitionApplication,
    patch: {
      status: ApplicationStatus;
      message: string;
      tutorPhoneShared: string;
      guardianPhoneShared: string;
      guardianAddressShared: string;
      contactConfirmed: boolean;
    }
  ) => Promise<void>;
  onRespondApplication?: (app: TuitionApplication, decision: 'accepted' | 'declined') => Promise<void>;
  onConfirmApplicationContact?: (app: TuitionApplication) => Promise<void>;
  onDeleteApplication?: (app: TuitionApplication) => Promise<void>;
  onRefreshData?: () => Promise<void>;
  onPostTuition: (data: TuitionPostInput) => Promise<void>;
  catalog?: SiteCatalog;
  onSaveCatalog?: (catalog: SiteCatalog) => Promise<void>;
  content?: SiteContent | null;
  onSaveContent?: (content: SiteContent) => Promise<void>;
  onPushAllConfig?: (catalog: SiteCatalog, content: SiteContent) => Promise<void>;
  accounts?: AdminAccountSummary[];
  onResetAccountPin?: (
    role: 'tutor' | 'guardian',
    phoneKey: string,
    phone: string,
    newPin: string
  ) => Promise<void>;
  onDeleteAccount?: (role: 'tutor' | 'guardian', phoneKey: string) => Promise<void>;
  onExportAllData?: () => Promise<Record<string, unknown>>;
  onClearData?: (targets: ClearFirebaseTargets) => Promise<{ deletedCount: number }>;
  smsEnabled?: boolean;
  onToggleSmsGateway?: (enabled: boolean) => Promise<void>;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  lang,
  isAdmin,
  tutors,
  tuitions,
  applications,
  userLocation,
  locating,
  onRefreshLocation,
  adminAuthLoading = false,
  adminAuthError = null,
  onClearAdminAuthError,
  onAdminGoogleSignIn,
  onAdminSignOut,
  onVerifyTutor,
  onUpdateTutor,
  onDeleteTutor,
  onUpdateTuition,
  onUpdateTuitionStatus,
  onDeleteTuition,
  onUpdateApplication,
  onRespondApplication,
  onConfirmApplicationContact,
  onDeleteApplication,
  onRefreshData,
  onPostTuition,
  catalog,
  onSaveCatalog,
  content = null,
  onSaveContent,
  onPushAllConfig,
  accounts = [],
  onResetAccountPin,
  onDeleteAccount,
  onExportAllData,
  onClearData,
  smsEnabled = true,
  onToggleSmsGateway,
}) => {
  const [smsToggleBusy, setSmsToggleBusy] = useState(false);
  const t = useSiteCopy(lang);
  const bn = lang === 'bn';
  const activeCatalog: SiteCatalog = catalog ?? DEFAULT_SITE_CATALOG;
  const [tab, setTab] = useState<
    'tutors' | 'tuitions' | 'post' | 'apps' | 'settings' | 'content' | 'data'
  >('tutors');
  const [search, setSearch] = useState('');
  const [appStatusFilter, setAppStatusFilter] = useState<'all' | ApplicationStatus>('all');
  const [inspectDoc, setInspectDoc] = useState<{ tutor: TutorProfile; doc: TutorDocument } | null>(null);
  const [inspectTuition, setInspectTuition] = useState<GuardianTuitionRecord | null>(null);
  const [editingTutor, setEditingTutor] = useState<TutorProfile | null>(null);
  const [editingTuition, setEditingTuition] = useState<GuardianTuitionRecord | null>(null);
  const [editingApp, setEditingApp] = useState<TuitionApplication | null>(null);
  const [forwardTarget, setForwardTarget] = useState<ForwardTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const openTuitionForward = async (job: TuitionPost) => {
    const code = getTuitionCode(job);
    const shareUrl = buildTuitionShareUrl(job.id, code);
    const defaultMessage = buildTuitionForwardText({
      id: job.id,
      tuitionCode: code,
      studentClass: job.studentClass,
      area: job.area,
      subjects: job.subjects,
      salary: job.salary,
      daysPerWeek: job.daysPerWeek,
    });
    let gPhone = '';
    if (job.guardianPhoneKey) {
      const rec = await fetchGuardianTuitionForAdmin(job.guardianPhoneKey, job.id).catch(() => null);
      gPhone = rec?.guardianPhone ?? '';
    }
    setForwardTarget({
      heading: `Forward #${code}`,
      defaultPhone: gPhone,
      defaultMessage,
      shareUrl,
    });
  };

  const openAppForward = async (app: TuitionApplication) => {
    const shareUrl = app.appCode
      ? buildShortApplicationShareUrl(app.appCode)
      : buildApplicationShareUrl(app.id, app.guardianPhoneKey);
    const defaultMessage = buildApplicationForwardText({
      id: app.id,
      appCode: app.appCode,
      tuitionCode: app.tuitionCode,
      guardianPhoneKey: app.guardianPhoneKey,
      tutorName: app.tutorName,
      tutorYear: app.tutorYear,
    });
    let gPhone = app.guardianPhoneShared || '';
    if (!gPhone && app.guardianPhoneKey) {
      const rec = await fetchGuardianTuitionForAdmin(app.guardianPhoneKey, app.tuitionId).catch(() => null);
      gPhone = rec?.guardianPhone ?? '';
    }
    setForwardTarget({
      heading: `Send Approval Link`,
      defaultPhone: gPhone,
      defaultMessage,
      shareUrl,
    });
  };

  const kpiCounts = useMemo(() => {
    const open = tuitions.filter((j) => j.status === 'open').length;
    const matched = tuitions.filter((j) => j.status === 'matched').length;
    const pendingApps = applications.filter((a) => a.status === 'pending').length;
    const verifiedTutors = tutors.filter(
      (x) => x.verified || x.verificationStatus === 'approved'
    ).length;
    return { open, matched, pendingApps, verifiedTutors };
  }, [tuitions, applications, tutors]);

  // Dynamic Catalog Editor state (Sessions, Areas, Subjects, Classes, Curriculums)
  const [draftCatalog, setDraftCatalog] = useState<SiteCatalog>(activeCatalog);
  const [newItemInputs, setNewItemInputs] = useState<Record<keyof Omit<SiteCatalog, 'updatedAt'>, string>>({
    sessions: '',
    areas: '',
    subjects: '',
    studentClasses: '',
    curriculums: '',
  });
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [catalogMsg, setCatalogMsg] = useState<string | null>(null);

  React.useEffect(() => {
    if (catalog) {
      setDraftCatalog(catalog);
    }
  }, [catalog]);

  // Admin post form state
  const [guardianName, setGuardianName] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentGender, setStudentGender] = useState<StudentGender>('male');
  const [studentSchool, setStudentSchool] = useState('');
  const [numberOfStudents, setNumberOfStudents] = useState(1);
  const [studentClass, setStudentClass] = useState(STUDENT_CLASSES[5]);
  const [curriculum, setCurriculum] = useState(CURRICULUMS[0]);
  const [subjects, setSubjects] = useState<string[]>(['Biology']);
  const [area, setArea] = useState(CHATTOGRAM_AREAS[0]);
  const [addressHint, setAddressHint] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [duration, setDuration] = useState<string>('1.5 Hours');
  const [preferredTime, setPreferredTime] = useState('');
  const [startDate, setStartDate] = useState('');
  const [salary, setSalary] = useState(8000);
  const [salaryNegotiable, setSalaryNegotiable] = useState(false);
  const [genderPreference, setGenderPreference] = useState<GenderPreference>('any');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [capturedLoc, setCapturedLoc] = useState<DetectedLocation | null>(userLocation);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [postMsg, setPostMsg] = useState<string | null>(null);

  const filteredTutors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tutors;
    return tutors.filter((x) =>
      `${x.name} ${x.year} ${x.batch} ${x.course} ${x.verificationStatus} ${x.subjects.join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [tutors, search]);

  const filteredTuitions = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#/, '');
    if (!q) return tuitions;
    return tuitions.filter((x) =>
      `${getTuitionCode(x)} ${x.title} ${x.area} ${x.studentClass} ${x.status} ${x.subjects.join(' ')} ${x.addressHint}`
        .toLowerCase()
        .includes(q)
    );
  }, [tuitions, search]);

  const filteredApps = useMemo(() => {
    const byStatus =
      appStatusFilter === 'all'
        ? applications
        : applications.filter((a) => a.status === appStatusFilter);
    const q = search.trim().toLowerCase().replace(/^#/, '');
    if (!q) return byStatus;
    return byStatus.filter((a) =>
      `${a.tuitionCode ?? ''} ${a.tuitionTitle} ${a.tutorName} ${a.status} ${a.tutorPhoneShared} ${a.guardianPhoneShared}`
        .toLowerCase()
        .includes(q)
    );
  }, [applications, appStatusFilter, search]);

  const handleAddCatalogItem = (field: keyof Omit<SiteCatalog, 'updatedAt'>) => {
    const raw = (newItemInputs[field] ?? '').trim().slice(0, 60);
    if (!raw) return;
    setDraftCatalog((prev) => {
      const exists = prev[field].some((v) => v.toLowerCase() === raw.toLowerCase());
      if (exists || prev[field].length >= 60) return prev;
      return { ...prev, [field]: field === 'sessions' ? [raw, ...prev[field]] : [...prev[field], raw] };
    });
    setNewItemInputs((prev) => ({ ...prev, [field]: '' }));
    setCatalogMsg(null);
  };

  const handleRemoveCatalogItem = (field: keyof Omit<SiteCatalog, 'updatedAt'>, item: string) => {
    setDraftCatalog((prev) => {
      if (prev[field].length <= 1) return prev;
      return { ...prev, [field]: prev[field].filter((v) => v !== item) };
    });
    setCatalogMsg(null);
  };

  const handleSaveCatalog = async () => {
    if (!onSaveCatalog) return;
    setCatalogBusy(true);
    setCatalogMsg(null);
    try {
      await onSaveCatalog(draftCatalog);
      setCatalogMsg(
        bn
          ? 'সব নতুন সেশন ও অপশন সফলভাবে সংরক্ষিত হয়েছে।'
          : 'All sessions and site options saved live.'
      );
    } catch (err) {
      setCatalogMsg(
        err instanceof Error
          ? err.message
          : bn
          ? 'সংরক্ষণ করা যায়নি।'
          : 'Failed to save options.'
      );
    } finally {
      setCatalogBusy(false);
    }
  };

  const handleInspectDocs = async (tutor: TutorProfile) => {
    try {
      const d = await fetchTutorDocument(tutor.uid);
      if (d) {
        setInspectDoc({ tutor, doc: d });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleInspectTuition = async (job: TuitionPost) => {
    const full = await fetchGuardianTuitionForAdmin(job.guardianPhoneKey, job.id);
    if (full) {
      setInspectTuition(full);
    } else {
      setInspectTuition({
        ...job,
        guardianPhone: '',
        fullAddress: '',
      });
    }
  };

  const handleStartEditTuition = async (job: TuitionPost) => {
    const full = await fetchGuardianTuitionForAdmin(job.guardianPhoneKey, job.id);
    if (full) {
      setEditingTuition(full);
    } else {
      setEditingTuition({
        ...job,
        guardianPhone: '',
        fullAddress: '',
      });
    }
  };

  const toggleSubject = (s: string) => {
    setSubjects((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : prev.length < 12 ? [...prev, s] : prev
    );
  };

  const handleCaptureGps = async () => {
    const loc = await onRefreshLocation();
    if (loc) {
      setCapturedLoc(loc);
      if (loc.nearestArea) setArea(loc.nearestArea);
    }
  };

  const handleAdminPostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostMsg(null);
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
      setFormErrors(validation.errors);
      return;
    }
    setFormErrors({});
    setBusy(true);
    try {
      await onPostTuition({
        title: buildAutoTuitionTitle(studentClass, subjects, area),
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
        guardianPhone: normalizeBdPhone(guardianPhone),
        fullAddress: fullAddress || addressHint,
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
      });
      setGuardianName('');
      setStudentName('');
      setStudentSchool('');
      setAddressHint('');
      setFullAddress('');
      setPreferredTime('');
      setStartDate('');
      setNotes('');
      setPostMsg(t.guardianDash.postedSuccess);
      setTab('tuitions');
    } catch (err) {
      setFormErrors({ submit: err instanceof Error ? err.message : 'Failed to post tuition.' });
    } finally {
      setBusy(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="glass-panel-strong rounded-3xl p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl btn-glass-3d text-[var(--accent)] flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
              {t.admin.lockedTitle}
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {t.admin.lockedDesc}
            </p>
          </div>
          {adminAuthError && (
            <div
              role="alert"
              className="text-left text-xs sm:text-sm text-red-900 bg-red-50/90 border border-red-300/70 rounded-2xl px-4 py-3 flex items-start justify-between gap-2 leading-relaxed break-words"
            >
              <span className="min-w-0">{adminAuthError}</span>
              {onClearAdminAuthError && (
                <button
                  type="button"
                  onClick={onClearAdminAuthError}
                  aria-label="Dismiss error"
                  className="shrink-0 text-red-800 hover:text-red-950 cursor-pointer mt-0.5"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            disabled={adminAuthLoading}
            onClick={() => void onAdminGoogleSignIn()}
            className="btn-glass-primary px-6 py-3 rounded-2xl text-sm font-medium cursor-pointer disabled:opacity-60"
          >
            {adminAuthLoading
              ? bn
                ? 'লগইন হচ্ছে...'
                : 'Signing in...'
              : bn
              ? 'Google দিয়ে অ্যাডমিন লগইন'
              : 'Admin Sign In with Google'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-2.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-display text-lg sm:text-2xl font-bold text-[var(--text-primary)] truncate">
          Admin
        </h1>
        <div className="flex items-center gap-1.5 shrink-0">
          {onRefreshData && (
            <button
              type="button"
              disabled={refreshing}
              title="Refresh data"
              aria-label="Refresh data"
              onClick={() => {
                setRefreshing(true);
                void onRefreshData()
                  .then(() => setCatalogMsg('Refreshed'))
                  .catch((err) => setCatalogMsg(err instanceof Error ? err.message : 'Refresh failed'))
                  .finally(() => setRefreshing(false));
              }}
              className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          )}
          {onPushAllConfig && (
            <button
              type="button"
              disabled={catalogBusy}
              title="Push all config to Firebase"
              aria-label="Push all config to Firebase"
              onClick={() => {
                setCatalogBusy(true);
                void onPushAllConfig(draftCatalog, content ?? DEFAULT_SITE_CONTENT)
                  .then(() => setCatalogMsg('Pushed to Firebase'))
                  .catch((err) => setCatalogMsg(err instanceof Error ? err.message : 'Push failed'))
                  .finally(() => setCatalogBusy(false));
              }}
              className="btn-glass-primary w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer disabled:opacity-50"
            >
              <CloudUpload className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {onExportAllData && (
            <button
              type="button"
              title="Export JSON backup"
              aria-label="Export JSON backup"
              onClick={() => {
                void onExportAllData()
                  .then((payload) => {
                    const blob = new Blob([JSON.stringify(payload, null, 2)], {
                      type: 'application/json',
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `cmctutors-backup-${new Date().toISOString().slice(0, 10)}.json`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    setCatalogMsg('Backup exported');
                  })
                  .catch((err) => setCatalogMsg(err instanceof Error ? err.message : 'Export failed'));
              }}
              className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            title="Sign out"
            aria-label="Sign out"
            onClick={() => void onAdminSignOut()}
            className="btn-glass-danger w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {adminAuthError && (
        <div
          role="alert"
          className="text-xs sm:text-sm text-red-900 bg-red-50/90 border border-red-300/70 rounded-2xl px-3.5 py-2.5 flex items-start justify-between gap-2 leading-relaxed break-words"
        >
          <span className="min-w-0">{adminAuthError}</span>
          {onClearAdminAuthError && (
            <button
              type="button"
              onClick={onClearAdminAuthError}
              title="Dismiss"
              aria-label="Dismiss error"
              className="shrink-0 text-red-800 hover:text-red-950 cursor-pointer mt-0.5"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Compact KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { label: 'Open', value: kpiCounts.open, accent: 'text-[var(--accent)]' },
          { label: 'Matched', value: kpiCounts.matched, accent: 'text-emerald-700' },
          { label: 'Pending Apps', value: kpiCounts.pendingApps, accent: 'text-amber-700' },
          { label: 'Verified Tutors', value: kpiCounts.verifiedTutors, accent: 'text-[var(--text-primary)]' },
        ].map((item) => (
          <div key={item.label} className="glass-subtle rounded-2xl px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">{item.label}</p>
            <p className={`font-mono-nums text-lg font-bold ${item.accent}`}>{item.value}</p>
          </div>
        ))}
      </div>

      {/* Icon-only shortcut navigation dock */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 rounded-2xl glass-subtle overflow-x-auto max-w-full">
          {(
            [
              { id: 'tutors', label: 'Tutors', count: tutors.length, Icon: Users },
              { id: 'tuitions', label: 'Tuitions', count: tuitions.length, Icon: BookOpen },
              { id: 'post', label: 'Post Tuition', count: null, Icon: Plus },
              { id: 'apps', label: 'Applications', count: applications.length, Icon: Inbox },
              { id: 'settings', label: 'Options', count: null, Icon: Settings },
              { id: 'content', label: 'Site Text', count: null, Icon: FileText },
              { id: 'data', label: 'Data & Accounts', count: accounts.length, Icon: Database },
            ] as const
          ).map(({ id, label, count, Icon }) => (
            <button
              key={id}
              type="button"
              title={count !== null ? `${label} (${count})` : label}
              aria-label={count !== null ? `${label} (${count})` : label}
              onClick={() => setTab(id)}
              className={`relative w-10 h-10 shrink-0 rounded-xl inline-flex items-center justify-center cursor-pointer ${
                tab === id
                  ? 'btn-glass-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              {count !== null && count > 0 && (
                <span
                  className={`absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono-nums font-bold inline-flex items-center justify-center leading-none ${
                    tab === id
                      ? 'bg-white text-[var(--accent)]'
                      : 'bg-[var(--accent)] text-white'
                  }`}
                >
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </button>
          ))}
        </div>

        {(tab === 'tutors' || tab === 'tuitions' || tab === 'apps') && (
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            {tab === 'apps' && (
              <div className="inline-flex items-center gap-1 p-1 rounded-xl glass-subtle shrink-0">
                {(
                  [
                    { id: 'all', label: 'All apps', Icon: List },
                    { id: 'pending', label: 'Pending', Icon: Clock },
                    { id: 'accepted', label: 'Accepted', Icon: CheckCircle2 },
                    { id: 'declined', label: 'Declined', Icon: XCircle },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    title={label}
                    aria-label={label}
                    onClick={() => setAppStatusFilter(id)}
                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                      appStatusFilter === id
                        ? 'btn-glass-primary'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            <div className="relative flex-1 sm:w-52">
              <Search
                className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="w-full h-9 pl-8 pr-3 rounded-xl text-xs sm:text-sm glass-subtle text-[var(--text-primary)]"
              />
            </div>
          </div>
        )}
      </div>

      {postMsg && (
        <div className="glass-panel rounded-xl px-4 py-2.5 text-xs sm:text-sm text-[var(--accent)] font-medium">
          {postMsg}
        </div>
      )}

      {catalogMsg && tab !== 'settings' && (
        <div className="glass-panel rounded-xl px-4 py-2.5 text-xs sm:text-sm text-[var(--accent)] font-medium">
          {catalogMsg}
        </div>
      )}

      {tab === 'tutors' && (
        <div className="space-y-3">
          {filteredTutors.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[var(--text-secondary)]">
              {t.admin.noPending}
            </div>
          ) : (
            filteredTutors.map((tutor) => (
              <article
                key={tutor.uid}
                className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4">
                  {tutor.photoUrl ? (
                    <img
                      src={tutor.photoUrl}
                      alt={tutor.name}
                      className="w-14 h-14 rounded-xl object-cover object-top shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl glass-subtle border border-[var(--border-glass)] flex items-center justify-center text-[var(--text-muted)] shrink-0">
                      <User className="w-6 h-6" aria-hidden="true" />
                    </div>
                  )}
                  <div className="space-y-0.5">
                    <h2 className="font-display font-semibold text-[var(--text-primary)]">
                      {tutor.name}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {tutor.year} · {tutor.batch} · {tutor.course} · {tutor.verificationStatus}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {tutor.hasDocuments ? (bn ? 'ডকুমেন্ট আপলোডকৃত' : 'Docs uploaded') : bn ? 'ডকুমেন্ট নেই' : 'No docs'}
                      {tutor.locationNearestArea ? ` · ${tutor.locationNearestArea}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {tutor.hasDocuments && (
                    <button
                      type="button"
                      title={t.admin.viewDocs}
                      aria-label={t.admin.viewDocs}
                      onClick={() => void handleInspectDocs(tutor)}
                      className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                    >
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    title={t.admin.approve}
                    aria-label={t.admin.approve}
                    onClick={() => void onVerifyTutor(tutor.uid, 'approved')}
                    className={`w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer ${
                      tutor.verificationStatus === 'approved'
                        ? 'btn-glass-primary opacity-100'
                        : 'btn-glass-3d text-emerald-700'
                    }`}
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    title={t.admin.reject}
                    aria-label={t.admin.reject}
                    onClick={() => void onVerifyTutor(tutor.uid, 'rejected')}
                    className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                  {onUpdateTutor && (
                    <button
                      type="button"
                      title="Edit tutor"
                      aria-label="Edit tutor"
                      onClick={() => setEditingTutor(tutor)}
                      className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    title={t.admin.delete}
                    aria-label={t.admin.delete}
                    onClick={() => void onDeleteTutor(tutor.uid)}
                    className="btn-glass-danger w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {tab === 'tuitions' && (
        <div className="space-y-2.5">
          {filteredTuitions.map((job) => (
            <article
              key={job.id}
              className="glass-panel rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5 min-w-0">
                <p className="font-mono-nums text-[11px] font-medium text-[var(--accent)]">
                  #{getTuitionCode(job)} · {job.status}
                </p>
                <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] break-words">
                  {job.studentClass} · {job.curriculum} — {job.area}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {job.subjects.join(', ')} · {formatCurrencyBDT(job.salary, lang)}
                </p>
                {job.preferredTime && (
                  <p className="text-xs text-[var(--text-muted)]">{job.preferredTime}</p>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  title="Forward link"
                  aria-label="Forward link"
                  onClick={() => void openTuitionForward(job)}
                  className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl text-[var(--accent)] cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Full data"
                  aria-label="Full data"
                  onClick={() => void handleInspectTuition(job)}
                  className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                >
                  <Eye className="w-4 h-4" aria-hidden="true" />
                </button>
                {onUpdateTuition && (
                  <button
                    type="button"
                    title="Edit tuition"
                    aria-label="Edit tuition"
                    onClick={() => void handleStartEditTuition(job)}
                    className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  title={job.status === 'closed' ? 'Re-open tuition' : 'Close tuition'}
                  aria-label={job.status === 'closed' ? 'Re-open tuition' : 'Close tuition'}
                  onClick={() =>
                    void onUpdateTuitionStatus(
                      job.id,
                      job.guardianPhoneKey,
                      job.status === 'closed' ? 'open' : 'closed'
                    )
                  }
                  className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                >
                  {job.status === 'closed' ? (
                    <LockOpen className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  title={t.admin.delete}
                  aria-label={t.admin.delete}
                  onClick={() => void onDeleteTuition(job.id, job.guardianPhoneKey)}
                  className="btn-glass-danger w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {tab === 'post' && (
        <form onSubmit={handleAdminPostSubmit} className="glass-panel rounded-3xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {t.admin.tabPostTuition}
            </h2>
          </div>

          <LocationPinPicker
            area={area}
            value={capturedLoc}
            onChange={setCapturedLoc}
            onCaptureGps={handleCaptureGps}
            locating={locating}
            label="Pin Tuition Location on Map"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="adm-gname" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'গার্ডিয়ানের নাম' : 'Guardian Name'}
              </label>
              <input
                id="adm-gname"
                type="text"
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-phone" className="text-sm font-medium text-[var(--text-primary)]">
                {t.guardianDash.guardianPhone} *
              </label>
              <input
                id="adm-phone"
                type="tel"
                value={guardianPhone}
                onChange={(e) => setGuardianPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
              />
              {formErrors.guardianPhone && <p className="text-xs text-red-600">{formErrors.guardianPhone}</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-sname" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'শিক্ষার্থীর নাম' : 'Student Name'}
              </label>
              <input
                id="adm-sname"
                type="text"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-school" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'স্কুল / কলেজ' : 'School / College'}
              </label>
              <input
                id="adm-school"
                type="text"
                value={studentSchool}
                onChange={(e) => setStudentSchool(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-sgender" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'শিক্ষার্থী' : 'Student Gender'}
              </label>
              <select
                id="adm-sgender"
                value={studentGender}
                onChange={(e) => setStudentGender(e.target.value as StudentGender)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              >
                <option value="male">{bn ? 'পুরুষ (Male)' : 'Male'}</option>
                <option value="female">{bn ? 'মহিলা (Female)' : 'Female'}</option>
                <option value="other">{bn ? 'উভয় (Both)' : 'Both'}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-scount" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'শিক্ষার্থীর সংখ্যা' : 'No. of Students'}
              </label>
              <input
                id="adm-scount"
                type="number"
                min={1}
                max={10}
                value={numberOfStudents}
                onChange={(e) => setNumberOfStudents(Number(e.target.value))}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-class" className="text-sm font-medium text-[var(--text-primary)]">
                {t.guardianDash.studentClass} *
              </label>
              <select
                id="adm-class"
                value={studentClass}
                onChange={(e) => setStudentClass(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              >
                {(catalog?.studentClasses ?? STUDENT_CLASSES).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-curr" className="text-sm font-medium text-[var(--text-primary)]">
                {t.guardianDash.curriculum} *
              </label>
              <select
                id="adm-curr"
                value={curriculum}
                onChange={(e) => setCurriculum(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              >
                {(catalog?.curriculums ?? CURRICULUMS).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-area" className="text-sm font-medium text-[var(--text-primary)]">
                {t.guardianDash.area} *
              </label>
              <select
                id="adm-area"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              >
                {(catalog?.areas ?? CHATTOGRAM_AREAS).map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-salary" className="text-sm font-medium text-[var(--text-primary)]">
                {t.guardianDash.salary} *
              </label>
              <input
                id="adm-salary"
                type="number"
                value={salary}
                onChange={(e) => setSalary(Number(e.target.value))}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
              />
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={salaryNegotiable}
                  onChange={(e) => setSalaryNegotiable(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>{bn ? 'আলোচনাসাপেক্ষ' : 'Negotiable'}</span>
              </label>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-days" className="text-sm font-medium text-[var(--text-primary)]">
                {t.guardianDash.daysPerWeek} *
              </label>
              <input
                id="adm-days"
                type="number"
                min={1}
                max={7}
                value={daysPerWeek}
                onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-gender" className="text-sm font-medium text-[var(--text-primary)]">
                {t.guardianDash.genderPref}
              </label>
              <select
                id="adm-gender"
                value={genderPreference}
                onChange={(e) => setGenderPreference(e.target.value as GenderPreference)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              >
                <option value="any">{t.tuitionBoard.allGenders}</option>
                <option value="male">{t.tuitionBoard.maleOnly}</option>
                <option value="female">{t.tuitionBoard.femaleOnly}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-duration" className="text-sm font-medium text-[var(--text-primary)]">
                {t.guardianDash.duration}
              </label>
              <select
                id="adm-duration"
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
              <label htmlFor="adm-time" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'শুরুর সময়' : 'Start Time'}
              </label>
              <input
                id="adm-time"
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
              <label htmlFor="adm-start" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'শুরুর তারিখ' : 'Start Date'}
              </label>
              <input
                id="adm-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-hint" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'লোকেশন / ঠিকানা' : 'Location / Full Address'}
              </label>
              <input
                id="adm-hint"
                type="text"
                value={addressHint}
                onChange={(e) => setAddressHint(e.target.value)}
                placeholder="e.g. South Nala Para, Near Sorif Masjid"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="adm-fulladdr" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'পূর্ণ ঠিকানা (গোপন)' : 'Internal Full Address (Private)'}
              </label>
              <input
                id="adm-fulladdr"
                type="text"
                value={fullAddress}
                onChange={(e) => setFullAddress(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(catalog?.subjects ?? SUBJECT_OPTIONS).map((subj) => {
              const active = subjects.includes(subj);
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => toggleSubject(subj)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    active ? 'btn-glass-primary' : 'btn-glass-3d text-[var(--text-secondary)]'
                  }`}
                >
                  {subj}
                </button>
              );
            })}
          </div>

          <TuitionNotesPicker value={notes} onChange={setNotes} />

          {formErrors.submit && <p className="text-xs text-red-700">{formErrors.submit}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              title={t.guardianDash.submitPost}
              aria-label={t.guardianDash.submitPost}
              className="btn-glass-primary w-11 h-11 inline-flex items-center justify-center rounded-2xl cursor-pointer disabled:opacity-60"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      )}

      {tab === 'apps' && (
        <div className="space-y-2.5">
          {filteredApps.length === 0 ? (
            <div className="glass-panel rounded-2xl p-6 text-center text-sm text-[var(--text-secondary)]">
              No applications
            </div>
          ) : (
            filteredApps.map((app) => (
              <article
                key={app.id}
                className="glass-panel rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="text-[11px] text-[var(--accent)] font-medium">
                    {app.tuitionCode ? <span className="font-mono-nums">#{app.tuitionCode} · </span> : null}
                    {app.tuitionTitle}
                  </p>
                  <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)]">
                    {app.tutorName} ({app.tutorYear} · {app.tutorBatch} · {normalizeCourseLabel(app.tutorCourse) || 'MBBS'}
                    {app.tutorGender ? ` · ${app.tutorGender}` : ''})
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] break-words">
                    {app.status}
                    {app.contactConfirmed ? ' · Contacted' : ''} · T:{' '}
                    {app.tutorPhoneShared || '—'} · G: {app.guardianPhoneShared || '—'}
                  </p>
                  {app.guardianNameShared && (
                    <p className="text-xs text-[var(--text-muted)] break-words">
                      {app.guardianNameShared} · {app.guardianAddressShared}
                    </p>
                  )}
                  {app.message && (
                    <p className="text-xs text-[var(--text-secondary)] pt-0.5 break-words">
                      “{app.message}”
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    title="Forward approval link"
                    aria-label="Forward approval link"
                    onClick={() => void openAppForward(app)}
                    className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl text-[var(--accent)] cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  {onRespondApplication && app.status !== 'accepted' && (
                    <button
                      type="button"
                      title="Accept application"
                      aria-label="Accept application"
                      onClick={() => void onRespondApplication(app, 'accepted')}
                      className="btn-glass-primary w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                  {onRespondApplication && app.status !== 'declined' && (
                    <button
                      type="button"
                      title="Decline application"
                      aria-label="Decline application"
                      onClick={() => void onRespondApplication(app, 'declined')}
                      className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                  {onConfirmApplicationContact && app.status === 'accepted' && !app.contactConfirmed && (
                    <button
                      type="button"
                      title="Mark contacted"
                      aria-label="Mark contacted"
                      onClick={() => void onConfirmApplicationContact(app)}
                      className="btn-glass-primary w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                    >
                      <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {onUpdateApplication && (
                    <button
                      type="button"
                      title="Edit application"
                      aria-label="Edit application"
                      onClick={() => setEditingApp(app)}
                      className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {onDeleteApplication && (
                    <button
                      type="button"
                      title={t.admin.delete}
                      aria-label={t.admin.delete}
                      onClick={() => void onDeleteApplication(app)}
                      className="btn-glass-danger w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {tab === 'settings' && (
        <section className="glass-panel rounded-3xl p-4 sm:p-6 space-y-5">
          {/* SMS Gateway ON/OFF Toggle */}
          <div className="glass-subtle rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border border-[var(--line-soft)]">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
                <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)]">
                  SMS Gateway
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    smsEnabled
                      ? 'bg-emerald-500/15 text-emerald-700'
                      : 'bg-rose-500/15 text-rose-700'
                  }`}
                >
                  {smsEnabled ? 'ON' : 'OFF'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {smsEnabled
                  ? 'Active — OTP verification, apply alerts & acceptance SMS are enabled.'
                  : 'Paused — All outgoing SMS are stopped & registration OTP is skipped.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={smsEnabled}
              aria-label="Toggle SMS Gateway"
              disabled={smsToggleBusy || !onToggleSmsGateway}
              onClick={async () => {
                if (!onToggleSmsGateway) return;
                setSmsToggleBusy(true);
                try {
                  await onToggleSmsGateway(!smsEnabled);
                } finally {
                  setSmsToggleBusy(false);
                }
              }}
              className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-60 ${
                smsEnabled
                  ? 'border-[var(--accent)] bg-[var(--accent)]'
                  : 'border-[var(--line-soft)] bg-slate-300/80'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                  smsEnabled ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Options
              </h2>
            </div>
            <button
              type="button"
              disabled={catalogBusy || !onSaveCatalog}
              title="Save options"
              aria-label="Save options"
              onClick={() => void handleSaveCatalog()}
              className="btn-glass-primary w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {catalogMsg && (
            <div className="glass-subtle rounded-xl px-3.5 py-2 text-xs text-[var(--accent)] font-medium">
              {catalogMsg}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(
              [
                { key: 'sessions', label: 'Sessions', placeholder: '2026-27' },
                { key: 'areas', label: 'Areas', placeholder: 'Bahaddarhat' },
                { key: 'subjects', label: 'Subjects', placeholder: 'Statistics' },
                { key: 'studentClasses', label: 'Classes', placeholder: 'Class 5' },
                { key: 'curriculums', label: 'Curriculums', placeholder: 'IB Diploma' },
              ] as const
            ).map((section) => (
              <div key={section.key} className="glass-subtle rounded-2xl p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-[var(--text-primary)]">{section.label}</p>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newItemInputs[section.key]}
                    onChange={(e) =>
                      setNewItemInputs((prev) => ({ ...prev, [section.key]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCatalogItem(section.key);
                      }
                    }}
                    placeholder={section.placeholder}
                    maxLength={60}
                    className="flex-1 min-w-0 h-9 px-3 rounded-xl text-xs sm:text-sm glass-panel text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    title={`Add to ${section.label}`}
                    aria-label={`Add to ${section.label}`}
                    onClick={() => handleAddCatalogItem(section.key)}
                    className="btn-glass-primary w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {draftCatalog[section.key].map((item) => (
                    <span
                      key={item}
                      className="glass-panel rounded-lg pl-2.5 pr-1.5 py-1 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]"
                    >
                      <span>{item}</span>
                      <button
                        type="button"
                        disabled={draftCatalog[section.key].length <= 1}
                        onClick={() => handleRemoveCatalogItem(section.key, item)}
                        aria-label={`Remove ${item}`}
                        className="text-[var(--text-muted)] hover:text-red-700 cursor-pointer disabled:opacity-30"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'content' && onSaveContent && onPushAllConfig && (
        <AdminContentEditor
          lang={lang}
          catalog={draftCatalog}
          content={content}
          onSaveContent={onSaveContent}
          onPushAll={onPushAllConfig}
        />
      )}

      {tab === 'data' &&
        onPushAllConfig &&
        onResetAccountPin &&
        onDeleteAccount &&
        onExportAllData &&
        onClearData && (
          <AdminDataTools
            lang={lang}
            accounts={accounts}
            catalog={draftCatalog}
            content={content}
            defaultContent={DEFAULT_SITE_CONTENT}
            onResetAccountPin={onResetAccountPin}
            onDeleteAccount={onDeleteAccount}
            onPushAllConfig={onPushAllConfig}
            onExportAllData={onExportAllData}
            onClearData={onClearData}
          />
        )}

      {/* Admin Full Tuition Data Modal */}
      {inspectTuition && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectTuition(null);
          }}
        >
          <div className="glass-panel-strong w-full max-w-xl rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain">
            <button
              type="button"
              onClick={() => setInspectTuition(null)}
              aria-label="Close tuition detail"
              className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pr-9">
              <p className="text-xs font-medium text-[var(--accent)]">
                <span className="font-mono-nums">#{getTuitionCode(inspectTuition)}</span> ·{' '}
                {inspectTuition.status.toUpperCase()} · {inspectTuition.area}
              </p>
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                {inspectTuition.studentClass} · {inspectTuition.curriculum}
              </h2>
            </div>

            <ShareLinkBar
              url={buildTuitionShareUrl(inspectTuition.id, getTuitionCode(inspectTuition))}
              lang={lang}
              label={`${bn ? 'শেয়ার লিংক' : 'Short link'} (#${getTuitionCode(inspectTuition)})`}
            />

            <div className="glass-subtle rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <p><strong>Guardian:</strong> {inspectTuition.guardianName || '—'}</p>
              <p>
                <strong>Phone:</strong>{' '}
                {inspectTuition.guardianPhone ? (
                  <a
                    href={toTelHref(inspectTuition.guardianPhone)}
                    className="font-mono-nums text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                  >
                    <PhoneCall className="w-3 h-3" aria-hidden="true" />
                    {inspectTuition.guardianPhone}
                  </a>
                ) : '—'}
              </p>
              <p>
                <strong>Student:</strong> {inspectTuition.studentName || '—'} (
                {inspectTuition.studentGender === 'male'
                  ? 'Male'
                  : inspectTuition.studentGender === 'female'
                  ? 'Female'
                  : inspectTuition.studentGender === 'other'
                  ? 'Both'
                  : '—'}
                )
              </p>
              <p><strong>Students #:</strong> {inspectTuition.numberOfStudents ?? 1}</p>
              <p><strong>School:</strong> {inspectTuition.studentSchool || '—'}</p>
              <p><strong>Subjects:</strong> {inspectTuition.subjects.join(', ')}</p>
              <p><strong>Schedule:</strong> {inspectTuition.daysPerWeek} d/wk · {inspectTuition.duration}</p>
              <p><strong>Time:</strong> {inspectTuition.preferredTime || '—'}</p>
              <p><strong>Start:</strong> {inspectTuition.startDate || '—'}</p>
              <p>
                <strong>Salary:</strong> {formatCurrencyBDT(inspectTuition.salary, lang)}
                {inspectTuition.salaryNegotiable ? ' (Neg.)' : ''}
              </p>
              <p className="sm:col-span-2"><strong>Address:</strong> {inspectTuition.addressHint || '—'}</p>
              <p className="sm:col-span-2"><strong>Full Address:</strong> {inspectTuition.fullAddress || '—'}</p>
              {typeof inspectTuition.locationLat === 'number' && typeof inspectTuition.locationLng === 'number' && (
                <p className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1">
                  <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                  <span className="font-mono-nums">
                    {formatCoordinates(inspectTuition.locationLat, inspectTuition.locationLng)}
                    {inspectTuition.locationAccuracy ? ` (±${inspectTuition.locationAccuracy}m)` : ''}
                  </span>
                  <a
                    href={buildGoogleMapsUrl(inspectTuition.locationLat, inspectTuition.locationLng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
                  >
                    Open Maps <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </p>
              )}
              {inspectTuition.notes && (
                <p className="sm:col-span-2 pt-2 border-t border-[var(--border-glass)]">
                  <strong>Notes:</strong> {inspectTuition.notes}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {inspectDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectDoc(null);
          }}
        >
          <div className="glass-panel-strong w-full max-w-2xl rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain">
            <button
              type="button"
              onClick={() => setInspectDoc(null)}
              aria-label="Close document preview"
              className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
              {t.admin.docsModalTitle} — {inspectDoc.tutor.name}
            </h2>
            <p className="text-sm font-mono-nums text-[var(--text-secondary)]">
              Phone: {inspectDoc.doc.phone} · Birth Year: {inspectDoc.doc.birthYear}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">Student ID Card or Any Proof</p>
                {inspectDoc.doc.studentIdImage ? (
                  <img
                    src={inspectDoc.doc.studentIdImage}
                    alt="Student ID Card or Any Proof"
                    className="w-full rounded-xl border border-[var(--border-glass)]"
                  />
                ) : (
                  <div className="glass-subtle rounded-xl border border-[var(--border-glass)] h-36 flex items-center justify-center text-xs text-[var(--text-muted)]">
                    Not uploaded
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">NID or Birth Certificate</p>
                {inspectDoc.doc.nidImage ? (
                  <img
                    src={inspectDoc.doc.nidImage}
                    alt="NID or Birth Certificate"
                    className="w-full rounded-xl border border-[var(--border-glass)]"
                  />
                ) : (
                  <div className="glass-subtle rounded-xl border border-[var(--border-glass)] h-36 flex items-center justify-center text-xs text-[var(--text-muted)]">
                    Not uploaded
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {editingTutor && onUpdateTutor && (
        <AdminEditTutorModal
          lang={lang}
          tutor={editingTutor}
          catalog={activeCatalog}
          onClose={() => setEditingTutor(null)}
          onSave={onUpdateTutor}
        />
      )}

      {editingTuition && onUpdateTuition && (
        <AdminEditTuitionModal
          lang={lang}
          tuition={editingTuition}
          catalog={activeCatalog}
          onClose={() => setEditingTuition(null)}
          onSave={onUpdateTuition}
        />
      )}

      {editingApp && onUpdateApplication && (
        <AdminEditAppModal
          lang={lang}
          application={editingApp}
          onClose={() => setEditingApp(null)}
          onSave={onUpdateApplication}
        />
      )}

      <AdminForwardModal
        target={forwardTarget}
        onClose={() => setForwardTarget(null)}
      />
    </div>
  );
};
