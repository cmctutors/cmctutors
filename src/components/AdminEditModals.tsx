import React, { useState } from 'react';
import { Save, X } from 'lucide-react';
import {
  ApplicationStatus,
  Gender,
  GenderPreference,
  GuardianTuitionRecord,
  Language,
  SiteCatalog,
  StudentGender,
  TuitionApplication,
  TuitionPostInput,
  TuitionStatus,
  TutorProfile,
  VerificationStatus,
} from '../types';
import { CMC_COURSES, CMC_YEARS, DURATION_OPTIONS, QUICK_START_TIMES } from '../data/seed';
import {
  buildAutoTuitionTitle,
  formatTime12h,
  normalizeBdPhone,
  normalizeDurationOption,
  parseTimeTo24h,
  validateTuitionPostInput,
} from '../utils/rules';
import { DetectedLocation, isValidCoords } from '../utils/location';
import { LocationPinPicker } from './LocationPinPicker';
import { TuitionNotesPicker } from './TuitionNotesPicker';

interface EditTutorModalProps {
  lang: Language;
  tutor: TutorProfile;
  catalog: SiteCatalog;
  onClose: () => void;
  onSave: (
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
}

export const AdminEditTutorModal: React.FC<EditTutorModalProps> = ({
  lang,
  tutor,
  catalog,
  onClose,
  onSave,
}) => {
  const bn = lang === 'bn';
  const [name, setName] = useState(tutor.name);
  const [year, setYear] = useState(tutor.year);
  const [batch, setBatch] = useState(tutor.batch);
  const [course, setCourse] = useState(tutor.course);
  const [gender, setGender] = useState<Gender>(tutor.gender);
  const [expectedSalary, setExpectedSalary] = useState(tutor.expectedSalary || 0);
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>(
    tutor.verificationStatus
  );
  const [subjects, setSubjects] = useState<string[]>(tutor.subjects ?? []);
  const [preferredAreas, setPreferredAreas] = useState<string[]>(tutor.preferredAreas ?? []);
  const [experience, setExperience] = useState(tutor.experience ?? '');
  const [bio, setBio] = useState(tutor.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleItem = (
    setList: React.Dispatch<React.SetStateAction<string[]>>,
    item: string,
    max: number
  ) => {
    setList((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : prev.length < max ? [...prev, item] : prev
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError(bn ? 'সঠিক নাম লিখুন।' : 'Enter a valid name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(tutor.uid, {
        name,
        year,
        batch,
        course,
        gender,
        subjects,
        preferredAreas,
        expectedSalary: Number(expectedSalary) || 0,
        experience,
        bio,
        verificationStatus,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tutor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="glass-panel-strong w-full max-w-2xl rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close edit tutor"
          className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] pr-9">
          {bn ? 'টিউটরের তথ্য এডিট করুন' : 'Edit Tutor Profile'}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'নাম' : 'Name'}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'ভেরিফিকেশন স্ট্যাটাস' : 'Verification Status'}
            </label>
            <select
              value={verificationStatus}
              onChange={(e) => setVerificationStatus(e.target.value as VerificationStatus)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              <option value="pending">pending</option>
              <option value="approved">approved</option>
              <option value="rejected">rejected</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'বর্ষ' : 'Year'}
            </label>
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              {CMC_YEARS.map((y) => (
                <option key={y.value} value={y.value}>
                  {bn ? y.bn : y.en}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'সেশন' : 'Session'}
            </label>
            <select
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
            >
              {!catalog.sessions.includes(batch) && batch ? (
                <option value={batch}>{batch}</option>
              ) : null}
              {catalog.sessions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'কোর্স' : 'Course'}
            </label>
            <select
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              {CMC_COURSES.map((c) => (
                <option key={c.value} value={c.value}>
                  {bn ? c.bn : c.en}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'লিঙ্গ' : 'Gender'}
            </label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value as Gender)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              <option value="male">{bn ? 'পুরুষ' : 'Male'}</option>
              <option value="female">{bn ? 'মহিলা' : 'Female'}</option>
            </select>
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'প্রত্যাশিত সম্মানী (BDT)' : 'Expected Salary (BDT)'}
            </label>
            <input
              type="number"
              min={0}
              max={100000}
              value={expectedSalary}
              onChange={(e) => setExpectedSalary(Number(e.target.value))}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--text-primary)]">
            {bn ? 'বিষয়সমূহ' : 'Subjects'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {catalog.subjects.map((subj) => {
              const active = subjects.includes(subj);
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => toggleItem(setSubjects, subj, 12)}
                  className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                    active ? 'btn-glass-primary' : 'btn-glass-3d text-[var(--text-secondary)]'
                  }`}
                >
                  {subj}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--text-primary)]">
            {bn ? 'পছন্দের এলাকা' : 'Preferred Areas'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {catalog.areas.map((a) => {
              const active = preferredAreas.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleItem(setPreferredAreas, a, 10)}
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
          <label className="text-xs font-medium text-[var(--text-primary)]">
            {bn ? 'অভিজ্ঞতা' : 'Experience'}
          </label>
          <textarea
            rows={2}
            value={experience}
            onChange={(e) => setExperience(e.target.value)}
            className="w-full px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-[var(--text-primary)]">
            {bn ? 'সংক্ষিপ্ত পরিচয়' : 'Bio'}
          </label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
          />
        </div>

        {error && <p className="text-xs text-red-700">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            title="Cancel"
            aria-label="Cancel"
            className="btn-glass-3d w-10 h-10 rounded-xl inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="submit"
            disabled={saving}
            title="Save changes"
            aria-label="Save changes"
            className="btn-glass-primary w-10 h-10 rounded-xl inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );
};

interface EditTuitionModalProps {
  lang: Language;
  tuition: GuardianTuitionRecord;
  catalog: SiteCatalog;
  onClose: () => void;
  onSave: (
    tuitionId: string,
    guardianPhoneKey: string,
    data: TuitionPostInput,
    status: TuitionStatus
  ) => Promise<void>;
}

export const AdminEditTuitionModal: React.FC<EditTuitionModalProps> = ({
  lang,
  tuition,
  catalog,
  onClose,
  onSave,
}) => {
  const bn = lang === 'bn';
  const [guardianName, setGuardianName] = useState(tuition.guardianName ?? '');
  const [guardianPhone, setGuardianPhone] = useState(tuition.guardianPhone ?? '');
  const [studentName, setStudentName] = useState(tuition.studentName ?? '');
  const [studentGender, setStudentGender] = useState<StudentGender>(tuition.studentGender ?? 'male');
  const [studentSchool, setStudentSchool] = useState(tuition.studentSchool ?? '');
  const [numberOfStudents, setNumberOfStudents] = useState(tuition.numberOfStudents ?? 1);
  const [studentClass, setStudentClass] = useState(tuition.studentClass);
  const [curriculum, setCurriculum] = useState(tuition.curriculum);
  const [area, setArea] = useState(tuition.area);
  const [addressHint, setAddressHint] = useState(tuition.addressHint ?? '');
  const [fullAddress, setFullAddress] = useState(tuition.fullAddress ?? '');
  const [daysPerWeek, setDaysPerWeek] = useState(tuition.daysPerWeek);
  const [duration, setDuration] = useState<string>(normalizeDurationOption(tuition.duration));
  const [preferredTime, setPreferredTime] = useState(
    parseTimeTo24h(tuition.preferredTime) || tuition.preferredTime || ''
  );
  const [startDate, setStartDate] = useState(tuition.startDate ?? '');
  const [salary, setSalary] = useState(tuition.salary);
  const [salaryNegotiable, setSalaryNegotiable] = useState(Boolean(tuition.salaryNegotiable));
  const [genderPreference, setGenderPreference] = useState<GenderPreference>(
    tuition.genderPreference
  );
  const [status, setStatus] = useState<TuitionStatus>(tuition.status);
  const [subjects, setSubjects] = useState<string[]>(tuition.subjects ?? []);
  const [notes, setNotes] = useState(tuition.notes ?? '');
  const [pinnedLoc, setPinnedLoc] = useState<DetectedLocation | null>(() => {
    if (isValidCoords(tuition.locationLat, tuition.locationLng)) {
      const ts = tuition.locationCapturedAtMs ?? Date.now();
      return {
        lat: tuition.locationLat as number,
        lng: tuition.locationLng as number,
        accuracyMeters: tuition.locationAccuracy ?? null,
        nearestArea: tuition.locationNearestArea ?? tuition.area,
        distanceKm: null,
        capturedAtMs: ts,
        capturedAtIso: new Date(ts).toISOString(),
      };
    }
    return null;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleSubject = (s: string) => {
    setSubjects((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : prev.length < 12 ? [...prev, s] : prev
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
      setError(Object.values(validation.errors)[0] || 'Invalid input');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(
        tuition.id,
        tuition.guardianPhoneKey,
        {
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
          locationNearestArea: pinnedLoc?.nearestArea ?? tuition.locationNearestArea ?? area,
          ...(pinnedLoc
            ? {
                locationLat: pinnedLoc.lat,
                locationLng: pinnedLoc.lng,
                locationAccuracy: pinnedLoc.accuracyMeters ?? undefined,
                locationCapturedAtMs: pinnedLoc.capturedAtMs,
              }
            : {}),
        },
        status
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tuition.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="glass-panel-strong w-full max-w-2xl rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close edit tuition"
          className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] pr-9">
          {bn ? 'টিউশন তথ্য এডিট করুন' : 'Edit Tuition'}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'গার্ডিয়ানের নাম' : 'Guardian Name'}
            </label>
            <input
              type="text"
              value={guardianName}
              onChange={(e) => setGuardianName(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'গার্ডিয়ান মোবাইল *' : 'Guardian Phone *'}
            </label>
            <input
              type="tel"
              value={guardianPhone}
              onChange={(e) => setGuardianPhone(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'শিক্ষার্থীর নাম' : 'Student Name'}
            </label>
            <input
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'স্কুল / কলেজ' : 'School / College'}
            </label>
            <input
              type="text"
              value={studentSchool}
              onChange={(e) => setStudentSchool(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'শ্রেণি' : 'Class'}
            </label>
            <select
              value={studentClass}
              onChange={(e) => setStudentClass(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              {catalog.studentClasses.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'মাধ্যম' : 'Curriculum'}
            </label>
            <select
              value={curriculum}
              onChange={(e) => setCurriculum(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              {catalog.curriculums.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'এলাকা' : 'Area'}
            </label>
            <select
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              {catalog.areas.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'স্ট্যাটাস' : 'Status'}
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TuitionStatus)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              <option value="open">open</option>
              <option value="matched">matched</option>
              <option value="closed">closed</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'শিক্ষার্থী লিঙ্গ' : 'Student Gender'}
            </label>
            <select
              value={studentGender}
              onChange={(e) => setStudentGender(e.target.value as StudentGender)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              <option value="male">{bn ? 'পুরুষ (Male)' : 'Male'}</option>
              <option value="female">{bn ? 'মহিলা (Female)' : 'Female'}</option>
              <option value="other">{bn ? 'উভয় (Both)' : 'Both'}</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'শিক্ষার্থীর সংখ্যা' : 'No. of Students'}
            </label>
            <input
              type="number"
              min={1}
              max={10}
              value={numberOfStudents}
              onChange={(e) => setNumberOfStudents(Number(e.target.value))}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'সম্মানী (BDT)' : 'Salary (BDT)'}
            </label>
            <input
              type="number"
              value={salary}
              onChange={(e) => setSalary(Number(e.target.value))}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
            />
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={salaryNegotiable}
                onChange={(e) => setSalaryNegotiable(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>{bn ? 'আলোচনাসাপেক্ষ' : 'Negotiable'}</span>
            </label>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'সপ্তাহে দিন' : 'Days / Week'}
            </label>
            <input
              type="number"
              min={1}
              max={7}
              value={daysPerWeek}
              onChange={(e) => setDaysPerWeek(Number(e.target.value))}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'সময়কাল' : 'Duration'}
            </label>
            <select
              value={normalizeDurationOption(duration)}
              onChange={(e) => setDuration(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              {DURATION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'টিউটর পছন্দ' : 'Tutor Preference'}
            </label>
            <select
              value={genderPreference}
              onChange={(e) => setGenderPreference(e.target.value as GenderPreference)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              <option value="any">{bn ? 'যে কোনো' : 'Any'}</option>
              <option value="male">{bn ? 'পুরুষ' : 'Male'}</option>
              <option value="female">{bn ? 'মহিলা' : 'Female'}</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'শুরুর সময়' : 'Start Time'}
            </label>
            <input
              type="time"
              value={parseTimeTo24h(preferredTime)}
              onChange={(e) => setPreferredTime(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
            />
            <div className="flex flex-wrap gap-1 pt-0.5">
              {QUICK_START_TIMES.map((t24) => {
                const active = parseTimeTo24h(preferredTime) === t24;
                return (
                  <button
                    key={t24}
                    type="button"
                    onClick={() => setPreferredTime(t24)}
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                      active
                        ? 'btn-glass-primary'
                        : 'glass-subtle text-[var(--text-secondary)]'
                    }`}
                  >
                    {formatTime12h(t24)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'শুরুর তারিখ' : 'Start Date'}
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'লোকেশন / ঠিকানা' : 'Location / Full Address (Public Map Link)'}
            </label>
            <input
              type="text"
              value={addressHint}
              onChange={(e) => setAddressHint(e.target.value)}
              placeholder="e.g. South Nala Para, Near Sorif Masjid"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="sm:col-span-2">
            <LocationPinPicker
              area={area}
              value={pinnedLoc}
              onChange={setPinnedLoc}
              label="Pin Location on Map"
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'পূর্ণ ঠিকানা (গোপন)' : 'Internal Full Address (Private)'}
            </label>
            <input
              type="text"
              value={fullAddress}
              onChange={(e) => setFullAddress(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {catalog.subjects.map((subj) => {
            const active = subjects.includes(subj);
            return (
              <button
                key={subj}
                type="button"
                onClick={() => toggleSubject(subj)}
                className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                  active ? 'btn-glass-primary' : 'btn-glass-3d text-[var(--text-secondary)]'
                }`}
              >
                {subj}
              </button>
            );
          })}
        </div>

        <TuitionNotesPicker value={notes} onChange={setNotes} />

        {error && <p className="text-xs text-red-700">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            title="Cancel"
            aria-label="Cancel"
            className="btn-glass-3d w-10 h-10 rounded-xl inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="submit"
            disabled={saving}
            title="Save changes"
            aria-label="Save changes"
            className="btn-glass-primary w-10 h-10 rounded-xl inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );
};

interface EditAppModalProps {
  lang: Language;
  application: TuitionApplication;
  onClose: () => void;
  onSave: (
    application: TuitionApplication,
    patch: {
      status: ApplicationStatus;
      message: string;
      tutorPhoneShared: string;
      guardianPhoneShared: string;
      guardianAddressShared: string;
      contactConfirmed: boolean;
    }
  ) => Promise<void>;
}

export const AdminEditAppModal: React.FC<EditAppModalProps> = ({
  lang,
  application,
  onClose,
  onSave,
}) => {
  const bn = lang === 'bn';
  const [status, setStatus] = useState<ApplicationStatus>(application.status);
  const [message, setMessage] = useState(application.message ?? '');
  const [tutorPhoneShared, setTutorPhoneShared] = useState(application.tutorPhoneShared ?? '');
  const [guardianPhoneShared, setGuardianPhoneShared] = useState(
    application.guardianPhoneShared ?? ''
  );
  const [guardianAddressShared, setGuardianAddressShared] = useState(
    application.guardianAddressShared ?? ''
  );
  const [contactConfirmed, setContactConfirmed] = useState(Boolean(application.contactConfirmed));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(application, {
        status,
        message,
        tutorPhoneShared,
        guardianPhoneShared,
        guardianAddressShared,
        contactConfirmed,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update application.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="glass-panel-strong w-full max-w-lg rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close edit application"
          className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] pr-9">
          {bn ? 'আবেদন এডিট করুন' : 'Edit Application'}
        </h2>

        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'স্ট্যাটাস' : 'Status'}
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            >
              <option value="pending">pending</option>
              <option value="accepted">accepted</option>
              <option value="declined">declined</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'টিউটরের শেয়ারকৃত মোবাইল' : 'Tutor Shared Phone'}
            </label>
            <input
              type="tel"
              value={tutorPhoneShared}
              onChange={(e) => setTutorPhoneShared(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'গার্ডিয়ানের শেয়ারকৃত মোবাইল' : 'Guardian Shared Phone'}
            </label>
            <input
              type="tel"
              value={guardianPhoneShared}
              onChange={(e) => setGuardianPhoneShared(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'গার্ডিয়ানের ঠিকানা' : 'Guardian Address'}
            </label>
            <input
              type="text"
              value={guardianAddressShared}
              onChange={(e) => setGuardianAddressShared(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              {bn ? 'নোট / বার্তা' : 'Note / Message'}
            </label>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={contactConfirmed}
              onChange={(e) => setContactConfirmed(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>{bn ? 'যোগাযোগ নিশ্চিত হয়েছে' : 'Contact Confirmed'}</span>
          </label>
        </div>

        {error && <p className="text-xs text-red-700">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            title="Cancel"
            aria-label="Cancel"
            className="btn-glass-3d w-10 h-10 rounded-xl inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="submit"
            disabled={saving}
            title="Save changes"
            aria-label="Save changes"
            className="btn-glass-primary w-10 h-10 rounded-xl inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );
};
