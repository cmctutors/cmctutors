import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CloudUpload,
  Crosshair,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Inbox,
  LogOut,
  MapPin,
  Pencil,
  PhoneCall,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  Users,
  X,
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
  STUDENT_CLASSES,
  SUBJECT_OPTIONS,
} from '../data/seed';
import {
  buildAutoTuitionTitle,
  buildTuitionShareUrl,
  formatCurrencyBDT,
  getTuitionCode,
  normalizeBdPhone,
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
import { DEFAULT_SITE_CONTENT } from '../i18n/SiteContentContext';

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
  onDeleteApplication?: (app: TuitionApplication) => Promise<void>;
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
  onDeleteApplication,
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
}) => {
  const t = useSiteCopy(lang);
  const bn = lang === 'bn';
  const activeCatalog: SiteCatalog = catalog ?? DEFAULT_SITE_CATALOG;
  const [tab, setTab] = useState<
    'tutors' | 'tuitions' | 'post' | 'apps' | 'settings' | 'content' | 'data'
  >('tutors');
  const [search, setSearch] = useState('');
  const [inspectDoc, setInspectDoc] = useState<{ tutor: TutorProfile; doc: TutorDocument } | null>(null);
  const [inspectTuition, setInspectTuition] = useState<GuardianTuitionRecord | null>(null);
  const [editingTutor, setEditingTutor] = useState<TutorProfile | null>(null);
  const [editingTuition, setEditingTuition] = useState<GuardianTuitionRecord | null>(null);
  const [editingApp, setEditingApp] = useState<TuitionApplication | null>(null);
  const [busy, setBusy] = useState(false);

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
  const [duration, setDuration] = useState('1.5 hours');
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
        duration,
        salary: Number(salary),
        genderPreference,
        notes,
        guardianPhone: normalizeBdPhone(guardianPhone),
        fullAddress: fullAddress || addressHint,
        guardianName,
        studentName,
        studentGender,
        studentSchool,
        preferredTime,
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
    <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
          Admin
        </h1>
        <div className="flex flex-wrap items-center gap-1.5">
          {onPushAllConfig && (
            <button
              type="button"
              disabled={catalogBusy}
              onClick={() => {
                setCatalogBusy(true);
                void onPushAllConfig(draftCatalog, content ?? DEFAULT_SITE_CONTENT)
                  .then(() => setCatalogMsg('Pushed to Firebase'))
                  .catch((err) => setCatalogMsg(err instanceof Error ? err.message : 'Push failed'))
                  .finally(() => setCatalogBusy(false));
              }}
              className="btn-glass-primary h-8 inline-flex items-center gap-1 px-3 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Push All</span>
            </button>
          )}
          {onExportAllData && (
            <button
              type="button"
              onClick={() => {
                void onExportAllData().then((payload) => {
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
                });
              }}
              className="btn-glass-3d h-8 inline-flex items-center gap-1 px-3 rounded-xl text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void onAdminSignOut()}
            className="btn-glass-3d h-8 inline-flex items-center gap-1 px-3 rounded-xl text-xs font-medium cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {adminAuthError && (
        <div
          role="alert"
          className="text-xs sm:text-sm text-red-900 bg-red-50/90 border border-red-300/70 rounded-2xl px-4 py-3 flex items-start justify-between gap-2 leading-relaxed break-words"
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

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-2xl glass-subtle">
          {(
            [
              { id: 'tutors', label: `Tutors (${tutors.length})`, Icon: Users },
              { id: 'tuitions', label: `Tuitions (${tuitions.length})`, Icon: BookOpen },
              { id: 'post', label: 'Post', Icon: Plus },
              { id: 'apps', label: `Apps (${applications.length})`, Icon: Inbox },
              { id: 'settings', label: 'Options', Icon: Settings },
              { id: 'content', label: 'Text', Icon: FileText },
              { id: 'data', label: `Data (${accounts.length})`, Icon: Database },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-9 px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                tab === id
                  ? 'btn-glass-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {(tab === 'tutors' || tab === 'tuitions') && (
          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bn ? 'খুঁজুন...' : 'Filter...'}
              className="w-full h-10 pl-9 pr-3 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
            />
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
                  <img
                    src={tutor.photoUrl}
                    alt={tutor.name}
                    className="w-14 h-14 rounded-xl object-cover object-top shrink-0"
                  />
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

                <div className="flex flex-wrap items-center gap-2">
                  {tutor.hasDocuments && (
                    <button
                      type="button"
                      onClick={() => handleInspectDocs(tutor)}
                      className="btn-glass-3d inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.admin.viewDocs}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onVerifyTutor(tutor.uid, 'approved')}
                    className="btn-glass-primary inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.admin.approve}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onVerifyTutor(tutor.uid, 'rejected')}
                    className="btn-glass-3d inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.admin.reject}</span>
                  </button>
                  {onUpdateTutor && (
                    <button
                      type="button"
                      onClick={() => setEditingTutor(tutor)}
                      className="btn-glass-3d inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{bn ? 'এডিট' : 'Edit'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteTutor(tutor.uid)}
                    className="btn-glass-danger inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.admin.delete}</span>
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {tab === 'tuitions' && (
        <div className="space-y-3">
          {filteredTuitions.map((job) => (
            <article
              key={job.id}
              className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-0.5 min-w-0">
                <p className="font-mono-nums text-[11px] font-medium text-[var(--accent)]">
                  #{getTuitionCode(job)} · {job.status}
                </p>
                <h2 className="font-display font-semibold text-[var(--text-primary)] break-words">
                  {job.studentClass} · {job.curriculum} — {job.area}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {job.subjects.join(', ')} · {formatCurrencyBDT(job.salary, lang)}
                </p>
                {job.preferredTime && (
                  <p className="text-xs text-[var(--text-muted)]">{job.preferredTime}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleInspectTuition(job)}
                  className="btn-glass-3d inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{bn ? 'পূর্ণ তথ্য' : 'Full Data'}</span>
                </button>
                {onUpdateTuition && (
                  <button
                    type="button"
                    onClick={() => void handleStartEditTuition(job)}
                    className="btn-glass-3d inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{bn ? 'এডিট' : 'Edit'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void onUpdateTuitionStatus(
                      job.id,
                      job.guardianPhoneKey,
                      job.status === 'closed' ? 'open' : 'closed'
                    )
                  }
                  className="btn-glass-3d px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  {job.status === 'closed'
                    ? bn
                      ? 'চালু'
                      : 'Re-open'
                    : bn
                    ? 'বন্ধ'
                    : 'Close'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteTuition(job.id, job.guardianPhoneKey)}
                  className="btn-glass-danger inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.admin.delete}</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {tab === 'post' && (
        <form onSubmit={handleAdminPostSubmit} className="glass-panel rounded-3xl p-5 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              {t.admin.tabPostTuition}
            </h2>
            <button
              type="button"
              disabled={locating}
              onClick={handleCaptureGps}
              className="btn-glass-3d min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>
                {capturedLoc
                  ? `${capturedLoc.nearestArea || 'GPS'} (${capturedLoc.lat.toFixed(3)}, ${capturedLoc.lng.toFixed(3)})`
                  : bn
                  ? 'GPS নিন'
                  : 'Capture GPS'}
              </span>
            </button>
          </div>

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
                <option value="male">{bn ? 'ছাত্র' : 'Boy'}</option>
                <option value="female">{bn ? 'ছাত্রী' : 'Girl'}</option>
                <option value="other">{bn ? 'অন্যান্য' : 'Other'}</option>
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
              <input
                id="adm-duration"
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adm-time" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'পছন্দের সময়' : 'Preferred Time'}
              </label>
              <input
                id="adm-time"
                type="text"
                value={preferredTime}
                onChange={(e) => setPreferredTime(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              />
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
                {t.guardianDash.addressHint}
              </label>
              <input
                id="adm-hint"
                type="text"
                value={addressHint}
                onChange={(e) => setAddressHint(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="adm-fulladdr" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'পূর্ণ ঠিকানা (গোপন)' : 'Full Address (Private)'}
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

          <div className="space-y-1.5">
            <label htmlFor="adm-notes" className="text-sm font-medium text-[var(--text-primary)]">
              {t.guardianDash.notes}
            </label>
            <textarea
              id="adm-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>

          {formErrors.submit && <p className="text-xs text-red-700">{formErrors.submit}</p>}

          <button
            type="submit"
            disabled={busy}
            className="btn-glass-primary min-h-[46px] px-6 py-3 rounded-2xl text-sm font-semibold cursor-pointer"
          >
            {busy ? t.guardianDash.posting : t.guardianDash.submitPost}
          </button>
        </form>
      )}

      {tab === 'apps' && (
        <div className="space-y-3">
          {applications.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[var(--text-secondary)]">
              {bn ? 'কোনো আবেদন নেই।' : 'No applications yet.'}
            </div>
          ) : (
            applications.map((app) => (
              <article
                key={app.id}
                className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-[var(--accent)] font-medium">
                    {app.tuitionCode ? <span className="font-mono-nums">#{app.tuitionCode} · </span> : null}
                    {app.tuitionTitle}
                  </p>
                  <h2 className="font-display font-semibold text-[var(--text-primary)]">
                    {app.tutorName} ({app.tutorYear} · {app.tutorBatch} · {app.tutorCourse}
                    {app.tutorGender ? ` · ${app.tutorGender}` : ''})
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Status: {app.status}
                    {app.contactConfirmed ? ' · Contact Confirmed' : ''} · Tutor Phone:{' '}
                    {app.tutorPhoneShared || 'Not shared'} · Guardian Phone:{' '}
                    {app.guardianPhoneShared || 'Hidden'}
                  </p>
                  {app.guardianNameShared && (
                    <p className="text-xs text-[var(--text-muted)]">
                      Guardian: {app.guardianNameShared} · {app.guardianAddressShared}
                    </p>
                  )}
                  {app.message && (
                    <p className="text-xs text-[var(--text-secondary)] pt-0.5 break-words">
                      Note: {app.message}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onUpdateApplication && (
                    <button
                      type="button"
                      onClick={() => setEditingApp(app)}
                      className="btn-glass-3d inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{bn ? 'এডিট' : 'Edit'}</span>
                    </button>
                  )}
                  {onDeleteApplication && (
                    <button
                      type="button"
                      onClick={() => void onDeleteApplication(app)}
                      className="btn-glass-danger inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.admin.delete}</span>
                    </button>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {tab === 'settings' && (
        <section className="glass-panel rounded-3xl p-5 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                {bn ? 'সেশন ও সব অপশন ব্যবস্থাপনা' : 'Manage Sessions & Site Options'}
              </h2>
            </div>
            <button
              type="button"
              disabled={catalogBusy || !onSaveCatalog}
              onClick={() => void handleSaveCatalog()}
              className="btn-glass-primary min-h-[42px] px-5 py-2 rounded-xl text-sm font-medium cursor-pointer disabled:opacity-60"
            >
              {catalogBusy
                ? bn
                  ? 'সংরক্ষণ হচ্ছে...'
                  : 'Saving...'
                : bn
                ? 'পরিবর্তন সংরক্ষণ করুন'
                : 'Save All Changes'}
            </button>
          </div>

          {catalogMsg && (
            <div className="glass-subtle rounded-xl px-4 py-2.5 text-sm text-[var(--accent)] font-medium">
              {catalogMsg}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {(
              [
                {
                  key: 'sessions',
                  label: bn ? 'সিএমসি সেশন (যেমন: 2026-27)' : 'CMC Sessions (e.g. 2026-27)',
                  placeholder: '2026-27',
                },
                {
                  key: 'areas',
                  label: bn ? 'এলাকা (চট্টগ্রাম)' : 'Chattogram Areas',
                  placeholder: 'Bahaddarhat',
                },
                {
                  key: 'subjects',
                  label: bn ? 'বিষয়সমূহ' : 'Subjects',
                  placeholder: 'Statistics',
                },
                {
                  key: 'studentClasses',
                  label: bn ? 'শ্রেণি / ক্লাস' : 'Student Classes',
                  placeholder: 'Class 5',
                },
                {
                  key: 'curriculums',
                  label: bn ? 'মাধ্যম / কারিকুলাম' : 'Curriculums',
                  placeholder: 'IB Diploma',
                },
              ] as const
            ).map((section) => (
              <div key={section.key} className="glass-subtle rounded-2xl p-4 space-y-3">
                <p className="text-sm font-medium text-[var(--text-primary)]">{section.label}</p>
                <div className="flex items-center gap-2">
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
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl text-base sm:text-sm glass-panel text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddCatalogItem(section.key)}
                    className="btn-glass-primary h-10 px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{bn ? 'যোগ' : 'Add'}</span>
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
              <p><strong>Student:</strong> {inspectTuition.studentName || '—'} ({inspectTuition.studentGender || '—'})</p>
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
              <p className="sm:col-span-2"><strong>Landmark:</strong> {inspectTuition.addressHint || '—'}</p>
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
                <p className="text-xs font-semibold text-[var(--text-secondary)]">Student ID / Proof</p>
                <img
                  src={inspectDoc.doc.studentIdImage}
                  alt="Student ID document"
                  className="w-full rounded-xl border border-[var(--border-glass)]"
                />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">NID Card</p>
                <img
                  src={inspectDoc.doc.nidImage}
                  alt="NID document"
                  className="w-full rounded-xl border border-[var(--border-glass)]"
                />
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
    </div>
  );
};
