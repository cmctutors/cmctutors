import React, { useEffect, useState } from 'react';
import { Clock, Crop, MapPin, MessageCircle, Phone, PhoneCall, ShieldCheck, Trash2, Upload, User } from 'lucide-react';
import {
  Gender,
  Language,
  SiteCatalog,
  TuitionApplication,
  TutorDocument,
  TutorProfile,
  TutorSession,
} from '../types';
import { useSiteCopy } from '../i18n/SiteContentContext';
import {
  CHATTOGRAM_AREAS,
  CMC_COURSES,
  CMC_SESSIONS,
  CMC_YEARS,
  SUBJECT_OPTIONS,
} from '../data/seed';
import { compressImageFile, estimateDataUrlBytes, formatBytes } from '../utils/imageCompress';
import {
  canTutorApplyWithDocs,
  CooldownState,
  formatCurrencyBDT,
  formatRemainingTime,
  isContactWindowExpired,
  normalizeBdPhone,
  normalizeCourseLabel,
  toTelHref,
  toWhatsAppHref,
  validateTutorProfileInput,
} from '../utils/rules';
import { buildGoogleMapsUrl, DetectedLocation } from '../utils/location';
import { ImageCropModal } from './ImageCropModal';

interface TutorDashboardProps {
  lang: Language;
  tutorSession: TutorSession | null;
  tutorProfile: TutorProfile | null;
  tutorDoc: TutorDocument | null;
  applications: TuitionApplication[];
  cooldown?: CooldownState;
  nowMs: number;
  userLocation?: DetectedLocation | null;
  catalog?: SiteCatalog;
  onRequireAuth: () => void;
  onSaveProfile: (params: {
    name: string;
    phone: string;
    year: string;
    batch: string;
    course: string;
    subjects: string[];
    experience: string;
    preferredAreas: string[];
    expectedSalary: number;
    gender: Gender;
    bio: string;
    photoUrl: string;
    birthYear: number;
    studentIdImage: string;
    nidImage: string;
    locationNearestArea?: string;
    locationUpdatedAtMs?: number;
  }) => Promise<void>;
  onUploadVerificationDoc: (
    kind: 'studentId' | 'nid',
    dataUrl: string,
    phoneOverride?: string,
    birthYearOverride?: number
  ) => Promise<void>;
  onSharePhone: (application: TuitionApplication, phone: string) => Promise<void>;
  onConfirmContact: (application: TuitionApplication) => Promise<void>;
}

export const TutorDashboard: React.FC<TutorDashboardProps> = ({
  lang,
  tutorSession,
  tutorProfile,
  tutorDoc,
  applications,
  nowMs,
  userLocation,
  catalog,
  onRequireAuth,
  onSaveProfile,
  onUploadVerificationDoc,
  onSharePhone,
  onConfirmContact,
}) => {
  const t = useSiteCopy(lang);
  const bn = lang === 'bn';
  const [tab, setTab] = useState<'profile' | 'apps'>('profile');

  const [name, setName] = useState(tutorProfile?.name ?? tutorSession?.name ?? '');
  const [phone, setPhone] = useState(tutorDoc?.phone ?? '');
  const [year, setYear] = useState(tutorProfile?.year ?? CMC_YEARS[2].value);
  const [batch, setBatch] = useState(tutorProfile?.batch ?? '2023-24');
  const [course, setCourse] = useState(
    normalizeCourseLabel(tutorProfile?.course) || CMC_COURSES[0].value
  );
  const [gender, setGender] = useState<Gender>(tutorProfile?.gender ?? 'male');
  const [birthYear, setBirthYear] = useState<number>(tutorDoc?.birthYear ?? 2002);
  const [expectedSalary, setExpectedSalary] = useState<number>(tutorProfile?.expectedSalary ?? 8000);
  const [subjects, setSubjects] = useState<string[]>(tutorProfile?.subjects ?? ['Biology', 'Chemistry']);
  const [preferredAreas, setPreferredAreas] = useState<string[]>(
    tutorProfile?.preferredAreas ?? ['Panchlaish', 'Chawkbazar']
  );
  const [experience, setExperience] = useState(tutorProfile?.experience ?? '');
  const [photoUrl, setPhotoUrl] = useState(tutorProfile?.photoUrl ?? '');
  const [studentIdImage, setStudentIdImage] = useState(tutorDoc?.studentIdImage ?? '');
  const [nidImage, setNidImage] = useState(tutorDoc?.nidImage ?? '');

  const [compressingKey, setCompressingKey] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [avatarNote, setAvatarNote] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (tutorProfile) {
      setName(tutorProfile.name);
      setYear(tutorProfile.year);
      setBatch(tutorProfile.batch);
      setCourse(normalizeCourseLabel(tutorProfile.course) || CMC_COURSES[0].value);
      setGender(tutorProfile.gender);
      setExpectedSalary(tutorProfile.expectedSalary);
      setSubjects(tutorProfile.subjects);
      setPreferredAreas(tutorProfile.preferredAreas);
      setExperience(tutorProfile.experience);
      setPhotoUrl(tutorProfile.photoUrl);
    } else if (tutorSession && !name) {
      setName(tutorSession.name);
    }
  }, [tutorProfile, tutorSession]);

  useEffect(() => {
    if (tutorDoc) {
      setPhone(tutorDoc.phone);
      setBirthYear(tutorDoc.birthYear);
      setStudentIdImage(tutorDoc.studentIdImage);
      setNidImage(tutorDoc.nidImage);
    }
  }, [tutorDoc]);

  const toggleItem = (list: string[], item: string, setter: (v: string[]) => void, max: number) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : list.length < max ? [...list, item] : list);
  };

  const handleAvatarSelect = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrors((prev) => ({
        ...prev,
        avatar: bn ? 'শুধুমাত্র ছবি ফাইল আপলোড করুন।' : 'Only image files are supported.',
      }));
      return;
    }
    setErrors((prev) => ({ ...prev, avatar: '' }));
    setAvatarNote(null);
    setCropSrc(null);
    setCropFile(file);
    setCropOpen(true);
  };

  const handleCloseCropper = () => {
    setCropOpen(false);
    setCropFile(null);
    setCropSrc(null);
  };

  const handleApplyAvatarCrop = (
    croppedDataUrl: string,
    meta: { width: number; height: number; sizeBytes: number }
  ) => {
    setPhotoUrl(croppedDataUrl);
    setErrors((prev) => ({ ...prev, avatar: '' }));
    setAvatarNote(
      bn
        ? `1:1 ছবি প্রস্তুত (${meta.width}×${meta.height}, ${formatBytes(meta.sizeBytes)}) — সেভ বাটনে ক্লিক করুন।`
        : `1:1 photo ready (${meta.width}×${meta.height}, ${formatBytes(meta.sizeBytes)}) — click Save to apply.`
    );
    handleCloseCropper();
  };

  const handleImageUpload = async (
    file: File | undefined,
    kind: 'studentId' | 'nid'
  ) => {
    if (!file) return;
    setCompressingKey(kind);
    setErrors((prev) => ({ ...prev, [kind]: '' }));
    try {
      const result = await compressImageFile(file, {
        maxWidth: 960,
        maxHeight: 720,
        targetMaxBytes: 180_000,
      });
      if (kind === 'studentId') setStudentIdImage(result.dataUrl);
      if (kind === 'nid') setNidImage(result.dataUrl);
      if (tutorSession) {
        await onUploadVerificationDoc(
          kind,
          result.dataUrl,
          phone,
          Number(birthYear)
        );
        setSavedMsg(
          tutorProfile?.verificationStatus === 'rejected'
            ? 'Document uploaded.'
            : 'Uploaded & auto-verified!'
        );
      }
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        [kind]: err instanceof Error ? err.message : 'Image upload failed.',
      }));
    } finally {
      setCompressingKey(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    if (!tutorSession) {
      onRequireAuth();
      return;
    }

    const validation = validateTutorProfileInput(
      {
        name,
        phone,
        year,
        batch,
        course,
        subjects,
        experience,
        birthYear: Number(birthYear),
        studentIdImage,
        nidImage,
      },
      lang
    );

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      await onSaveProfile({
        name,
        phone: normalizeBdPhone(phone),
        year,
        batch,
        course: normalizeCourseLabel(course) || CMC_COURSES[0].value,
        subjects,
        experience,
        preferredAreas,
        expectedSalary: Number(expectedSalary),
        gender,
        bio: tutorProfile?.bio ?? '',
        photoUrl,
        birthYear: Number(birthYear),
        studentIdImage,
        nidImage,
        ...(userLocation?.nearestArea
          ? {
              locationNearestArea: userLocation.nearestArea,
              locationUpdatedAtMs: userLocation.capturedAtMs,
            }
          : {}),
      });
      setSavedMsg(t.tutorDash.savedSuccess);
    } catch (err) {
      setErrors({ submit: err instanceof Error ? err.message : 'Failed to save profile.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
          {t.tutorDash.title}
        </h1>
        {(userLocation?.nearestArea || tutorProfile?.locationNearestArea) && (
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)]">
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{userLocation?.nearestArea || tutorProfile?.locationNearestArea}</span>
          </p>
        )}
      </div>

      {!tutorSession && (
        <div className="glass-panel-strong rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {bn ? 'মোবাইল ও পিন দিয়ে লগইন করুন।' : 'Sign in with Mobile & PIN.'}
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="btn-glass-primary px-5 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {bn ? 'টিউটর লগইন' : 'Tutor Login'}
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl glass-subtle max-w-full">
        <button
          type="button"
          onClick={() => setTab('profile')}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap cursor-pointer ${
            tab === 'profile'
              ? 'btn-glass-primary'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          {t.tutorDash.tabProfile}
        </button>
        <button
          type="button"
          onClick={() => setTab('apps')}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap cursor-pointer ${
            tab === 'apps'
              ? 'btn-glass-primary'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          {t.tutorDash.tabApps} ({applications.length})
        </button>
      </div>

      {savedMsg && (
        <div className="glass-panel rounded-xl px-4 py-3 text-sm text-[var(--accent)] font-medium">
          {savedMsg}
        </div>
      )}

      {tab === 'profile' && (
        <form onSubmit={handleSave} className="space-y-6">
          <div className="glass-panel rounded-3xl p-5 sm:p-7 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {t.tutorDash.avatarTitle}
            </h2>

            <div className="flex flex-wrap items-center gap-4">
              {photoUrl ? (
                <img
                  src={photoUrl}
                  alt="Uploaded tutor portrait"
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-2xl object-cover object-top border border-[var(--border-glass)]"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl glass-subtle border border-[var(--border-glass)] flex items-center justify-center text-[var(--text-muted)]">
                  <User className="w-8 h-8" aria-hidden="true" />
                </div>
              )}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="btn-glass-3d min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.tutorDash.uploadAvatar}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const selected = e.target.files?.[0];
                        e.target.value = '';
                        handleAvatarSelect(selected);
                      }}
                    />
                  </label>

                  {photoUrl && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setErrors((prev) => ({ ...prev, avatar: '' }));
                          setCropFile(null);
                          setCropSrc(photoUrl);
                          setCropOpen(true);
                        }}
                        className="btn-glass-3d min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                      >
                        <Crop className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{bn ? '1:1 ক্রপ' : 'Crop 1:1'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoUrl('');
                          setAvatarNote(null);
                        }}
                        aria-label={bn ? 'ছবি মুছুন' : 'Remove photo'}
                        className="btn-glass-3d min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>

                <p className="text-xs text-[var(--text-muted)]">
                  {bn
                    ? 'আপলোডের পর 1:1 বর্গাকারে রিসাইজ ও ক্রপ করতে পারবেন।'
                    : 'Auto 1:1 square crop & resize before saving.'}
                </p>
                {avatarNote && (
                  <p className="text-xs font-medium text-[var(--accent)]">{avatarNote}</p>
                )}
                {errors.avatar && <p className="text-xs text-red-700">{errors.avatar}</p>}
              </div>
            </div>
          </div>

          <div className="glass-panel rounded-3xl p-5 sm:p-8 space-y-5">
            <div className="glass-subtle rounded-xl px-4 py-3 text-xs font-medium text-[var(--accent)]">
              {t.tutorDash.collegeNotice}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="t-name" className="text-sm font-medium text-[var(--text-primary)]">
                  {t.tutorDash.fullName} *
                </label>
                <input
                  id="t-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                />
                {errors.name && <p className="text-xs text-red-700">{errors.name}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="t-phone" className="text-sm font-medium text-[var(--text-primary)]">
                  {t.tutorDash.mobile} *
                </label>
                <input
                  id="t-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
                />
                {errors.phone && <p className="text-xs text-red-700">{errors.phone}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="t-year" className="text-sm font-medium text-[var(--text-primary)]">
                  {t.tutorDash.year} *
                </label>
                <select
                  id="t-year"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                >
                  {CMC_YEARS.map((y) => (
                    <option key={y.value} value={y.value}>
                      {bn ? y.bn : y.en}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="t-course" className="text-sm font-medium text-[var(--text-primary)]">
                  {t.tutorDash.course} *
                </label>
                <select
                  id="t-course"
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                >
                  {CMC_COURSES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {bn ? c.bn : c.en}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="t-batch" className="text-sm font-medium text-[var(--text-primary)]">
                  {t.tutorDash.batch}
                </label>
                <select
                  id="t-batch"
                  value={batch}
                  onChange={(e) => setBatch(e.target.value)}
                  className="filter-select w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)] cursor-pointer"
                >
                  {batch && !(catalog?.sessions ?? [...CMC_SESSIONS]).includes(batch) && (
                    <option value={batch}>{batch}</option>
                  )}
                  {(catalog?.sessions ?? [...CMC_SESSIONS]).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="t-birth" className="text-sm font-medium text-[var(--text-primary)]">
                  {t.tutorDash.birthYear} *
                </label>
                <input
                  id="t-birth"
                  type="number"
                  min={1980}
                  max={2012}
                  value={birthYear}
                  onChange={(e) => setBirthYear(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
                />
                {errors.birthYear && (
                  <p className="text-xs text-red-700">{errors.birthYear}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="t-gender" className="text-sm font-medium text-[var(--text-primary)]">
                  {t.tutorDash.gender}
                </label>
                <select
                  id="t-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as Gender)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
                >
                  <option value="male">{bn ? 'পুরুষ' : 'Male'}</option>
                  <option value="female">{bn ? 'মহিলা' : 'Female'}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="t-salary" className="text-sm font-medium text-[var(--text-primary)]">
                  {t.tutorDash.expectedSalary}
                </label>
                <input
                  id="t-salary"
                  type="number"
                  min={0}
                  max={100000}
                  value={expectedSalary}
                  onChange={(e) => setExpectedSalary(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-base sm:text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-sm font-medium text-[var(--text-primary)] block">
                {t.tutorDash.subjects}
              </span>
              <div className="flex flex-wrap gap-2">
                {(catalog?.subjects ?? SUBJECT_OPTIONS).map((subj) => {
                  const active = subjects.includes(subj);
                  return (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => toggleItem(subjects, subj, setSubjects, 12)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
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

            <div className="space-y-2">
              <span className="text-sm font-medium text-[var(--text-primary)] block">
                {t.tutorDash.preferredAreas}
              </span>
              <div className="flex flex-wrap gap-2">
                {(catalog?.areas ?? CHATTOGRAM_AREAS).map((a) => {
                  const active = preferredAreas.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleItem(preferredAreas, a, setPreferredAreas, 10)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                        active
                          ? 'btn-glass-primary'
                          : 'btn-glass-3d text-[var(--text-secondary)]'
                      }`}
                    >
                      {a}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="t-exp" className="block text-sm font-medium text-[var(--text-primary)]">
                <span>Experience &amp; Tutoring Methods</span>{' '}
                <span className="text-xs font-normal text-[var(--text-muted)]">
                  (Present it nicely — guardians will see this)
                </span>
              </label>
              <textarea
                id="t-exp"
                rows={4}
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
                placeholder="e.g. 2 years teaching HSC Biology & Chemistry. Focus on concept clarity, board exam prep, and weekly quizzes."
                className="w-full px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)]"
              />
              {errors.experience && (
                <p className="text-xs text-red-700">{errors.experience}</p>
              )}
            </div>
          </div>

          <div
            id="id-verification"
            className="glass-panel rounded-3xl p-5 sm:p-8 space-y-5 scroll-mt-24"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  {t.tutorDash.docsTitle}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {t.tutorDash.docsSubtitle}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold ${
                  tutorProfile?.verified || tutorProfile?.verificationStatus === 'approved'
                    ? 'bg-emerald-500/15 text-emerald-800'
                    : tutorProfile?.verificationStatus === 'rejected'
                    ? 'bg-red-500/15 text-red-800'
                    : 'bg-amber-500/15 text-amber-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {tutorProfile?.verified || tutorProfile?.verificationStatus === 'approved'
                    ? 'Verified'
                    : tutorProfile?.verificationStatus === 'rejected'
                    ? 'Rejected'
                    : 'Required to Apply'}
                </span>
              </span>
            </div>

            {!canTutorApplyWithDocs(
              studentIdImage,
              nidImage,
              tutorProfile?.verificationStatus
            ) && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-4 py-3 text-xs font-medium text-amber-950">
                {tutorProfile?.verificationStatus === 'rejected'
                  ? bn
                    ? 'আপনার ডকুমেন্ট বাতিল হয়েছে। আবেদন করতে অ্যাডমিনের সাথে যোগাযোগ করুন।'
                    : 'Your verification was rejected. Please contact admin to re-enable applying.'
                  : bn
                    ? 'টিউশনে আবেদন করতে নিচে Student ID অথবা NID / Birth Certificate আপলোড করুন।'
                    : 'Upload your Student ID Card or NID / Birth Certificate below to unlock applying for tuitions.'}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="glass-subtle rounded-2xl p-4 space-y-3">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Student ID Card or Any Proof
                </p>
                {studentIdImage && (
                  <div className="space-y-1">
                    <img
                      src={studentIdImage}
                      alt="Uploaded Student ID Card or Any Proof"
                      className="w-full h-36 object-cover rounded-xl border border-[var(--border-glass)]"
                    />
                    <p className="text-xs font-mono-nums text-[var(--accent)]">
                      Ready ({formatBytes(estimateDataUrlBytes(studentIdImage))})
                    </p>
                  </div>
                )}
                <label className="btn-glass-3d min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{compressingKey === 'studentId' ? 'Uploading...' : 'Select'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => handleImageUpload(e.target.files?.[0], 'studentId')}
                  />
                </label>
                {errors.studentId && (
                  <p className="text-xs text-red-700">{errors.studentId}</p>
                )}
              </div>

              <div className="glass-subtle rounded-2xl p-4 space-y-3">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  NID or Birth Certificate
                </p>
                {nidImage && (
                  <div className="space-y-1">
                    <img
                      src={nidImage}
                      alt="Uploaded NID or Birth Certificate"
                      className="w-full h-36 object-cover rounded-xl border border-[var(--border-glass)]"
                    />
                    <p className="text-xs font-mono-nums text-[var(--accent)]">
                      Ready ({formatBytes(estimateDataUrlBytes(nidImage))})
                    </p>
                  </div>
                )}
                <label className="btn-glass-3d min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{compressingKey === 'nid' ? 'Uploading...' : 'Select'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => handleImageUpload(e.target.files?.[0], 'nid')}
                  />
                </label>
                {errors.nid && <p className="text-xs text-red-700">{errors.nid}</p>}
              </div>
            </div>
          </div>

          {errors.submit && <p className="text-xs text-red-700">{errors.submit}</p>}

          <button
            type="submit"
            disabled={saving}
            className="btn-glass-primary min-h-[46px] px-7 py-3 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            {saving ? t.tutorDash.saving : t.tutorDash.saveBtn}
          </button>
        </form>
      )}

      {tab === 'apps' && (
        <div className="space-y-4">
          {applications.length === 0 ? (
            <div className="glass-panel rounded-2xl p-10 text-center text-sm text-[var(--text-secondary)]">
              {t.tutorDash.noApps}
            </div>
          ) : (
            applications.map((app) => {
              const isAccepted = app.status === 'accepted';
              const contactExpired = isContactWindowExpired(app, nowMs);
              const remainingMs =
                isAccepted &&
                !app.contactConfirmed &&
                typeof app.contactWindowUntilMs === 'number' &&
                app.contactWindowUntilMs > nowMs
                  ? app.contactWindowUntilMs - nowMs
                  : 0;
              const guardianTelHref = toTelHref(app.guardianPhoneShared);
              const guardianWaHref = toWhatsAppHref(
                app.guardianPhoneShared,
                `Hello, I am ${tutorSession?.name || 'a CMC tutor'}. You approved my tuition application on CMC Tutors.`
              );
              const mapsUrl = buildGoogleMapsUrl(app.guardianLatShared, app.guardianLngShared);

              return (
                <article key={app.id} className="glass-panel list-card-perf rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                        {app.tuitionTitle}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        {isAccepted
                          ? t.guardianDash.acceptedLabel
                          : app.status === 'declined'
                          ? bn
                            ? 'ডিক্লাইনড — টিউশনটি হাইড হয়েছে'
                            : 'Declined — hidden from board'
                          : t.guardianDash.pendingLabel}
                      </p>
                    </div>

                    {isAccepted && !app.tutorPhoneShared && tutorDoc?.phone && (
                      <button
                        type="button"
                        onClick={() => {
                          void onSharePhone(app, tutorDoc.phone).catch((err) => {
                            setErrors({
                              submit:
                                err instanceof Error ? err.message : 'Could not share phone.',
                            });
                          });
                        }}
                        className="btn-glass-3d inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.tutorDash.sharePhoneBtn}</span>
                      </button>
                    )}
                  </div>

                  {/* 24h Contact Window Timer */}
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
                          onClick={() => void onConfirmContact(app)}
                          className="btn-glass-primary px-3.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer"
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

                  {/* Full Guardian Requirement Profile + Call & Map Button on Accept */}
                  {isAccepted && (
                    <div className="glass-subtle rounded-2xl p-4 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="font-semibold text-[var(--accent)]">
                            {app.guardianNameShared
                              ? app.guardianNameShared
                              : bn
                              ? 'গার্ডিয়ানের নম্বর'
                              : 'Guardian Phone'}
                          </p>
                          <p className="font-mono-nums text-base font-bold text-[var(--text-primary)]">
                            {app.guardianPhoneShared || (bn ? 'পাওয়া যায়নি' : 'Not available')}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {mapsUrl && (
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-glass-3d inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--text-primary)]"
                            >
                              <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                              <span>{bn ? 'ম্যাপ' : 'Maps'}</span>
                            </a>
                          )}
                          {guardianWaHref && (
                            <a
                              href={guardianWaHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-glass-3d inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-emerald-800"
                            >
                              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          {guardianTelHref && (
                            <a
                              href={guardianTelHref}
                              onClick={() => {
                                if (!app.contactConfirmed) {
                                  void onConfirmContact(app);
                                }
                              }}
                              className="btn-glass-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold"
                            >
                              <PhoneCall className="w-4 h-4" aria-hidden="true" />
                              <span>{bn ? 'কল করুন' : 'Call Now'}</span>
                            </a>
                          )}
                        </div>
                      </div>

                      {app.guardianAddressShared && (
                        <p className="pt-2 border-t border-[var(--border-glass)]">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {bn ? 'ঠিকানা: ' : 'Address: '}
                          </span>
                          <span className="text-[var(--text-secondary)]">
                            {app.guardianAddressShared}
                          </span>
                        </p>
                      )}

                      <div className="pt-2 border-t border-[var(--border-glass)] grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[var(--text-secondary)]">
                        {app.tuitionClass && (
                          <p>
                            <span className="font-semibold text-[var(--text-primary)]">
                              {bn ? 'শ্রেণি: ' : 'Class: '}
                            </span>
                            {app.tuitionClass}
                            {app.tuitionCurriculum ? ` (${app.tuitionCurriculum})` : ''}
                          </p>
                        )}
                        {app.tuitionArea && (
                          <p>
                            <span className="font-semibold text-[var(--text-primary)]">
                              {bn ? 'এলাকা: ' : 'Area: '}
                            </span>
                            {app.tuitionArea}
                            {app.tuitionAddressHint ? `, ${app.tuitionAddressHint}` : ''}
                          </p>
                        )}
                        {app.tuitionSubjects && app.tuitionSubjects.length > 0 && (
                          <p>
                            <span className="font-semibold text-[var(--text-primary)]">
                              {bn ? 'বিষয়: ' : 'Subjects: '}
                            </span>
                            {app.tuitionSubjects.join(', ')}
                          </p>
                        )}
                        {typeof app.tuitionSalary === 'number' && app.tuitionSalary > 0 && (
                          <p className="font-mono-nums">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {bn ? 'সম্মানী: ' : 'Salary: '}
                            </span>
                            {formatCurrencyBDT(app.tuitionSalary, lang)}
                            {app.tuitionSalaryNegotiable ? (bn ? ' (আলোচনাসাপেক্ষ)' : ' (Neg.)') : ''}
                          </p>
                        )}
                        {app.tuitionDaysPerWeek && (
                          <p>
                            <span className="font-semibold text-[var(--text-primary)]">
                              {bn ? 'সময়সূচি: ' : 'Schedule: '}
                            </span>
                            {app.tuitionDaysPerWeek} {t.tuitionBoard.daysWeek}
                            {app.tuitionDuration ? ` · ${app.tuitionDuration}` : ''}
                          </p>
                        )}
                        {app.tuitionPreferredTime && (
                          <p>
                            <span className="font-semibold text-[var(--text-primary)]">
                              {bn ? 'সময়: ' : 'Time: '}
                            </span>
                            {app.tuitionPreferredTime}
                          </p>
                        )}
                        {app.tuitionStudentSchool && (
                          <p>
                            <span className="font-semibold text-[var(--text-primary)]">
                              {bn ? 'স্কুল/কলেজ: ' : 'School: '}
                            </span>
                            {app.tuitionStudentSchool}
                          </p>
                        )}
                        {app.tuitionStartDate && (
                          <p>
                            <span className="font-semibold text-[var(--text-primary)]">
                              {bn ? 'শুরু: ' : 'Start: '}
                            </span>
                            {app.tuitionStartDate}
                          </p>
                        )}
                        {app.tuitionGenderPref && (
                          <p>
                            <span className="font-semibold text-[var(--text-primary)]">
                              {bn ? 'টিউটর পছন্দ: ' : 'Pref: '}
                            </span>
                            {app.tuitionGenderPref}
                          </p>
                        )}
                        {app.tuitionNotes && (
                          <p className="sm:col-span-2">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {bn ? 'নোট: ' : 'Notes: '}
                            </span>
                            {app.tuitionNotes}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      <ImageCropModal
        open={cropOpen}
        file={cropFile}
        imageSrc={cropSrc}
        lang={lang}
        onCancel={handleCloseCropper}
        onApply={handleApplyAvatarCrop}
      />
    </div>
  );
};
