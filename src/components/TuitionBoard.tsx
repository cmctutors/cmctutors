import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ExternalLink,
  MapPin,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { GenderPreference, Language, SiteCatalog, TuitionApplication, TuitionPost } from '../types';
import { useSiteCopy } from '../i18n/SiteContentContext';
import { CHATTOGRAM_AREAS, SUBJECT_OPTIONS } from '../data/seed';
import {
  buildTuitionShareUrl,
  CooldownState,
  formatCurrencyBDT,
  formatTime12h,
  getTuitionCode,
  getVisibleTuitionsForTutor,
  isTuitionClosedOnTimeline,
  MAX_APPLICATIONS_PER_TUITION,
  normalizeDurationOption,
  sortTuitionsForTimeline,
  TuitionSortOption,
} from '../utils/rules';
import { buildTuitionMapsUrl, DetectedLocation } from '../utils/location';
import { ShareLinkBar } from './ShareLinkBar';

interface TuitionBoardProps {
  lang: Language;
  tuitions: TuitionPost[];
  applications: TuitionApplication[];
  appliedTuitionIds: Set<string>;
  cooldown?: CooldownState;
  nowMs: number;
  hasCompleteTutorProfile: boolean;
  canApplyWithDocs?: boolean;
  onGoToVerification?: () => void;
  isSignedIn: boolean;
  isGuardianSignedIn?: boolean;
  searchQuery: string;
  onClearSearch: () => void;
  userLocation: DetectedLocation | null;
  preferredAreas?: string[];
  preferredSubjects?: string[];
  catalog?: SiteCatalog;
  deepLinkTuition?: TuitionPost | null;
  onClearDeepLink?: () => void;
  onRequireAuth: () => void;
  onSubmitApplication: (tuition: TuitionPost, message: string) => Promise<void>;
}

export const TuitionBoard: React.FC<TuitionBoardProps> = ({
  lang,
  tuitions,
  applications,
  appliedTuitionIds,
  nowMs,
  hasCompleteTutorProfile,
  canApplyWithDocs = true,
  onGoToVerification,
  isSignedIn,
  isGuardianSignedIn = false,
  searchQuery,
  onClearSearch,
  userLocation,
  preferredAreas = [],
  preferredSubjects = [],
  catalog,
  deepLinkTuition = null,
  onClearDeepLink,
  onRequireAuth,
  onSubmitApplication,
}) => {
  const t = useSiteCopy(lang);
  const bn = lang === 'bn';
  const areaOptions = catalog?.areas ?? CHATTOGRAM_AREAS;
  const subjectOptions = catalog?.subjects ?? SUBJECT_OPTIONS;
  const [area, setArea] = useState('');
  const [subject, setSubject] = useState('');
  const [genderPref, setGenderPref] = useState<'all' | GenderPreference>('all');
  const [sortBy, setSortBy] = useState<TuitionSortOption>('newest');

  const [selectedTuition, setSelectedTuition] = useState<TuitionPost | null>(null);
  const [detailOnly, setDetailOnly] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  useEffect(() => {
    if (deepLinkTuition) {
      setSelectedTuition(deepLinkTuition);
      setDetailOnly(true);
      onClearDeepLink?.();
    }
  }, [deepLinkTuition, onClearDeepLink]);

  useEffect(() => {
    if (!selectedTuition) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedTuition(null);
        setDetailOnly(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedTuition]);

  const nearestArea = userLocation?.nearestArea ?? null;

  const visibleForTutor = useMemo(() => {
    return getVisibleTuitionsForTutor(tuitions, applications, nowMs);
  }, [tuitions, applications, nowMs]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = visibleForTutor.filter((job) => {
      if (area && job.area !== area) return false;
      if (subject && !job.subjects.includes(subject)) return false;
      if (genderPref !== 'all' && job.genderPreference !== genderPref) return false;
      if (q) {
        const code = getTuitionCode(job);
        const hay = `${code} ${job.area} ${job.studentClass} ${job.subjects.join(' ')} ${job.curriculum} ${job.addressHint} ${job.preferredTime ?? ''} ${job.startDate ?? ''} ${job.notes}`.toLowerCase();
        if (!hay.includes(q.replace(/^#/, ''))) return false;
      }
      return true;
    });
    return sortTuitionsForTimeline(matched, sortBy);
  }, [visibleForTutor, searchQuery, area, subject, genderPref, sortBy]);

  const openPosts = useMemo(
    () => filtered.filter((job) => !isTuitionClosedOnTimeline(job)),
    [filtered]
  );

  const closedPosts = useMemo(
    () => filtered.filter((job) => isTuitionClosedOnTimeline(job)),
    [filtered]
  );

  const handleOpenDetail = (job: TuitionPost) => {
    setApplyError(null);
    setDetailOnly(true);
    setSelectedTuition(job);
  };

  const handleOpenApply = (job: TuitionPost) => {
    setApplyError(null);
    if (!isSignedIn) {
      if (isGuardianSignedIn) {
        setDetailOnly(false);
        setSelectedTuition(job);
        return;
      }
      onRequireAuth();
      return;
    }
    if (!hasCompleteTutorProfile) {
      setDetailOnly(false);
      setSelectedTuition(job);
      return;
    }
    if (isTuitionClosedOnTimeline(job) || appliedTuitionIds.has(job.id)) {
      return;
    }
    setDetailOnly(false);
    setSelectedTuition(job);
  };

  const handleConfirmApply = async () => {
    if (!selectedTuition) return;
    setSubmitting(true);
    setApplyError(null);
    try {
      await onSubmitApplication(selectedTuition, '');
      setSelectedTuition(null);
      setDetailOnly(false);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw === 'TUITION_CLOSED') {
        setApplyError('This tuition is already closed.');
      } else if (raw === 'TUITION_FULL') {
        setApplyError('This tuition has already reached the maximum of 3 applicants.');
      } else if (raw === 'VERIFICATION_REQUIRED') {
        setApplyError(
          'Please upload your Student ID Card or NID / Birth Certificate in your Profile before applying.'
        );
      } else if (raw.startsWith('{') || raw.includes('permission-denied') || raw.includes('insufficient permissions')) {
        setApplyError('Could not submit application right now. Please sign in again or retry.');
      } else {
        setApplyError(raw || 'Failed to apply. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() || area || subject || genderPref !== 'all' || sortBy !== 'newest'
  );

  const handleResetFilters = () => {
    onClearSearch();
    setArea('');
    setSubject('');
    setGenderPref('all');
    setSortBy('newest');
  };

  const formatStudentGender = (g?: string) => {
    if (g === 'male') return bn ? 'পুরুষ (Male)' : 'Male';
    if (g === 'female') return bn ? 'মহিলা (Female)' : 'Female';
    if (g === 'other') return bn ? 'উভয় (Both)' : 'Both';
    return '';
  };

  const formatTutorPref = (p: GenderPreference) => {
    if (p === 'male') return bn ? 'পুরুষ টিউটর' : 'Male Tutor';
    if (p === 'female') return bn ? 'মহিলা টিউটর' : 'Female Tutor';
    return bn ? 'যেকোনো' : 'Any Tutor';
  };

  const isRecommended = (job: TuitionPost) => {
    if (!isSignedIn) return false;
    const areaHit = preferredAreas.includes(job.area);
    const subjHit = job.subjects.some((s) => preferredSubjects.includes(s));
    return areaHit && subjHit;
  };

  const selectedAlreadyApplied = selectedTuition ? appliedTuitionIds.has(selectedTuition.id) : false;
  const selectedClosed = selectedTuition ? isTuitionClosedOnTimeline(selectedTuition) : false;

  const renderTuitionCard = (job: TuitionPost) => {
    const alreadyApplied = appliedTuitionIds.has(job.id);
    const isClosed = isTuitionClosedOnTimeline(job);
    const appCount = Math.min(job.applicationCount ?? 0, MAX_APPLICATIONS_PER_TUITION);
    const studentG = formatStudentGender(job.studentGender);
    const recommended = isRecommended(job);
    const studentSummary = [
      studentG,
      (job.numberOfStudents ?? 1) > 1 ? `${job.numberOfStudents} students` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <article
        key={job.id}
        className={`glass-panel list-card-perf rounded-2xl p-4 sm:p-5 flex flex-col h-full min-w-0 transition-opacity duration-200 ${
          isClosed ? 'opacity-80' : ''
        }`}
      >
        {/* Top Meta Line: Area · #Code · Status */}
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <p className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] truncate min-w-0">
            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{job.area}</span>
          </p>
          <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-medium text-[var(--text-muted)] whitespace-nowrap">
            {recommended && !isClosed && (
              <>
                <span className="text-[var(--accent)] font-semibold">Match</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="font-mono-nums">#{getTuitionCode(job)}</span>
            {isClosed && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-rose-700">Closed</span>
              </>
            )}
          </div>
        </div>

        {/* Heading & Subjects */}
        <div className="space-y-1 pb-3">
          <h3 className="font-display text-[17px] sm:text-lg font-semibold text-[var(--text-primary)] leading-snug break-words">
            {job.studentClass} · {job.curriculum}
          </h3>
          <p className="text-sm text-[var(--text-secondary)] leading-snug break-words">
            {job.subjects.join(' · ')}
          </p>
        </div>

        {/* Structured Compact Detail Rows (No student Institution publicly) */}
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 py-3 border-t border-[var(--border-glass)]/70 text-xs">
          <div className="min-w-0">
            <dt className="text-[var(--text-muted)]">Schedule</dt>
            <dd className="font-medium text-[var(--text-primary)] truncate tabular-nums">
              {job.daysPerWeek} {job.daysPerWeek === 1 ? 'day/week' : 'days/week'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[var(--text-muted)]">Duration</dt>
            <dd className="font-medium text-[var(--text-primary)] truncate tabular-nums">
              {normalizeDurationOption(job.duration)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[var(--text-muted)]">Preferred Tutor</dt>
            <dd className="font-medium text-[var(--text-primary)] truncate">
              {formatTutorPref(job.genderPreference)}
            </dd>
          </div>
          {(job.preferredTime || job.startDate) && (
            <div className="min-w-0">
              <dt className="text-[var(--text-muted)]">Start Time</dt>
              <dd className="font-medium text-[var(--text-primary)] truncate">
                {[formatTime12h(job.preferredTime), job.startDate].filter(Boolean).join(' · ')}
              </dd>
            </div>
          )}
          {studentSummary && (
            <div className="min-w-0">
              <dt className="text-[var(--text-muted)]">Student</dt>
              <dd className="font-medium text-[var(--text-primary)] truncate">{studentSummary}</dd>
            </div>
          )}
          {(() => {
            const mapsUrl = buildTuitionMapsUrl({
              lat: job.locationLat,
              lng: job.locationLng,
              address: job.addressHint,
              area: job.area,
            });
            const displayAddress = (job.addressHint || job.area).trim();
            return (
              <div className="col-span-2 min-w-0">
                <dt className="text-[var(--text-muted)]">Location</dt>
                <dd className="min-w-0">
                  {mapsUrl ? (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1 text-[var(--accent)] hover:underline font-medium leading-snug max-w-full"
                    >
                      <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="break-words">{displayAddress}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 mt-0.5 opacity-80" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-[var(--text-secondary)] break-words">{displayAddress}</span>
                  )}
                </dd>
              </div>
            );
          })()}
          {job.notes && (
            <div className="col-span-2 min-w-0 pt-0.5">
              <dd className="text-[var(--text-muted)] leading-relaxed line-clamp-2 break-words">
                {job.notes}
              </dd>
            </div>
          )}
        </dl>

        {/* Pinned Bottom Salary + Action Row */}
        <div className="mt-auto pt-3.5 border-t border-[var(--border-glass)] space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-mono-nums text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              {formatCurrencyBDT(job.salary, lang)}
              {job.salaryNegotiable && (
                <span className="text-xs font-normal text-[var(--text-muted)] ml-1.5">Neg.</span>
              )}
            </p>
            <span className="font-mono-nums text-[11px] font-medium text-[var(--text-muted)] whitespace-nowrap">
              {isClosed
                ? 'Filled'
                : appCount > 0
                ? `${appCount}/${MAX_APPLICATIONS_PER_TUITION} applied`
                : 'Open'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleOpenDetail(job)}
              className="btn-glass-3d min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-primary)] whitespace-nowrap cursor-pointer"
            >
              Details
            </button>
            <button
              type="button"
              disabled={isClosed || (alreadyApplied && isSignedIn && hasCompleteTutorProfile)}
              onClick={() => handleOpenApply(job)}
              className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap ${
                isClosed || (alreadyApplied && isSignedIn && hasCompleteTutorProfile)
                  ? 'btn-glass-3d opacity-60 text-[var(--text-muted)] cursor-not-allowed'
                  : 'btn-glass-primary cursor-pointer'
              }`}
            >
              {isClosed
                ? 'Closed'
                : alreadyApplied
                ? t.tuitionBoard.appliedBtn
                : t.tuitionBoard.applyBtn}
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-8 space-y-4 sm:space-y-5">
      {/* Full-Width Single-Row Filter Bar — Area, Subject, Gender (zero horizontal scroll) */}
      <div className="w-full space-y-2">
        <div className="glass-panel rounded-2xl p-1.5 sm:p-2 grid grid-cols-3 gap-1.5 sm:gap-2.5 w-full">
          <div className="min-w-0">
            <label htmlFor="tuition-area" className="sr-only">
              Area
            </label>
            <select
              id="tuition-area"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="filter-select w-full h-10 pl-2.5 sm:pl-3 rounded-xl text-sm glass-subtle text-[var(--text-primary)] truncate focus:outline-none focus:ring-2 focus:ring-[var(--accent)] cursor-pointer"
            >
              <option value="">{bn ? 'এলাকা' : 'Area'}</option>
              {areaOptions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor="tuition-subject" className="sr-only">
              Subject
            </label>
            <select
              id="tuition-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="filter-select w-full h-10 pl-2.5 sm:pl-3 rounded-xl text-sm glass-subtle text-[var(--text-primary)] truncate focus:outline-none focus:ring-2 focus:ring-[var(--accent)] cursor-pointer"
            >
              <option value="">{bn ? 'বিষয়' : 'Subject'}</option>
              {subjectOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor="tuition-gender" className="sr-only">
              Tutor Gender Preference
            </label>
            <select
              id="tuition-gender"
              value={genderPref}
              onChange={(e) => setGenderPref(e.target.value as 'all' | GenderPreference)}
              className="filter-select w-full h-10 pl-2.5 sm:pl-3 rounded-xl text-sm glass-subtle text-[var(--text-primary)] truncate focus:outline-none focus:ring-2 focus:ring-[var(--accent)] cursor-pointer"
            >
              <option value="all">{bn ? 'টিউটর' : 'Gender'}</option>
              <option value="male">{t.tuitionBoard.maleOnly}</option>
              <option value="female">{t.tuitionBoard.femaleOnly}</option>
            </select>
          </div>
        </div>

        {/* Detected area filter, summary count, sort control & reset row */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {nearestArea && (
              <button
                type="button"
                onClick={() => setArea(area === nearestArea ? '' : nearestArea)}
                className={`min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                  area === nearestArea
                    ? 'btn-glass-primary'
                    : 'btn-glass-3d text-[var(--text-secondary)]'
                }`}
              >
                <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>
                  {nearestArea}
                  {typeof userLocation?.distanceKm === 'number'
                    ? ` (${userLocation.distanceKm} km)`
                    : ''}
                </span>
              </button>
            )}
            <p className="text-xs font-mono-nums text-[var(--text-muted)] whitespace-nowrap">
              {openPosts.length} open
              {closedPosts.length > 0 ? ` · ${closedPosts.length} closed` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 ml-auto shrink-0">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn-glass-3d min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--accent)] whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{t.tuitionBoard.resetFilters}</span>
              </button>
            )}
            <div className="relative inline-flex items-center">
              <ArrowUpDown
                className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="tuition-sort" className="sr-only">
                Sort tuitions
              </label>
              <select
                id="tuition-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as TuitionSortOption)}
                className="filter-select h-[34px] pl-7 rounded-lg text-xs font-medium glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] cursor-pointer"
              >
                <option value="newest">Newest</option>
                <option value="salary_desc">Salary: High–Low</option>
                <option value="salary_asc">Salary: Low–High</option>
                <option value="days_asc">Fewest Days</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Results Grid */}
      {filtered.length === 0 ? (
        <div className="glass-panel rounded-2xl p-8 sm:p-10 text-center space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            {visibleForTutor.length > 0 ? t.tuitionBoard.empty : t.tuitionBoard.emptyLive}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="btn-glass-3d min-h-[40px] px-5 py-2 rounded-xl text-sm font-semibold text-[var(--accent)] cursor-pointer"
            >
              {t.tuitionBoard.resetFilters}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {openPosts.length > 0 && (
            <section className="space-y-3">
              {closedPosts.length > 0 && (
                <div className="flex items-baseline justify-between px-0.5">
                  <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    Open Tuitions
                  </h2>
                  <span className="font-mono-nums text-xs text-[var(--text-muted)]">
                    {openPosts.length}
                  </span>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
                {openPosts.map(renderTuitionCard)}
              </div>
            </section>
          )}

          {closedPosts.length > 0 && (
            <section
              className={`space-y-3 ${
                openPosts.length > 0 ? 'pt-6 border-t border-[var(--border-glass)]' : ''
              }`}
            >
              <div className="flex items-baseline justify-between px-0.5">
                <h2 className="font-display text-base font-semibold text-[var(--text-secondary)]">
                  Closed Tuitions
                </h2>
                <span className="font-mono-nums text-xs text-[var(--text-muted)]">
                  {closedPosts.length}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
                {closedPosts.map(renderTuitionCard)}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Details & Apply Confirmation Modal */}
      {selectedTuition && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 sm:backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="apply-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedTuition(null);
              setDetailOnly(false);
            }
          }}
        >
          <div className="glass-panel-strong w-full max-w-lg rounded-2xl p-5 sm:p-6 space-y-5 relative max-h-[92dvh] overflow-y-auto overscroll-contain">
            <button
              type="button"
              onClick={() => {
                setSelectedTuition(null);
                setDetailOnly(false);
              }}
              aria-label="Close tuition modal"
              className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pr-9">
              <p className="text-xs font-medium text-[var(--accent)]">
                <span className="font-mono-nums">#{getTuitionCode(selectedTuition)}</span> · {selectedTuition.area}
                {selectedTuition.addressHint ? ` · ${selectedTuition.addressHint}` : ''}
              </p>
              <h2 id="apply-modal-title" className="font-display text-xl font-semibold text-[var(--text-primary)]">
                {detailOnly
                  ? `${selectedTuition.studentClass} · ${selectedTuition.curriculum}`
                  : t.tuitionBoard.modalApplyTitle}
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {selectedTuition.subjects.join(' · ')}
              </p>
            </div>

            {detailOnly ? (
              <div className="space-y-4">
                <div className="glass-subtle rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <p>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {bn ? 'সম্মানী: ' : 'Salary: '}
                    </span>
                    <span className="font-mono-nums text-[var(--text-secondary)]">
                      {formatCurrencyBDT(selectedTuition.salary, lang)}
                      {selectedTuition.salaryNegotiable
                        ? bn
                          ? ' (আলোচনাসাপেক্ষ)'
                          : ' (Negotiable)'
                        : ''}
                    </span>
                  </p>
                  <p>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {bn ? 'সময়সূচি: ' : 'Schedule: '}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {selectedTuition.daysPerWeek}{' '}
                      {selectedTuition.daysPerWeek === 1 ? 'day/week' : 'days/week'}
                    </span>
                  </p>
                  <p>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {bn ? 'সময়কাল: ' : 'Duration: '}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {normalizeDurationOption(selectedTuition.duration)}
                    </span>
                  </p>
                  <p>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {bn ? 'টিউটর পছন্দ: ' : 'Preferred Tutor: '}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {formatTutorPref(selectedTuition.genderPreference)}
                    </span>
                  </p>
                  {selectedTuition.studentGender && (
                    <p>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {bn ? 'শিক্ষার্থী: ' : 'Student: '}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {formatStudentGender(selectedTuition.studentGender)}
                        {(selectedTuition.numberOfStudents ?? 1) > 1
                          ? ` (${selectedTuition.numberOfStudents})`
                          : ''}
                      </span>
                    </p>
                  )}
                  {(selectedTuition.preferredTime || selectedTuition.startDate) && (
                    <p>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {bn ? 'শুরুর সময়: ' : 'Start Time: '}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {[
                          formatTime12h(selectedTuition.preferredTime),
                          selectedTuition.startDate,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </p>
                  )}
                  <p className="sm:col-span-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {bn ? 'ঠিকানা: ' : 'Location: '}
                    </span>
                    <a
                      href={buildTuitionMapsUrl({
                        lat: selectedTuition.locationLat,
                        lng: selectedTuition.locationLng,
                        address: selectedTuition.addressHint,
                        area: selectedTuition.area,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline break-words"
                    >
                      <span>{selectedTuition.addressHint || selectedTuition.area}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </a>
                  </p>
                  {selectedTuition.notes && (
                    <p className="sm:col-span-2 pt-2 border-t border-[var(--border-glass)] text-[var(--text-secondary)] leading-relaxed">
                      {selectedTuition.notes}
                    </p>
                  )}
                </div>

                <ShareLinkBar
                  url={buildTuitionShareUrl(selectedTuition.id, getTuitionCode(selectedTuition))}
                  lang={lang}
                  label={`${bn ? 'শেয়ার লিংক' : 'Short link'} (#${getTuitionCode(selectedTuition)})`}
                />

                <button
                  type="button"
                  disabled={
                    selectedClosed ||
                    (selectedAlreadyApplied && isSignedIn && hasCompleteTutorProfile)
                  }
                  onClick={() => handleOpenApply(selectedTuition)}
                  className={`w-full min-h-[46px] py-3 rounded-2xl text-sm font-medium ${
                    selectedClosed ||
                    (selectedAlreadyApplied && isSignedIn && hasCompleteTutorProfile)
                      ? 'btn-glass-3d opacity-60 text-[var(--text-muted)] cursor-not-allowed'
                      : 'btn-glass-primary cursor-pointer'
                  }`}
                >
                  {selectedClosed
                    ? 'Closed'
                    : selectedAlreadyApplied
                    ? t.tuitionBoard.appliedBtn
                    : t.tuitionBoard.applyBtn}
                </button>
              </div>
            ) : !hasCompleteTutorProfile ? (
              <div className="space-y-4">
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {isGuardianSignedIn
                    ? 'You are currently signed in as a Guardian. Only CMC Tutor accounts can apply for tuitions. Switch to a Tutor account to apply.'
                    : 'Sign in or create a tutor account, then upload your Student ID or NID / Birth Certificate in Profile to apply.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTuition(null);
                    onRequireAuth();
                  }}
                  className="btn-glass-primary w-full min-h-[46px] py-3 rounded-2xl text-sm font-medium cursor-pointer"
                >
                  {isGuardianSignedIn ? 'Switch to Tutor Sign In' : 'Sign In / Register'}
                </button>
              </div>
            ) : !canApplyWithDocs ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 text-sm text-amber-950 bg-amber-500/12 border border-amber-500/30 rounded-2xl p-4 leading-relaxed">
                  <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      Verification Documents Required
                    </p>
                    <p className="text-xs text-amber-900">
                      Upload your Student ID Card or NID / Birth Certificate in your Profile to unlock applying for tuitions.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTuition(null);
                    setDetailOnly(false);
                    onGoToVerification?.();
                  }}
                  className="btn-glass-primary w-full min-h-[46px] py-3 rounded-2xl text-sm font-semibold cursor-pointer"
                >
                  Upload Verification Documents
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="flex items-start gap-2 text-xs text-[var(--text-secondary)] glass-subtle rounded-xl p-3.5 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Your name, photo, year, session &amp; college are shared with the guardian. Mobile numbers unlock automatically only after acceptance.
                  </span>
                </p>

                {applyError && (
                  <p className="text-xs text-red-800 bg-red-50/80 border border-red-300/60 rounded-xl px-3 py-2">
                    {applyError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmApply}
                  className="btn-glass-primary w-full min-h-[46px] py-3 rounded-2xl text-sm font-medium disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Applying...' : 'Confirm Apply'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
