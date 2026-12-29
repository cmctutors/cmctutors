import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Eye,
  FileText,
  Lock,
  LogOut,
  MapPin,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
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
  StudentGender,
  TuitionApplication,
  TuitionPost,
  TuitionPostInput,
  TuitionStatus,
  TutorDocument,
  TutorProfile,
  VerificationStatus,
} from '../types';
import { getCopy } from '../i18n/translations';
import {
  CHATTOGRAM_AREAS,
  CMC_COURSES,
  CMC_YEARS,
  CURRICULUMS,
  DEFAULT_SITE_CATALOG,
  STUDENT_CLASSES,
  SUBJECT_OPTIONS,
} from '../data/seed';
import {
  buildAutoTuitionTitle,
  buildTuitionShareUrl,
  formatCurrencyBDT,
  formatRemainingTime,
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
import { fetchGuardianTuitionForAdmin, fetchTutorDocument } from '../lib/firestoreService';
import { ShareLinkBar } from './ShareLinkBar';

interface AdminPanelProps {
  lang: Language;
  isAdmin: boolean;
  tutors: TutorProfile[];
  tutorDocsMap: Record<string, TutorDocument>;
  tuitions: TuitionPost[];
  guardianTuitionsMap: Record<string, GuardianTuitionRecord>;
  applications: TuitionApplication[];
  nowMs: number;
  userLocation: DetectedLocation | null;
  locating: boolean;
  onRefreshLocation: () => Promise<DetectedLocation | null>;
  onRefreshAll?: () => Promise<void>;
  adminAuthLoading?: boolean;
  adminAuthError?: string | null;
  onClearAdminAuthError?: () => void;
  onAdminGoogleSignIn: () => Promise<void>;
  onAdminSignOut: () => Promise<void>;
  onVerifyTutor: (tutorId: string, status: VerificationStatus) => Promise<void>;
  onUpdateTutor: (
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
      verificationStatus?: VerificationStatus;
      cooldownUntilMs?: number;
      activeApplicationId?: string;
    },
    docPatch?: {
      phone?: string;
      birthYear?: number;
      existingDoc?: TutorDocument | null;
    }
  ) => Promise<void>;
  onDeleteTutor: (tutorId: string) => Promise<void>;
  onUpdateTuitionStatus: (
    tuitionId: string,
    guardianPhoneKey: string,
    status: TuitionStatus
  ) => Promise<void>;
  onUpdateTuitionFull: (
    tuitionId: string,
    guardianPhoneKey: string,
    data: Partial<TuitionPostInput> & {
      status?: TuitionStatus;
      acceptedTutorId?: string;
      contactConfirmed?: boolean;
      contactWindowUntilMs?: number;
    }
  ) => Promise<void>;
  onDeleteTuition: (tuitionId: string, guardianPhoneKey?: string) => Promise<void>;
  onPostTuition: (data: TuitionPostInput) => Promise<void>;
  onUpdateApplication: (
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
  ) => Promise<void>;
  onDeleteApplication: (app: TuitionApplication) => Promise<void>;
  onWipeAllData: () => Promise<void>;
  catalog?: SiteCatalog;
  onSaveCatalog?: (catalog: SiteCatalog) => Promise<void>;
}

type ConfirmDeleteState =
  | { type: 'tutor'; tutor: TutorProfile }
  | { type: 'tuition'; tuition: TuitionPost }
  | { type: 'app'; app: TuitionApplication }
  | { type: 'wipe_all' }
  | null;

const ICON_BTN =
  'w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  lang,
  isAdmin,
  tutors,
  tutorDocsMap,
  tuitions,
  guardianTuitionsMap,
  applications,
  nowMs,
  userLocation,
  locating,
  onRefreshLocation,
  onRefreshAll,
  adminAuthLoading = false,
  adminAuthError = null,
  onClearAdminAuthError,
  onAdminGoogleSignIn,
  onAdminSignOut,
  onVerifyTutor,
  onUpdateTutor,
  onDeleteTutor,
  onUpdateTuitionStatus,
  onUpdateTuitionFull,
  onDeleteTuition,
  onPostTuition,
  onUpdateApplication,
  onDeleteApplication,
  onWipeAllData,
  catalog,
  onSaveCatalog,
}) => {
  const t = getCopy(lang);
  const bn = lang === 'bn';
  const activeCatalog: SiteCatalog = catalog ?? DEFAULT_SITE_CATALOG;
  const areaOptions = activeCatalog.areas.length ? activeCatalog.areas : CHATTOGRAM_AREAS;
  const subjectOptions = activeCatalog.subjects.length ? activeCatalog.subjects : SUBJECT_OPTIONS;
  const classOptions = activeCatalog.studentClasses.length ? activeCatalog.studentClasses : STUDENT_CLASSES;
  const curriculumOptions = activeCatalog.curriculums.length ? activeCatalog.curriculums : CURRICULUMS;
  const sessionOptions = activeCatalog.sessions;

  const [tab, setTab] = useState<'tutors' | 'tuitions' | 'apps' | 'post' | 'settings'>('tutors');
  const [search, setSearch] = useState('');
  const [appFilter, setAppFilter] = useState<'all' | 'pending' | 'accepted' | 'declined' | 'confirmed'>('all');
  const [tuitionFilter, setTuitionFilter] = useState<'all' | TuitionStatus>('all');
  const [tutorFilter, setTutorFilter] = useState<'all' | VerificationStatus>('all');
  const [refreshing, setRefreshing] = useState(false);

  const [inspectDoc, setInspectDoc] = useState<{ tutor: TutorProfile; doc: TutorDocument } | null>(null);
  const [inspectTuition, setInspectTuition] = useState<GuardianTuitionRecord | null>(null);
  const [editTutor, setEditTutor] = useState<{
    uid: string;
    name: string;
    phone: string;
    birthYear: number;
    year: string;
    batch: string;
    course: string;
    gender: Gender;
    expectedSalary: number;
    subjects: string[];
    preferredAreas: string[];
    experience: string;
    bio: string;
    verificationStatus: VerificationStatus;
    cooldownUntilMs: number;
    activeApplicationId: string;
    existingDoc: TutorDocument | null;
  } | null>(null);

  const [editTuition, setEditTuition] = useState<{
    id: string;
    guardianPhoneKey: string;
    tuitionCode: string;
    status: TuitionStatus;
    acceptedTutorId: string;
    contactConfirmed: boolean;
    contactWindowUntilMs: number;
    guardianName: string;
    guardianPhone: string;
    studentName: string;
    studentGender: StudentGender;
    studentSchool: string;
    numberOfStudents: number;
    studentClass: string;
    curriculum: string;
    subjects: string[];
    area: string;
    addressHint: string;
    fullAddress: string;
    daysPerWeek: number;
    duration: string;
    preferredTime: string;
    startDate: string;
    salary: number;
    salaryNegotiable: boolean;
    genderPreference: GenderPreference;
    notes: string;
    locationLat: string;
    locationLng: string;
  } | null>(null);

  const [editApp, setEditApp] = useState<{
    app: TuitionApplication;
    status: ApplicationStatus;
    message: string;
    tutorPhoneShared: string;
    guardianPhoneShared: string;
    guardianNameShared: string;
    guardianAddressShared: string;
    contactConfirmed: boolean;
    contactWindowUntilMs: number;
    syncTuitionAndTutor: boolean;
  } | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState>(null);
  const [wipeConfirmText, setWipeConfirmText] = useState('');
  const [busy, setBusy] = useState(false);

  // Dynamic Catalog Editor state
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

  const tutorById = useMemo(() => {
    const map: Record<string, TutorProfile> = {};
    for (const x of tutors) map[x.uid] = x;
    return map;
  }, [tutors]);

  const appCountByTuition = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of applications) {
      map[a.tuitionId] = (map[a.tuitionId] ?? 0) + 1;
    }
    return map;
  }, [applications]);

  const stats = useMemo(() => {
    const verifiedTutors = tutors.filter((x) => x.verificationStatus === 'approved').length;
    const pendingTutors = tutors.filter((x) => x.verificationStatus === 'pending').length;
    const openTuitions = tuitions.filter((x) => x.status === 'open').length;
    const matchedTuitions = tuitions.filter((x) => x.status === 'matched').length;
    const pendingApps = applications.filter((x) => x.status === 'pending').length;
    const acceptedApps = applications.filter((x) => x.status === 'accepted').length;
    const confirmedDeals = applications.filter((x) => x.contactConfirmed).length;
    return {
      verifiedTutors,
      pendingTutors,
      openTuitions,
      matchedTuitions,
      pendingApps,
      acceptedApps,
      confirmedDeals,
    };
  }, [tutors, tuitions, applications]);

  const filteredTutors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tutors.filter((x) => {
      if (tutorFilter !== 'all' && x.verificationStatus !== tutorFilter) return false;
      if (!q) return true;
      const phone = tutorDocsMap[x.uid]?.phone ?? '';
      return `${x.name} ${phone} ${x.year} ${x.batch} ${x.course} ${x.verificationStatus} ${x.subjects.join(' ')} ${x.preferredAreas.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [tutors, tutorDocsMap, tutorFilter, search]);

  const filteredTuitions = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#/, '');
    return tuitions.filter((x) => {
      if (tuitionFilter !== 'all' && x.status !== tuitionFilter) return false;
      if (!q) return true;
      const priv = guardianTuitionsMap[x.id];
      return `${getTuitionCode(x)} ${x.title} ${x.area} ${x.studentClass} ${x.curriculum} ${x.status} ${x.subjects.join(' ')} ${x.addressHint} ${priv?.guardianName ?? ''} ${priv?.guardianPhone ?? ''} ${priv?.studentName ?? ''} ${priv?.fullAddress ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [tuitions, guardianTuitionsMap, tuitionFilter, search]);

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#/, '');
    return applications.filter((a) => {
      if (appFilter === 'confirmed' && !a.contactConfirmed) return false;
      if (appFilter !== 'all' && appFilter !== 'confirmed' && a.status !== appFilter) return false;
      if (!q) return true;
      const priv = guardianTuitionsMap[a.tuitionId];
      const tPhone = tutorDocsMap[a.tutorId]?.phone ?? '';
      return `${a.tuitionCode ?? ''} ${a.tuitionTitle} ${a.tutorName} ${tPhone} ${a.tutorPhoneShared} ${a.guardianNameShared ?? ''} ${priv?.guardianName ?? ''} ${a.guardianPhoneShared} ${priv?.guardianPhone ?? ''} ${a.tuitionArea ?? ''} ${a.status}`
        .toLowerCase()
        .includes(q);
    });
  }, [applications, appFilter, guardianTuitionsMap, tutorDocsMap, search]);

  const handleRefresh = async () => {
    if (!onRefreshAll) return;
    setRefreshing(true);
    try {
      await onRefreshAll();
    } finally {
      setRefreshing(false);
    }
  };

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
      setCatalogMsg(bn ? 'সংরক্ষিত হয়েছে।' : 'Options saved live.');
    } catch (err) {
      setCatalogMsg(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setCatalogBusy(false);
    }
  };

  const handleInspectDocs = async (tutor: TutorProfile) => {
    const cached = tutorDocsMap[tutor.uid];
    if (cached) {
      setInspectDoc({ tutor, doc: cached });
      return;
    }
    try {
      const d = await fetchTutorDocument(tutor.uid);
      if (d) setInspectDoc({ tutor, doc: d });
    } catch (err) {
      console.error(err);
    }
  };

  const handleInspectTuition = async (job: TuitionPost) => {
    const cached = guardianTuitionsMap[job.id];
    if (cached) {
      setInspectTuition(cached);
      return;
    }
    const full = await fetchGuardianTuitionForAdmin(job.guardianPhoneKey, job.id);
    setInspectTuition(
      full ?? {
        ...job,
        guardianPhone: '',
        fullAddress: '',
      }
    );
  };

  const openEditTutor = async (tutor: TutorProfile) => {
    const cachedDoc = tutorDocsMap[tutor.uid] ?? (await fetchTutorDocument(tutor.uid).catch(() => null));
    setEditTutor({
      uid: tutor.uid,
      name: tutor.name,
      phone: cachedDoc?.phone ?? '',
      birthYear: cachedDoc?.birthYear ?? 2002,
      year: tutor.year,
      batch: tutor.batch,
      course: tutor.course,
      gender: tutor.gender,
      expectedSalary: tutor.expectedSalary ?? 0,
      subjects: [...tutor.subjects],
      preferredAreas: [...tutor.preferredAreas],
      experience: tutor.experience,
      bio: tutor.bio,
      verificationStatus: tutor.verificationStatus,
      cooldownUntilMs: tutor.cooldownUntilMs ?? 0,
      activeApplicationId: tutor.activeApplicationId ?? '',
      existingDoc: cachedDoc,
    });
  };

  const saveEditTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTutor) return;
    setBusy(true);
    try {
      await onUpdateTutor(
        editTutor.uid,
        {
          name: editTutor.name,
          year: editTutor.year,
          batch: editTutor.batch,
          course: editTutor.course,
          gender: editTutor.gender,
          expectedSalary: Number(editTutor.expectedSalary),
          subjects: editTutor.subjects,
          preferredAreas: editTutor.preferredAreas,
          experience: editTutor.experience,
          bio: editTutor.bio,
          verificationStatus: editTutor.verificationStatus,
          cooldownUntilMs: editTutor.cooldownUntilMs,
          activeApplicationId: editTutor.activeApplicationId,
        },
        editTutor.phone.trim().length >= 6
          ? {
              phone: editTutor.phone,
              birthYear: Number(editTutor.birthYear),
              existingDoc: editTutor.existingDoc,
            }
          : undefined
      );
      setEditTutor(null);
    } finally {
      setBusy(false);
    }
  };

  const openEditTuition = async (job: TuitionPost) => {
    const full =
      guardianTuitionsMap[job.id] ??
      (await fetchGuardianTuitionForAdmin(job.guardianPhoneKey, job.id));
    const src: Partial<GuardianTuitionRecord> = full ?? job;
    setEditTuition({
      id: job.id,
      guardianPhoneKey: job.guardianPhoneKey,
      tuitionCode: getTuitionCode(job),
      status: job.status,
      acceptedTutorId: job.acceptedTutorId ?? '',
      contactConfirmed: Boolean(job.contactConfirmed),
      contactWindowUntilMs: job.contactWindowUntilMs ?? 0,
      guardianName: src.guardianName ?? '',
      guardianPhone: src.guardianPhone ?? '',
      studentName: src.studentName ?? '',
      studentGender: (src.studentGender as StudentGender) ?? 'male',
      studentSchool: src.studentSchool ?? '',
      numberOfStudents: src.numberOfStudents ?? 1,
      studentClass: job.studentClass,
      curriculum: job.curriculum,
      subjects: [...job.subjects],
      area: job.area,
      addressHint: job.addressHint,
      fullAddress: src.fullAddress ?? '',
      daysPerWeek: job.daysPerWeek,
      duration: job.duration,
      preferredTime: job.preferredTime ?? '',
      startDate: job.startDate ?? '',
      salary: job.salary,
      salaryNegotiable: Boolean(job.salaryNegotiable),
      genderPreference: job.genderPreference,
      notes: job.notes,
      locationLat: typeof src.locationLat === 'number' ? String(src.locationLat) : '',
      locationLng: typeof src.locationLng === 'number' ? String(src.locationLng) : '',
    });
  };

  const saveEditTuition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTuition) return;
    setBusy(true);
    try {
      const latNum = editTuition.locationLat.trim() ? Number(editTuition.locationLat) : undefined;
      const lngNum = editTuition.locationLng.trim() ? Number(editTuition.locationLng) : undefined;
      await onUpdateTuitionFull(editTuition.id, editTuition.guardianPhoneKey, {
        title: buildAutoTuitionTitle(editTuition.studentClass, editTuition.subjects, editTuition.area),
        tuitionCode: editTuition.tuitionCode,
        status: editTuition.status,
        acceptedTutorId: editTuition.acceptedTutorId,
        contactConfirmed: editTuition.contactConfirmed,
        contactWindowUntilMs: editTuition.contactWindowUntilMs,
        guardianName: editTuition.guardianName,
        guardianPhone: editTuition.guardianPhone,
        studentName: editTuition.studentName,
        studentGender: editTuition.studentGender,
        studentSchool: editTuition.studentSchool,
        numberOfStudents: Number(editTuition.numberOfStudents),
        studentClass: editTuition.studentClass,
        curriculum: editTuition.curriculum,
        subjects: editTuition.subjects,
        area: editTuition.area,
        addressHint: editTuition.addressHint,
        fullAddress: editTuition.fullAddress,
        daysPerWeek: Number(editTuition.daysPerWeek),
        duration: editTuition.duration,
        preferredTime: editTuition.preferredTime,
        startDate: editTuition.startDate,
        salary: Number(editTuition.salary),
        salaryNegotiable: editTuition.salaryNegotiable,
        genderPreference: editTuition.genderPreference,
        notes: editTuition.notes,
        ...(typeof latNum === 'number' && Number.isFinite(latNum) ? { locationLat: latNum } : {}),
        ...(typeof lngNum === 'number' && Number.isFinite(lngNum) ? { locationLng: lngNum } : {}),
      });
      setEditTuition(null);
    } finally {
      setBusy(false);
    }
  };

  const openEditApp = (app: TuitionApplication) => {
    const priv = guardianTuitionsMap[app.tuitionId];
    const tDoc = tutorDocsMap[app.tutorId];
    setEditApp({
      app,
      status: app.status,
      message: app.message ?? '',
      tutorPhoneShared: app.tutorPhoneShared || tDoc?.phone || '',
      guardianPhoneShared: app.guardianPhoneShared || priv?.guardianPhone || '',
      guardianNameShared: app.guardianNameShared || priv?.guardianName || '',
      guardianAddressShared: app.guardianAddressShared || priv?.fullAddress || '',
      contactConfirmed: Boolean(app.contactConfirmed),
      contactWindowUntilMs: app.contactWindowUntilMs ?? 0,
      syncTuitionAndTutor: true,
    });
  };

  const saveEditApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editApp) return;
    setBusy(true);
    try {
      await onUpdateApplication(editApp.app, {
        status: editApp.status,
        message: editApp.message,
        tutorPhoneShared: editApp.tutorPhoneShared,
        guardianPhoneShared: editApp.guardianPhoneShared,
        guardianNameShared: editApp.guardianNameShared,
        guardianAddressShared: editApp.guardianAddressShared,
        contactConfirmed: editApp.contactConfirmed,
        contactWindowUntilMs: editApp.contactWindowUntilMs,
        syncTuitionAndTutor: editApp.syncTuitionAndTutor,
      });
      setEditApp(null);
    } finally {
      setBusy(false);
    }
  };

  const executeConfirmDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.type === 'wipe_all' && wipeConfirmText.trim().toUpperCase() !== 'DELETE') {
      return;
    }
    setBusy(true);
    try {
      if (confirmDelete.type === 'tutor') {
        await onDeleteTutor(confirmDelete.tutor.uid);
      } else if (confirmDelete.type === 'tuition') {
        await onDeleteTuition(confirmDelete.tuition.id, confirmDelete.tuition.guardianPhoneKey);
      } else if (confirmDelete.type === 'app') {
        await onDeleteApplication(confirmDelete.app);
      } else if (confirmDelete.type === 'wipe_all') {
        await onWipeAllData();
        setWipeConfirmText('');
      }
      setConfirmDelete(null);
    } finally {
      setBusy(false);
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
            {adminAuthLoading ? '...' : bn ? 'Google অ্যাডমিন লগইন' : 'Admin Google Sign In'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-xl sm:text-3xl font-bold text-[var(--text-primary)]">
          {t.admin.title}
        </h1>
        <div className="flex items-center gap-2">
          {onRefreshAll && (
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
              title={bn ? 'রিফ্রেশ' : 'Refresh'}
              aria-label={bn ? 'রিফ্রেশ' : 'Refresh'}
              className={`btn-glass-3d ${ICON_BTN}`}
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void onAdminSignOut()}
            title={bn ? 'লগআউট' : 'Sign Out'}
            aria-label={bn ? 'লগআউট' : 'Sign Out'}
            className={`btn-glass-3d ${ICON_BTN}`}
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="glass-panel rounded-2xl p-3.5 space-y-0.5">
          <div className="flex items-center justify-between text-[var(--text-muted)] text-xs">
            <span>{bn ? 'টিউটর' : 'Tutors'}</span>
            <Users className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono-nums text-xl font-bold text-[var(--text-primary)]">{tutors.length}</p>
          <p className="text-[11px] text-[var(--text-secondary)] font-mono-nums">
            {stats.verifiedTutors} ✓ · {stats.pendingTutors} ⏳
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-3.5 space-y-0.5">
          <div className="flex items-center justify-between text-[var(--text-muted)] text-xs">
            <span>{bn ? 'টিউশন' : 'Tuitions'}</span>
            <BookOpen className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono-nums text-xl font-bold text-[var(--text-primary)]">{tuitions.length}</p>
          <p className="text-[11px] text-[var(--text-secondary)] font-mono-nums">
            {stats.openTuitions} {bn ? 'খোলা' : 'open'} · {stats.matchedTuitions} {bn ? 'ম্যাচড' : 'matched'}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-3.5 space-y-0.5">
          <div className="flex items-center justify-between text-[var(--text-muted)] text-xs">
            <span>{bn ? 'লেনদেন / আবেদন' : 'Deals / Apps'}</span>
            <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono-nums text-xl font-bold text-[var(--text-primary)]">{applications.length}</p>
          <p className="text-[11px] text-[var(--text-secondary)] font-mono-nums">
            {stats.pendingApps} ⏳ · {stats.acceptedApps} ✓
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-3.5 space-y-0.5">
          <div className="flex items-center justify-between text-[var(--text-muted)] text-xs">
            <span>{bn ? 'নিশ্চিত যোগাযোগ' : 'Confirmed'}</span>
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono-nums text-xl font-bold text-[var(--accent)]">{stats.confirmedDeals}</p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {bn ? 'সম্পন্ন ম্যাচ' : 'verified contacts'}
          </p>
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

      {/* Icon-First Tab Bar & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl glass-subtle">
          {(
            [
              { id: 'tutors', icon: Users, title: t.admin.tabTutors, count: tutors.length },
              { id: 'tuitions', icon: BookOpen, title: t.admin.tabTuitions, count: tuitions.length },
              { id: 'apps', icon: ArrowLeftRight, title: t.admin.tabApps, count: applications.length },
              { id: 'post', icon: PlusCircle, title: t.admin.tabPostTuition },
              { id: 'settings', icon: Settings, title: bn ? 'সেটিংস ও ডেটা' : 'Settings' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                title={item.title}
                aria-label={item.title}
                onClick={() => setTab(item.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  tab === item.id
                    ? 'btn-glass-primary'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {'count' in item && (
                  <span className="font-mono-nums">{item.count}</span>
                )}
              </button>
            );
          })}
        </div>

        {(tab === 'tutors' || tab === 'tuitions' || tab === 'apps') && (
          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bn ? 'নাম, ফোন, কোড...' : 'Name, phone, code...'}
              className="w-full h-10 pl-9 pr-3 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>
        )}
      </div>

      {postMsg && (
        <div className="glass-panel rounded-xl px-4 py-3 text-sm text-[var(--accent)] font-medium">
          {postMsg}
        </div>
      )}

      {/* === TUTORS TAB === */}
      {tab === 'tutors' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setTutorFilter(st)}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer capitalize ${
                  tutorFilter === st ? 'btn-glass-primary' : 'btn-glass-3d text-[var(--text-secondary)]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {filteredTutors.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[var(--text-secondary)]">
              {t.admin.noPending}
            </div>
          ) : (
            filteredTutors.map((tutor) => {
              const docRec = tutorDocsMap[tutor.uid];
              const cooldownActive = tutor.cooldownUntilMs > nowMs;
              return (
                <article
                  key={tutor.uid}
                  className="glass-panel rounded-2xl p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <img
                        src={tutor.photoUrl}
                        alt={tutor.name}
                        className="w-14 h-14 rounded-xl object-cover object-top shrink-0 border border-[var(--border-glass)]"
                      />
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h2 className="font-display font-semibold text-[var(--text-primary)]">
                            {tutor.name}
                          </h2>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                              tutor.verificationStatus === 'approved'
                                ? 'bg-emerald-500/15 text-emerald-900'
                                : tutor.verificationStatus === 'rejected'
                                ? 'bg-red-500/15 text-red-900'
                                : 'bg-amber-500/15 text-amber-900'
                            }`}
                          >
                            {tutor.verificationStatus}
                          </span>
                          {cooldownActive && (
                            <span className="text-[11px] font-mono-nums bg-amber-500/15 text-amber-900 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              {formatRemainingTime(tutor.cooldownUntilMs - nowMs)}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {tutor.year} · {tutor.batch} · {tutor.course} · {tutor.gender}
                          {tutor.expectedSalary ? ` · ${formatCurrencyBDT(tutor.expectedSalary, lang)}` : ''}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] font-mono-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {docRec?.phone ? (
                            <a href={toTelHref(docRec.phone)} className="text-[var(--accent)] hover:underline inline-flex items-center gap-1">
                              <Phone className="w-3 h-3" aria-hidden="true" />
                              {docRec.phone}
                            </a>
                          ) : (
                            <span>{bn ? 'ফোন নেই' : 'No phone'}</span>
                          )}
                          {docRec?.birthYear ? <span>· {docRec.birthYear}</span> : null}
                          <span>· {tutor.hasDocuments ? (bn ? 'ডকস আছে' : 'Docs ✓') : bn ? 'ডকস নেই' : 'No docs'}</span>
                          {tutor.locationNearestArea ? <span>· {tutor.locationNearestArea}</span> : null}
                        </p>
                      </div>
                    </div>

                    {/* Icon-only Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {docRec?.phone && (
                        <a
                          href={toTelHref(docRec.phone)}
                          title={bn ? 'কল করুন' : 'Call tutor'}
                          aria-label={bn ? 'কল করুন' : 'Call tutor'}
                          className={`btn-glass-3d ${ICON_BTN} text-[var(--accent)]`}
                        >
                          <PhoneCall className="w-4 h-4" aria-hidden="true" />
                        </a>
                      )}
                      {tutor.hasDocuments && (
                        <button
                          type="button"
                          onClick={() => void handleInspectDocs(tutor)}
                          title={t.admin.viewDocs}
                          aria-label={t.admin.viewDocs}
                          className={`btn-glass-3d ${ICON_BTN}`}
                        >
                          <FileText className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void openEditTutor(tutor)}
                        title={bn ? 'এডিট' : 'Edit tutor'}
                        aria-label={bn ? 'এডিট' : 'Edit tutor'}
                        className={`btn-glass-3d ${ICON_BTN}`}
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                      {cooldownActive && (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateTutor(tutor.uid, { cooldownUntilMs: 0, activeApplicationId: '' })
                          }
                          title={bn ? 'কুলডাউন রিসেট' : 'Reset cooldown'}
                          aria-label={bn ? 'কুলডাউন রিসেট' : 'Reset cooldown'}
                          className={`btn-glass-3d ${ICON_BTN} text-amber-800`}
                        >
                          <RotateCcw className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onVerifyTutor(tutor.uid, 'approved')}
                        title={t.admin.approve}
                        aria-label={t.admin.approve}
                        className={`btn-glass-primary ${ICON_BTN}`}
                      >
                        <Check className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onVerifyTutor(tutor.uid, 'rejected')}
                        title={t.admin.reject}
                        aria-label={t.admin.reject}
                        className={`btn-glass-3d ${ICON_BTN}`}
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ type: 'tutor', tutor })}
                        title={t.admin.delete}
                        aria-label={t.admin.delete}
                        className={`btn-glass-danger ${ICON_BTN}`}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {(tutor.subjects.length > 0 || tutor.preferredAreas.length > 0 || tutor.bio) && (
                    <div className="pt-2 border-t border-[var(--border-glass)] grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[var(--text-secondary)]">
                      {tutor.subjects.length > 0 && (
                        <p><strong>{bn ? 'বিষয়:' : 'Subjects:'}</strong> {tutor.subjects.join(', ')}</p>
                      )}
                      {tutor.preferredAreas.length > 0 && (
                        <p><strong>{bn ? 'এলাকা:' : 'Areas:'}</strong> {tutor.preferredAreas.join(', ')}</p>
                      )}
                      {tutor.experience && (
                        <p className="sm:col-span-2"><strong>{bn ? 'অভিজ্ঞতা:' : 'Exp:'}</strong> {tutor.experience}</p>
                      )}
                      {tutor.bio && (
                        <p className="sm:col-span-2 text-[var(--text-muted)]">{tutor.bio}</p>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* === TUITIONS TAB === */}
      {tab === 'tuitions' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'open', 'matched', 'closed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setTuitionFilter(st)}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer capitalize ${
                  tuitionFilter === st ? 'btn-glass-primary' : 'btn-glass-3d text-[var(--text-secondary)]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {filteredTuitions.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[var(--text-secondary)]">
              {bn ? 'কোনো টিউশন নেই।' : 'No tuitions found.'}
            </div>
          ) : (
            filteredTuitions.map((job) => {
              const priv = guardianTuitionsMap[job.id];
              const matchedTutor = job.acceptedTutorId ? tutorById[job.acceptedTutorId] : null;
              const appsForJob = appCountByTuition[job.id] ?? 0;
              return (
                <article
                  key={job.id}
                  className="glass-panel rounded-2xl p-4 sm:p-5 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-nums text-xs font-semibold text-[var(--accent)]">
                          #{getTuitionCode(job)}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                            job.status === 'open'
                              ? 'bg-emerald-500/15 text-emerald-900'
                              : job.status === 'matched'
                              ? 'bg-sky-500/15 text-sky-900'
                              : 'bg-neutral-500/15 text-neutral-800'
                          }`}
                        >
                          {job.status}
                        </span>
                        {job.contactConfirmed && (
                          <span className="text-[11px] bg-emerald-500/15 text-emerald-900 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            {bn ? 'নিশ্চিত' : 'confirmed'}
                          </span>
                        )}
                        <span className="text-[11px] font-mono-nums text-[var(--text-muted)]">
                          {appsForJob} {bn ? 'আবেদন' : 'apps'}
                        </span>
                      </div>

                      <h2 className="font-display font-semibold text-[var(--text-primary)] break-words">
                        {job.studentClass} · {job.curriculum} — {job.area}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {job.subjects.join(', ')} · {formatCurrencyBDT(job.salary, lang)}
                        {job.salaryNegotiable ? (bn ? ' (আলোচনাসাপেক্ষ)' : ' (neg.)') : ''} · {job.daysPerWeek}d/wk · {job.duration}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {priv?.guardianPhone && (
                        <a
                          href={toTelHref(priv.guardianPhone)}
                          title={bn ? 'গার্ডিয়ানকে কল' : 'Call guardian'}
                          aria-label={bn ? 'গার্ডিয়ানকে কল' : 'Call guardian'}
                          className={`btn-glass-3d ${ICON_BTN} text-[var(--accent)]`}
                        >
                          <PhoneCall className="w-4 h-4" aria-hidden="true" />
                        </a>
                      )}
                      {typeof priv?.locationLat === 'number' && typeof priv?.locationLng === 'number' && (
                        <a
                          href={buildGoogleMapsUrl(priv.locationLat, priv.locationLng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={bn ? 'ম্যাপে দেখুন' : 'Open Maps'}
                          aria-label={bn ? 'ম্যাপে দেখুন' : 'Open Maps'}
                          className={`btn-glass-3d ${ICON_BTN} text-[var(--accent)]`}
                        >
                          <MapPin className="w-4 h-4" aria-hidden="true" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleInspectTuition(job)}
                        title={bn ? 'পূর্ণ তথ্য' : 'Full Data'}
                        aria-label={bn ? 'পূর্ণ তথ্য' : 'Full Data'}
                        className={`btn-glass-3d ${ICON_BTN}`}
                      >
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void openEditTuition(job)}
                        title={bn ? 'এডিট' : 'Edit tuition'}
                        aria-label={bn ? 'এডিট' : 'Edit tuition'}
                        className={`btn-glass-3d ${ICON_BTN}`}
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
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
                        title={job.status === 'closed' ? (bn ? 'চালু করুন' : 'Re-open') : bn ? 'বন্ধ করুন' : 'Close'}
                        aria-label={job.status === 'closed' ? (bn ? 'চালু করুন' : 'Re-open') : bn ? 'বন্ধ করুন' : 'Close'}
                        className={`btn-glass-3d ${ICON_BTN}`}
                      >
                        {job.status === 'closed' ? (
                          <Unlock className="w-4 h-4 text-emerald-800" aria-hidden="true" />
                        ) : (
                          <Lock className="w-4 h-4 text-amber-800" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ type: 'tuition', tuition: job })}
                        title={t.admin.delete}
                        aria-label={t.admin.delete}
                        className={`btn-glass-danger ${ICON_BTN}`}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Guardian & Match Details */}
                  <div className="pt-2 border-t border-[var(--border-glass)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                    <p>
                      <strong>{bn ? 'গার্ডিয়ান:' : 'Guardian:'}</strong> {priv?.guardianName || '—'}
                    </p>
                    <p className="font-mono-nums">
                      <strong>{bn ? 'ফোন:' : 'Phone:'}</strong>{' '}
                      {priv?.guardianPhone ? (
                        <a href={toTelHref(priv.guardianPhone)} className="text-[var(--accent)] hover:underline">
                          {priv.guardianPhone}
                        </a>
                      ) : '—'}
                    </p>
                    <p>
                      <strong>{bn ? 'শিক্ষার্থী:' : 'Student:'}</strong> {priv?.studentName || '—'}
                      {priv?.studentSchool ? ` (${priv.studentSchool})` : ''}
                    </p>
                    <p className="sm:col-span-2">
                      <strong>{bn ? 'ঠিকানা:' : 'Address:'}</strong> {priv?.fullAddress || job.addressHint || '—'}
                    </p>
                    <p>
                      <strong>{bn ? 'ম্যাচড টিউটর:' : 'Matched:'}</strong>{' '}
                      {matchedTutor ? matchedTutor.name : job.acceptedTutorId ? job.acceptedTutorId : '—'}
                    </p>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* === APPLICATIONS / TRANSACTIONS TAB === */}
      {tab === 'apps' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending', 'accepted', 'declined', 'confirmed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setAppFilter(st)}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer capitalize ${
                  appFilter === st ? 'btn-glass-primary' : 'btn-glass-3d text-[var(--text-secondary)]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {filteredApps.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[var(--text-secondary)]">
              {bn ? 'কোনো লেনদেন বা আবেদন নেই।' : 'No transactions/applications found.'}
            </div>
          ) : (
            filteredApps.map((app) => {
              const priv = guardianTuitionsMap[app.tuitionId];
              const tutorDoc = tutorDocsMap[app.tutorId];
              const realTutorPhone = app.tutorPhoneShared || tutorDoc?.phone || '';
              const realGuardianPhone = app.guardianPhoneShared || priv?.guardianPhone || '';
              const realGuardianName = app.guardianNameShared || priv?.guardianName || '';
              const realGuardianAddress = app.guardianAddressShared || priv?.fullAddress || '';
              const windowActive =
                app.status === 'accepted' &&
                !app.contactConfirmed &&
                typeof app.contactWindowUntilMs === 'number' &&
                app.contactWindowUntilMs > nowMs;
              const windowExpired =
                app.status === 'accepted' &&
                !app.contactConfirmed &&
                typeof app.contactWindowUntilMs === 'number' &&
                app.contactWindowUntilMs > 0 &&
                nowMs >= app.contactWindowUntilMs;

              return (
                <article key={app.id} className="glass-panel rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {app.tuitionCode && (
                          <span className="font-mono-nums text-xs font-semibold text-[var(--accent)]">
                            #{app.tuitionCode}
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                            app.status === 'accepted'
                              ? 'bg-emerald-500/15 text-emerald-900'
                              : app.status === 'declined'
                              ? 'bg-red-500/15 text-red-900'
                              : 'bg-amber-500/15 text-amber-900'
                          }`}
                        >
                          {app.status}
                        </span>
                        {app.contactConfirmed && (
                          <span className="text-[11px] bg-emerald-500/15 text-emerald-900 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            {bn ? 'যোগাযোগ নিশ্চিত' : 'contact confirmed'}
                          </span>
                        )}
                        {windowActive && (
                          <span className="text-[11px] font-mono-nums bg-sky-500/15 text-sky-900 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            {formatRemainingTime(app.contactWindowUntilMs! - nowMs)}
                          </span>
                        )}
                        {windowExpired && (
                          <span className="text-[11px] bg-red-500/15 text-red-900 px-2 py-0.5 rounded-md">
                            {bn ? 'সময় শেষ' : 'window expired'}
                          </span>
                        )}
                      </div>
                      <h2 className="font-display font-semibold text-[var(--text-primary)]">
                        {app.tuitionTitle}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateApplication(app, {
                            status: 'accepted',
                            tutorPhoneShared: realTutorPhone,
                            guardianPhoneShared: realGuardianPhone,
                            guardianNameShared: realGuardianName,
                            guardianAddressShared: realGuardianAddress,
                            syncTuitionAndTutor: true,
                          })
                        }
                        title={bn ? 'একসেপ্ট' : 'Accept'}
                        aria-label={bn ? 'একসেপ্ট' : 'Accept'}
                        className={`btn-glass-primary ${ICON_BTN}`}
                      >
                        <Check className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateApplication(app, {
                            status: 'declined',
                            syncTuitionAndTutor: true,
                          })
                        }
                        title={bn ? 'ডিক্লাইন' : 'Decline'}
                        aria-label={bn ? 'ডিক্লাইন' : 'Decline'}
                        className={`btn-glass-3d ${ICON_BTN}`}
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateApplication(app, {
                            contactConfirmed: !app.contactConfirmed,
                            syncTuitionAndTutor: true,
                          })
                        }
                        title={app.contactConfirmed ? (bn ? 'অনিশ্চিত করুন' : 'Unconfirm contact') : bn ? 'যোগাযোগ নিশ্চিত করুন' : 'Confirm contact'}
                        aria-label={bn ? 'যোগাযোগ টগল' : 'Toggle contact confirmed'}
                        className={`btn-glass-3d ${ICON_BTN} ${app.contactConfirmed ? 'text-emerald-800' : ''}`}
                      >
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditApp(app)}
                        title={bn ? 'এডিট' : 'Edit transaction'}
                        aria-label={bn ? 'এডিট' : 'Edit transaction'}
                        className={`btn-glass-3d ${ICON_BTN}`}
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ type: 'app', app })}
                        title={t.admin.delete}
                        aria-label={t.admin.delete}
                        className={`btn-glass-danger ${ICON_BTN}`}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Bidirectional Tutor <-> Guardian Summary */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                    <div className="glass-subtle rounded-xl p-3 space-y-0.5">
                      <p className="font-semibold text-[var(--accent)]">{bn ? 'টিউটর' : 'Tutor'}</p>
                      <p className="font-medium text-[var(--text-primary)]">{app.tutorName}</p>
                      <p className="text-[var(--text-secondary)]">
                        {app.tutorYear} · {app.tutorBatch} · {app.tutorCourse}
                      </p>
                      <p className="font-mono-nums text-[var(--text-secondary)]">
                        {realTutorPhone ? (
                          <a href={toTelHref(realTutorPhone)} className="text-[var(--accent)] hover:underline inline-flex items-center gap-1">
                            <PhoneCall className="w-3 h-3" aria-hidden="true" />
                            {realTutorPhone}
                          </a>
                        ) : '—'}
                        {' · '}
                        {app.tutorPhoneShared ? (bn ? 'শেয়ার্ড ✓' : 'shared ✓') : bn ? 'শেয়ার হয়নি' : 'not shared'}
                      </p>
                    </div>

                    <div className="glass-subtle rounded-xl p-3 space-y-0.5">
                      <p className="font-semibold text-[var(--accent)]">{bn ? 'গার্ডিয়ান' : 'Guardian'}</p>
                      <p className="font-medium text-[var(--text-primary)]">{realGuardianName || '—'}</p>
                      <p className="font-mono-nums text-[var(--text-secondary)]">
                        {realGuardianPhone ? (
                          <a href={toTelHref(realGuardianPhone)} className="text-[var(--accent)] hover:underline inline-flex items-center gap-1">
                            <PhoneCall className="w-3 h-3" aria-hidden="true" />
                            {realGuardianPhone}
                          </a>
                        ) : '—'}
                        {' · '}
                        {app.guardianPhoneShared ? (bn ? 'শেয়ার্ড ✓' : 'shared ✓') : bn ? 'লুকানো' : 'hidden'}
                      </p>
                      <p className="text-[var(--text-muted)] truncate">{realGuardianAddress || app.tuitionArea || '—'}</p>
                    </div>
                  </div>

                  {app.message && (
                    <p className="text-xs text-[var(--text-secondary)] italic">“{app.message}”</p>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* === POST NEW TUITION TAB === */}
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
              title={bn ? 'GPS নিন' : 'Capture GPS'}
              className="btn-glass-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>{capturedLoc ? `${capturedLoc.lat.toFixed(3)}, ${capturedLoc.lng.toFixed(3)}` : 'GPS'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="adm-gname" className="text-sm font-medium text-[var(--text-primary)]">
                {bn ? 'গার্ডিয়ানের নাম' : 'Guardian Name'}
              </label>
              <input id="adm-gname" type="text" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-phone" className="text-sm font-medium text-[var(--text-primary)]">
                {t.guardianDash.guardianPhone} *
              </label>
              <input id="adm-phone" type="tel" value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} placeholder="017XXXXXXXX" className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]" />
              {formErrors.guardianPhone && <p className="text-xs text-red-600">{formErrors.guardianPhone}</p>}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-sname" className="text-sm font-medium text-[var(--text-primary)]">{bn ? 'শিক্ষার্থীর নাম' : 'Student Name'}</label>
              <input id="adm-sname" type="text" value={studentName} onChange={(e) => setStudentName(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-school" className="text-sm font-medium text-[var(--text-primary)]">{bn ? 'স্কুল / কলেজ' : 'School / College'}</label>
              <input id="adm-school" type="text" value={studentSchool} onChange={(e) => setStudentSchool(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-sgender" className="text-sm font-medium text-[var(--text-primary)]">{bn ? 'শিক্ষার্থী' : 'Student Gender'}</label>
              <select id="adm-sgender" value={studentGender} onChange={(e) => setStudentGender(e.target.value as StudentGender)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]">
                <option value="male">{bn ? 'ছাত্র' : 'Boy'}</option>
                <option value="female">{bn ? 'ছাত্রী' : 'Girl'}</option>
                <option value="other">{bn ? 'অন্যান্য' : 'Other'}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-scount" className="text-sm font-medium text-[var(--text-primary)]">{bn ? 'শিক্ষার্থীর সংখ্যা' : 'No. of Students'}</label>
              <input id="adm-scount" type="number" min={1} max={10} value={numberOfStudents} onChange={(e) => setNumberOfStudents(Number(e.target.value))} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-class" className="text-sm font-medium text-[var(--text-primary)]">{t.guardianDash.studentClass} *</label>
              <select id="adm-class" value={studentClass} onChange={(e) => setStudentClass(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]">
                {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-curr" className="text-sm font-medium text-[var(--text-primary)]">{t.guardianDash.curriculum} *</label>
              <select id="adm-curr" value={curriculum} onChange={(e) => setCurriculum(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]">
                {curriculumOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-area" className="text-sm font-medium text-[var(--text-primary)]">{t.guardianDash.area} *</label>
              <select id="adm-area" value={area} onChange={(e) => setArea(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]">
                {areaOptions.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-salary" className="text-sm font-medium text-[var(--text-primary)]">{t.guardianDash.salary} *</label>
              <input id="adm-salary" type="number" value={salary} onChange={(e) => setSalary(Number(e.target.value))} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]" />
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input type="checkbox" checked={salaryNegotiable} onChange={(e) => setSalaryNegotiable(e.target.checked)} className="accent-[var(--accent)]" />
                <span>{bn ? 'আলোচনাসাপেক্ষ' : 'Negotiable'}</span>
              </label>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-days" className="text-sm font-medium text-[var(--text-primary)]">{t.guardianDash.daysPerWeek} *</label>
              <input id="adm-days" type="number" min={1} max={7} value={daysPerWeek} onChange={(e) => setDaysPerWeek(Number(e.target.value))} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-gender" className="text-sm font-medium text-[var(--text-primary)]">{t.guardianDash.genderPref}</label>
              <select id="adm-gender" value={genderPreference} onChange={(e) => setGenderPreference(e.target.value as GenderPreference)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]">
                <option value="any">{t.tuitionBoard.allGenders}</option>
                <option value="male">{t.tuitionBoard.maleOnly}</option>
                <option value="female">{t.tuitionBoard.femaleOnly}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-duration" className="text-sm font-medium text-[var(--text-primary)]">{t.guardianDash.duration}</label>
              <input id="adm-duration" type="text" value={duration} onChange={(e) => setDuration(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-time" className="text-sm font-medium text-[var(--text-primary)]">{bn ? 'পছন্দের সময়' : 'Preferred Time'}</label>
              <input id="adm-time" type="text" value={preferredTime} onChange={(e) => setPreferredTime(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-start" className="text-sm font-medium text-[var(--text-primary)]">{bn ? 'শুরুর তারিখ' : 'Start Date'}</label>
              <input id="adm-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="adm-hint" className="text-sm font-medium text-[var(--text-primary)]">{t.guardianDash.addressHint}</label>
              <input id="adm-hint" type="text" value={addressHint} onChange={(e) => setAddressHint(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]" />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="adm-fulladdr" className="text-sm font-medium text-[var(--text-primary)]">{bn ? 'পূর্ণ ঠিকানা (গোপন)' : 'Full Address (Private)'}</label>
              <input id="adm-fulladdr" type="text" value={fullAddress} onChange={(e) => setFullAddress(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]" />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {subjectOptions.map((subj) => {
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
            <label htmlFor="adm-notes" className="text-sm font-medium text-[var(--text-primary)]">{t.guardianDash.notes}</label>
            <textarea id="adm-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]" />
          </div>

          {formErrors.submit && <p className="text-xs text-red-700">{formErrors.submit}</p>}

          <button
            type="submit"
            disabled={busy}
            className="btn-glass-primary min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-semibold cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            <span>{busy ? '...' : bn ? 'পোস্ট করুন' : 'Post'}</span>
          </button>
        </form>
      )}

      {/* === SETTINGS & DANGER ZONE === */}
      {tab === 'settings' && (
        <div className="space-y-5">
          <section className="glass-panel rounded-3xl p-5 sm:p-7 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Settings className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  {bn ? 'সেশন ও অপশন' : 'Site Options'}
                </h2>
              </div>
              <button
                type="button"
                disabled={catalogBusy || !onSaveCatalog}
                onClick={() => void handleSaveCatalog()}
                title={bn ? 'সংরক্ষণ করুন' : 'Save all changes'}
                aria-label={bn ? 'সংরক্ষণ করুন' : 'Save all changes'}
                className="btn-glass-primary h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{catalogBusy ? '...' : bn ? 'সেভ' : 'Save'}</span>
              </button>
            </div>

            {catalogMsg && (
              <div className="glass-subtle rounded-xl px-4 py-2.5 text-sm text-[var(--accent)] font-medium">
                {catalogMsg}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(
                [
                  { key: 'sessions', label: bn ? 'সিএমসি সেশন' : 'CMC Sessions', placeholder: '2026-27' },
                  { key: 'areas', label: bn ? 'এলাকা' : 'Areas', placeholder: 'Bahaddarhat' },
                  { key: 'subjects', label: bn ? 'বিষয়সমূহ' : 'Subjects', placeholder: 'Statistics' },
                  { key: 'studentClasses', label: bn ? 'শ্রেণি' : 'Classes', placeholder: 'Class 5' },
                  { key: 'curriculums', label: bn ? 'মাধ্যম' : 'Curriculums', placeholder: 'IB Diploma' },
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
                      title={bn ? 'যোগ করুন' : 'Add'}
                      aria-label={bn ? 'যোগ করুন' : 'Add'}
                      className={`btn-glass-primary h-10 w-10 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer`}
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

          {/* Danger Zone: Permanent Full Database Wipe */}
          <section className="glass-panel rounded-3xl p-5 sm:p-6 border-red-400/40 bg-red-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                <h3 className="font-display font-semibold text-red-950">
                  {bn ? 'সব ডেটা স্থায়ীভাবে মুছুন' : 'Permanently Wipe All Data'}
                </h3>
                <p className="text-xs text-red-900/80">
                  {bn
                    ? 'সকল টিউটর, ডকুমেন্ট, গার্ডিয়ান টিউশন, আবেদন ও লেনদেন সম্পূর্ণ মুছে যাবে।'
                    : 'Deletes all tutors, docs, auth accounts, tuitions, applications, and notifications.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setWipeConfirmText('');
                setConfirmDelete({ type: 'wipe_all' });
              }}
              className="btn-glass-danger h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>{bn ? 'সব মুছুন' : 'Wipe All'}</span>
            </button>
          </section>
        </div>
      )}

      {/* === EDIT TUTOR MODAL === */}
      {editTutor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setEditTutor(null); }}
        >
          <form
            onSubmit={saveEditTutor}
            className="glass-panel-strong w-full max-w-2xl rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain"
          >
            <button
              type="button"
              onClick={() => setEditTutor(null)}
              aria-label="Close"
              className={`btn-glass-3d absolute top-4 right-4 ${ICON_BTN}`}
            >
              <X className="w-4 h-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-[var(--text-primary)] pr-10">
              {bn ? 'টিউটর এডিট' : 'Edit Tutor'}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'নাম' : 'Name'}</label>
                <input type="text" required value={editTutor.name} onChange={(e) => setEditTutor({ ...editTutor, name: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'মোবাইল' : 'Phone'}</label>
                <input type="tel" value={editTutor.phone} onChange={(e) => setEditTutor({ ...editTutor, phone: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'জন্ম সাল' : 'Birth Year'}</label>
                <input type="number" min={1980} max={2012} value={editTutor.birthYear} onChange={(e) => setEditTutor({ ...editTutor, birthYear: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'ভেরিফিকেশন' : 'Verification'}</label>
                <select value={editTutor.verificationStatus} onChange={(e) => setEditTutor({ ...editTutor, verificationStatus: e.target.value as VerificationStatus })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  <option value="pending">pending</option>
                  <option value="approved">approved</option>
                  <option value="rejected">rejected</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'বর্ষ' : 'Year'}</label>
                <select value={editTutor.year} onChange={(e) => setEditTutor({ ...editTutor, year: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  {CMC_YEARS.map((y) => <option key={y.value} value={y.value}>{y.value}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'সেশন' : 'Session'}</label>
                <select value={editTutor.batch} onChange={(e) => setEditTutor({ ...editTutor, batch: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle">
                  {!sessionOptions.includes(editTutor.batch) && editTutor.batch && (
                    <option value={editTutor.batch}>{editTutor.batch}</option>
                  )}
                  {sessionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'কোর্স' : 'Course'}</label>
                <select value={editTutor.course} onChange={(e) => setEditTutor({ ...editTutor, course: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  {CMC_COURSES.map((c) => <option key={c.value} value={c.value}>{c.value}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'লিঙ্গ' : 'Gender'}</label>
                <select value={editTutor.gender} onChange={(e) => setEditTutor({ ...editTutor, gender: e.target.value as Gender })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  <option value="male">{bn ? 'পুরুষ' : 'Male'}</option>
                  <option value="female">{bn ? 'মহিলা' : 'Female'}</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'প্রত্যাশিত বেতন' : 'Expected Salary'}</label>
                <input type="number" min={0} max={100000} value={editTutor.expectedSalary} onChange={(e) => setEditTutor({ ...editTutor, expectedSalary: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'কুলডাউন' : 'Cooldown'}</label>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono-nums flex-1 truncate glass-subtle px-3 h-10 rounded-xl flex items-center">
                    {editTutor.cooldownUntilMs > nowMs
                      ? formatRemainingTime(editTutor.cooldownUntilMs - nowMs)
                      : bn ? 'নেই' : 'None'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditTutor({ ...editTutor, cooldownUntilMs: 0, activeApplicationId: '' })}
                    title={bn ? 'রিসেট' : 'Clear cooldown'}
                    className={`btn-glass-3d h-10 w-10 rounded-xl inline-flex items-center justify-center cursor-pointer`}
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium">{bn ? 'বিষয়সমূহ' : 'Subjects'}</p>
              <div className="flex flex-wrap gap-1.5">
                {subjectOptions.map((s) => {
                  const active = editTutor.subjects.includes(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() =>
                        setEditTutor({
                          ...editTutor,
                          subjects: active
                            ? editTutor.subjects.filter((x) => x !== s)
                            : [...editTutor.subjects, s].slice(0, 12),
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                        active ? 'btn-glass-primary' : 'btn-glass-3d text-[var(--text-secondary)]'
                      }`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium">{bn ? 'পছন্দের এলাকা' : 'Preferred Areas'}</p>
              <div className="flex flex-wrap gap-1.5">
                {areaOptions.map((a) => {
                  const active = editTutor.preferredAreas.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() =>
                        setEditTutor({
                          ...editTutor,
                          preferredAreas: active
                            ? editTutor.preferredAreas.filter((x) => x !== a)
                            : [...editTutor.preferredAreas, a].slice(0, 10),
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                        active ? 'btn-glass-primary' : 'btn-glass-3d text-[var(--text-secondary)]'
                      }`}
                    >
                      {a}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{bn ? 'অভিজ্ঞতা' : 'Experience'}</label>
              <textarea rows={2} value={editTutor.experience} onChange={(e) => setEditTutor({ ...editTutor, experience: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm glass-subtle" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">{bn ? 'বায়ো' : 'Bio'}</label>
              <textarea rows={2} value={editTutor.bio} onChange={(e) => setEditTutor({ ...editTutor, bio: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm glass-subtle" />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-glass)]">
              <button
                type="button"
                onClick={() => setEditTutor(null)}
                className="btn-glass-3d h-10 px-4 rounded-xl text-xs font-medium cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-glass-primary h-10 px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{busy ? '...' : bn ? 'সেভ' : 'Save'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* === EDIT TUITION MODAL === */}
      {editTuition && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setEditTuition(null); }}
        >
          <form
            onSubmit={saveEditTuition}
            className="glass-panel-strong w-full max-w-2xl rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain"
          >
            <button
              type="button"
              onClick={() => setEditTuition(null)}
              aria-label="Close"
              className={`btn-glass-3d absolute top-4 right-4 ${ICON_BTN}`}
            >
              <X className="w-4 h-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-[var(--text-primary)] pr-10">
              {bn ? 'টিউশন এডিট' : 'Edit Tuition'} #{editTuition.tuitionCode}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'স্ট্যাটাস' : 'Status'}</label>
                <select value={editTuition.status} onChange={(e) => setEditTuition({ ...editTuition, status: e.target.value as TuitionStatus })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  <option value="open">open</option>
                  <option value="matched">matched</option>
                  <option value="closed">closed</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'ম্যাচড টিউটর' : 'Matched Tutor'}</label>
                <select value={editTuition.acceptedTutorId} onChange={(e) => setEditTuition({ ...editTuition, acceptedTutorId: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  <option value="">{bn ? '— কেউ না —' : '— None —'}</option>
                  {tutors.map((x) => (
                    <option key={x.uid} value={x.uid}>{x.name} ({x.batch})</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'গার্ডিয়ানের নাম' : 'Guardian Name'}</label>
                <input type="text" value={editTuition.guardianName} onChange={(e) => setEditTuition({ ...editTuition, guardianName: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'গার্ডিয়ান ফোন' : 'Guardian Phone'}</label>
                <input type="tel" value={editTuition.guardianPhone} onChange={(e) => setEditTuition({ ...editTuition, guardianPhone: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'শিক্ষার্থীর নাম' : 'Student Name'}</label>
                <input type="text" value={editTuition.studentName} onChange={(e) => setEditTuition({ ...editTuition, studentName: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'স্কুল / কলেজ' : 'School'}</label>
                <input type="text" value={editTuition.studentSchool} onChange={(e) => setEditTuition({ ...editTuition, studentSchool: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'শ্রেণি' : 'Class'}</label>
                <select value={editTuition.studentClass} onChange={(e) => setEditTuition({ ...editTuition, studentClass: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'মাধ্যম' : 'Curriculum'}</label>
                <select value={editTuition.curriculum} onChange={(e) => setEditTuition({ ...editTuition, curriculum: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  {curriculumOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'এলাকা' : 'Area'}</label>
                <select value={editTuition.area} onChange={(e) => setEditTuition({ ...editTuition, area: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  {areaOptions.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'বেতন (৳)' : 'Salary (BDT)'}</label>
                <input type="number" min={500} max={200000} value={editTuition.salary} onChange={(e) => setEditTuition({ ...editTuition, salary: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'দিন/সপ্তাহ' : 'Days/wk'}</label>
                <input type="number" min={1} max={7} value={editTuition.daysPerWeek} onChange={(e) => setEditTuition({ ...editTuition, daysPerWeek: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'সময়কাল' : 'Duration'}</label>
                <input type="text" value={editTuition.duration} onChange={(e) => setEditTuition({ ...editTuition, duration: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'পছন্দের সময়' : 'Preferred Time'}</label>
                <input type="text" value={editTuition.preferredTime} onChange={(e) => setEditTuition({ ...editTuition, preferredTime: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'টিউটর পছন্দ' : 'Gender Pref'}</label>
                <select value={editTuition.genderPreference} onChange={(e) => setEditTuition({ ...editTuition, genderPreference: e.target.value as GenderPreference })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  <option value="any">any</option>
                  <option value="male">male</option>
                  <option value="female">female</option>
                </select>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs font-medium">{bn ? 'ল্যান্ডমার্ক' : 'Landmark Hint'}</label>
                <input type="text" value={editTuition.addressHint} onChange={(e) => setEditTuition({ ...editTuition, addressHint: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs font-medium">{bn ? 'পূর্ণ ঠিকানা (গোপন)' : 'Full Address (Private)'}</label>
                <input type="text" value={editTuition.fullAddress} onChange={(e) => setEditTuition({ ...editTuition, fullAddress: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Latitude</label>
                <input type="text" value={editTuition.locationLat} onChange={(e) => setEditTuition({ ...editTuition, locationLat: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Longitude</label>
                <input type="text" value={editTuition.locationLng} onChange={(e) => setEditTuition({ ...editTuition, locationLng: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle" />
              </div>
              <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={editTuition.salaryNegotiable} onChange={(e) => setEditTuition({ ...editTuition, salaryNegotiable: e.target.checked })} className="accent-[var(--accent)]" />
                  <span>{bn ? 'আলোচনাসাপেক্ষ' : 'Salary negotiable'}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={editTuition.contactConfirmed} onChange={(e) => setEditTuition({ ...editTuition, contactConfirmed: e.target.checked })} className="accent-[var(--accent)]" />
                  <span>{bn ? 'যোগাযোগ নিশ্চিত' : 'Contact confirmed'}</span>
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium">{bn ? 'বিষয়সমূহ' : 'Subjects'}</p>
              <div className="flex flex-wrap gap-1.5">
                {subjectOptions.map((s) => {
                  const active = editTuition.subjects.includes(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? editTuition.subjects.filter((x) => x !== s)
                          : [...editTuition.subjects, s].slice(0, 12);
                        if (next.length > 0) setEditTuition({ ...editTuition, subjects: next });
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                        active ? 'btn-glass-primary' : 'btn-glass-3d text-[var(--text-secondary)]'
                      }`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{bn ? 'নোটস' : 'Notes'}</label>
              <textarea rows={2} value={editTuition.notes} onChange={(e) => setEditTuition({ ...editTuition, notes: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm glass-subtle" />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-glass)]">
              <button type="button" onClick={() => setEditTuition(null)} className="btn-glass-3d h-10 px-4 rounded-xl cursor-pointer">
                <X className="w-4 h-4" />
              </button>
              <button type="submit" disabled={busy} className="btn-glass-primary h-10 px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{busy ? '...' : bn ? 'সেভ' : 'Save'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* === EDIT APPLICATION / TRANSACTION MODAL === */}
      {editApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setEditApp(null); }}
        >
          <form
            onSubmit={saveEditApp}
            className="glass-panel-strong w-full max-w-lg rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain"
          >
            <button type="button" onClick={() => setEditApp(null)} aria-label="Close" className={`btn-glass-3d absolute top-4 right-4 ${ICON_BTN}`}>
              <X className="w-4 h-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-[var(--text-primary)] pr-10">
              {bn ? 'লেনদেন / আবেদন এডিট' : 'Edit Transaction'}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'স্ট্যাটাস' : 'Status'}</label>
                <select value={editApp.status} onChange={(e) => setEditApp({ ...editApp, status: e.target.value as ApplicationStatus })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle">
                  <option value="pending">pending</option>
                  <option value="accepted">accepted</option>
                  <option value="declined">declined</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'টিউটর ফোন (শেয়ার্ড)' : 'Tutor Phone Shared'}</label>
                <input type="tel" value={editApp.tutorPhoneShared} onChange={(e) => setEditApp({ ...editApp, tutorPhoneShared: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'গার্ডিয়ান নাম (শেয়ার্ড)' : 'Guardian Name Shared'}</label>
                <input type="text" value={editApp.guardianNameShared} onChange={(e) => setEditApp({ ...editApp, guardianNameShared: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bn ? 'গার্ডিয়ান ফোন (শেয়ার্ড)' : 'Guardian Phone Shared'}</label>
                <input type="tel" value={editApp.guardianPhoneShared} onChange={(e) => setEditApp({ ...editApp, guardianPhoneShared: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle" />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs font-medium">{bn ? 'গার্ডিয়ান ঠিকানা (শেয়ার্ড)' : 'Guardian Address Shared'}</label>
                <input type="text" value={editApp.guardianAddressShared} onChange={(e) => setEditApp({ ...editApp, guardianAddressShared: e.target.value })} className="w-full h-10 px-3 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs font-medium">{bn ? 'বার্তা' : 'Message'}</label>
                <textarea rows={2} value={editApp.message} onChange={(e) => setEditApp({ ...editApp, message: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm glass-subtle" />
              </div>
              <div className="sm:col-span-2 flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={editApp.contactConfirmed} onChange={(e) => setEditApp({ ...editApp, contactConfirmed: e.target.checked })} className="accent-[var(--accent)]" />
                  <span>{bn ? 'যোগাযোগ নিশ্চিত' : 'Contact confirmed'}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={editApp.syncTuitionAndTutor} onChange={(e) => setEditApp({ ...editApp, syncTuitionAndTutor: e.target.checked })} className="accent-[var(--accent)]" />
                  <span>{bn ? 'টিউশন ও টিউটর সিঙ্ক' : 'Sync tuition & tutor'}</span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-glass)]">
              <button type="button" onClick={() => setEditApp(null)} className="btn-glass-3d h-10 px-4 rounded-xl cursor-pointer">
                <X className="w-4 h-4" />
              </button>
              <button type="submit" disabled={busy} className="btn-glass-primary h-10 px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{busy ? '...' : bn ? 'সেভ' : 'Save'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* === CONFIRM DELETE / WIPE MODAL === */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 sm:backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setConfirmDelete(null); }}
        >
          <div className="glass-panel-strong w-full max-w-sm rounded-3xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-red-700">
              <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold">
                {confirmDelete.type === 'wipe_all'
                  ? bn ? 'সব ডেটা স্থায়ীভাবে মুছবেন?' : 'Wipe ALL Data?'
                  : bn ? 'স্থায়ীভাবে মুছে ফেলবেন?' : 'Delete Permanently?'}
              </h2>
            </div>

            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {confirmDelete.type === 'tutor' &&
                (bn
                  ? `"${confirmDelete.tutor.name}" এর প্রোফাইল, ডকুমেন্ট, লগইন অ্যাকাউন্ট ও সকল আবেদন স্থায়ীভাবে মুছে যাবে।`
                  : `Permanently delete tutor "${confirmDelete.tutor.name}", documents, auth login, and all their applications.`)}
              {confirmDelete.type === 'tuition' &&
                (bn
                  ? `টিউশন #${getTuitionCode(confirmDelete.tuition)} এর পাবলিক, প্রাইভেট কপি, নোটিফিকেশন ও সকল আবেদন স্থায়ীভাবে মুছে যাবে।`
                  : `Permanently delete tuition #${getTuitionCode(confirmDelete.tuition)}, private copy, notifications, and all related applications.`)}
              {confirmDelete.type === 'app' &&
                (bn
                  ? `"${confirmDelete.app.tutorName}" এর আবেদনটি সকল স্থান থেকে স্থায়ীভাবে মুছে যাবে।`
                  : `Permanently delete "${confirmDelete.app.tutorName}"'s application from all records.`)}
              {confirmDelete.type === 'wipe_all' &&
                (bn
                  ? 'নিশ্চিত করতে নিচে DELETE লিখুন। এটি আর ফেরত আনা যাবে না।'
                  : 'Type DELETE below to permanently remove all tutors, tuitions, accounts, applications, and notifications.')}
            </p>

            {confirmDelete.type === 'wipe_all' && (
              <input
                type="text"
                value={wipeConfirmText}
                onChange={(e) => setWipeConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full h-10 px-3 rounded-xl text-sm font-mono-nums glass-subtle border border-red-300"
              />
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="btn-glass-3d h-10 px-4 rounded-xl text-xs font-medium cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  (confirmDelete.type === 'wipe_all' &&
                    wipeConfirmText.trim().toUpperCase() !== 'DELETE')
                }
                onClick={() => void executeConfirmDelete()}
                className="btn-glass-danger h-10 px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>{busy ? '...' : bn ? 'মুছুন' : 'Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === FULL TUITION DATA MODAL === */}
      {inspectTuition && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setInspectTuition(null); }}
        >
          <div className="glass-panel-strong w-full max-w-xl rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain">
            <button type="button" onClick={() => setInspectTuition(null)} aria-label="Close tuition detail" className={`btn-glass-3d absolute top-4 right-4 ${ICON_BTN}`}>
              <X className="w-4 h-4" />
            </button>
            <div className="space-y-1 pr-10">
              <p className="text-xs font-medium text-[var(--accent)]">
                <span className="font-mono-nums">#{getTuitionCode(inspectTuition)}</span> · {inspectTuition.status.toUpperCase()} · {inspectTuition.area}
              </p>
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                {inspectTuition.studentClass} · {inspectTuition.curriculum}
              </h2>
            </div>

            <ShareLinkBar
              url={buildTuitionShareUrl(inspectTuition.id, getTuitionCode(inspectTuition))}
              lang={lang}
              label={`#${getTuitionCode(inspectTuition)}`}
            />

            <div className="glass-subtle rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <p><strong>Guardian:</strong> {inspectTuition.guardianName || '—'}</p>
              <p>
                <strong>Phone:</strong>{' '}
                {inspectTuition.guardianPhone ? (
                  <a href={toTelHref(inspectTuition.guardianPhone)} className="font-mono-nums text-[var(--accent)] hover:underline inline-flex items-center gap-1">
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
              <p><strong>Salary:</strong> {formatCurrencyBDT(inspectTuition.salary, lang)}{inspectTuition.salaryNegotiable ? ' (Neg.)' : ''}</p>
              <p className="sm:col-span-2"><strong>Landmark:</strong> {inspectTuition.addressHint || '—'}</p>
              <p className="sm:col-span-2"><strong>Full Address:</strong> {inspectTuition.fullAddress || '—'}</p>
              {typeof inspectTuition.locationLat === 'number' && typeof inspectTuition.locationLng === 'number' && (
                <p className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1">
                  <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                  <span className="font-mono-nums">
                    {formatCoordinates(inspectTuition.locationLat, inspectTuition.locationLng)}
                    {inspectTuition.locationAccuracy ? ` (±${inspectTuition.locationAccuracy}m)` : ''}
                  </span>
                  <a href={buildGoogleMapsUrl(inspectTuition.locationLat, inspectTuition.locationLng)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline">
                    Maps <ExternalLink className="w-3 h-3" aria-hidden="true" />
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

      {/* === TUTOR DOCUMENTS MODAL === */}
      {inspectDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setInspectDoc(null); }}
        >
          <div className="glass-panel-strong w-full max-w-2xl rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain">
            <button type="button" onClick={() => setInspectDoc(null)} aria-label="Close document preview" className={`btn-glass-3d absolute top-4 right-4 ${ICON_BTN}`}>
              <X className="w-4 h-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-[var(--text-primary)] pr-10">
              {t.admin.docsModalTitle} — {inspectDoc.tutor.name}
            </h2>
            <p className="text-sm font-mono-nums text-[var(--text-secondary)]">
              {inspectDoc.doc.phone} · {inspectDoc.doc.birthYear}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">Student ID</p>
                {inspectDoc.doc.studentIdImage ? (
                  <img src={inspectDoc.doc.studentIdImage} alt="Student ID document" className="w-full rounded-xl border border-[var(--border-glass)]" />
                ) : (
                  <div className="glass-subtle rounded-xl p-6 text-center text-xs text-[var(--text-muted)]">—</div>
                )}
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">NID Card</p>
                {inspectDoc.doc.nidImage ? (
                  <img src={inspectDoc.doc.nidImage} alt="NID document" className="w-full rounded-xl border border-[var(--border-glass)]" />
                ) : (
                  <div className="glass-subtle rounded-xl p-6 text-center text-xs text-[var(--text-muted)]">—</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
