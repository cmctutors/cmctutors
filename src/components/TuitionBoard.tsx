import React, { useMemo, useState } from 'react';
import { Clock, MapPin, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { GenderPreference, Language, TuitionApplication, TuitionPost } from '../types';
import { getCopy } from '../i18n/translations';
import { CHATTOGRAM_AREAS, SUBJECT_OPTIONS } from '../data/seed';
import {
  CooldownState,
  formatCurrencyBDT,
  formatRemainingTime,
  getVisibleTuitionsForTutor,
} from '../utils/rules';

interface TuitionBoardProps {
  lang: Language;
  tuitions: TuitionPost[];
  applications: TuitionApplication[];
  appliedTuitionIds: Set<string>;
  cooldown: CooldownState;
  nowMs: number;
  hasCompleteTutorProfile: boolean;
  isSignedIn: boolean;
  searchQuery: string;
  onClearSearch: () => void;
  nearestArea?: string | null;
  onRequireAuth: () => void;
  onGoTutorProfile: () => void;
  onSubmitApplication: (tuition: TuitionPost, message: string) => Promise<void>;
}

export const TuitionBoard: React.FC<TuitionBoardProps> = ({
  lang,
  tuitions,
  applications,
  appliedTuitionIds,
  cooldown,
  nowMs,
  hasCompleteTutorProfile,
  isSignedIn,
  searchQuery,
  onClearSearch,
  nearestArea,
  onRequireAuth,
  onGoTutorProfile,
  onSubmitApplication,
}) => {
  const t = getCopy(lang);
  const bn = lang === 'bn';
  const [area, setArea] = useState('');
  const [subject, setSubject] = useState('');
  const [genderPref, setGenderPref] = useState<'all' | GenderPreference>('all');

  const [selectedTuition, setSelectedTuition] = useState<TuitionPost | null>(null);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const visibleForTutor = useMemo(() => {
    return getVisibleTuitionsForTutor(tuitions, applications, nowMs);
  }, [tuitions, applications, nowMs]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleForTutor.filter((job) => {
      if (area && job.area !== area) return false;
      if (subject && !job.subjects.includes(subject)) return false;
      if (genderPref !== 'all' && job.genderPreference !== genderPref) return false;
      if (q) {
        const hay = `${job.area} ${job.studentClass} ${job.subjects.join(' ')} ${job.curriculum} ${job.addressHint} ${job.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [visibleForTutor, searchQuery, area, subject, genderPref]);

  const handleOpenApply = (job: TuitionPost) => {
    setApplyError(null);
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (!hasCompleteTutorProfile) {
      setSelectedTuition(job);
      return;
    }
    if (cooldown.locked || appliedTuitionIds.has(job.id)) {
      return;
    }
    setMessage('');
    setSelectedTuition(job);
  };

  const handleConfirmApply = async () => {
    if (!selectedTuition) return;
    setSubmitting(true);
    setApplyError(null);
    try {
      await onSubmitApplication(selectedTuition, message);
      setSelectedTuition(null);
      setMessage('');
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : 'Failed to apply.');
    } finally {
      setSubmitting(false);
    }
  };

  const hasActiveFilters = Boolean(searchQuery.trim() || area || subject || genderPref !== 'all');

  const handleResetFilters = () => {
    onClearSearch();
    setArea('');
    setSubject('');
    setGenderPref('all');
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-8 space-y-4 sm:space-y-5">
      {/* 24-hour Cooldown Live Banner */}
      {cooldown.locked && (
        <div
          role="status"
          className="glass-panel-strong rounded-2xl p-4 sm:p-5 border-amber-500/35 bg-amber-100/45 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <Clock className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-amber-950">
                {t.tuitionBoard.cooldownTitle}
              </p>
              <p className="text-xs text-amber-900">
                {t.tuitionBoard.cooldownDeclineNote}
              </p>
            </div>
          </div>
          <div className="text-left sm:text-right shrink-0">
            <p className="text-xs text-amber-900">{t.tuitionBoard.cooldownDesc}</p>
            <p className="font-mono-nums text-2xl font-bold text-amber-950">
              {formatRemainingTime(cooldown.remainingMs)}
            </p>
          </div>
        </div>
      )}

      {cooldown.reason === 'declined_reset' && (
        <div className="glass-panel rounded-2xl px-4 py-3 text-sm text-[var(--accent)] font-medium">
          {t.tutorDash.cooldownResetBadge}
        </div>
      )}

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
              {CHATTOGRAM_AREAS.map((a) => (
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
              {SUBJECT_OPTIONS.map((s) => (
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

        {(nearestArea || hasActiveFilters) && (
          <div className="flex items-center justify-between gap-2 px-1">
            {nearestArea ? (
              <button
                type="button"
                onClick={() => setArea(area === nearestArea ? '' : nearestArea)}
                className={`min-h-[30px] inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  area === nearestArea
                    ? 'btn-glass-primary'
                    : 'btn-glass-3d text-[var(--text-secondary)]'
                }`}
              >
                <MapPin className="w-3 h-3 text-[var(--accent)] shrink-0" aria-hidden="true" />
                <span>{nearestArea}</span>
              </button>
            ) : (
              <span />
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn-glass-3d min-h-[30px] inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold text-[var(--accent)] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{t.tuitionBoard.resetFilters}</span>
              </button>
            )}
          </div>
        )}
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filtered.map((job) => {
            const alreadyApplied = appliedTuitionIds.has(job.id);
            const disabled = alreadyApplied || cooldown.locked;
            return (
              <article
                key={job.id}
                className="glass-panel list-card-perf rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--accent)] truncate">
                      {job.area}
                    </p>
                    {job.status === 'matched' && (
                      <span className="text-[11px] font-semibold text-amber-800 shrink-0">
                        {bn ? 'পুনরায় উন্মুক্ত' : 'Re-opened'}
                      </span>
                    )}
                  </div>
                  <p className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)] leading-snug break-words">
                    {job.studentClass} · {job.curriculum}
                  </p>
                  <p className="text-sm text-[var(--text-secondary)] break-words">
                    {job.subjects.join(' · ')}
                  </p>
                  {job.addressHint && (
                    <p className="text-xs text-[var(--text-muted)] break-words">{job.addressHint}</p>
                  )}
                  {job.notes && (
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed pt-1 break-words">
                      {job.notes}
                    </p>
                  )}
                </div>

                <div className="pt-3.5 border-t border-[var(--border-glass)] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-mono-nums text-base sm:text-lg font-bold text-[var(--text-primary)]">
                      {formatCurrencyBDT(job.salary, lang)}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {job.daysPerWeek} {t.tuitionBoard.daysWeek} · {job.duration} · {job.genderPreference}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={disabled && isSignedIn && hasCompleteTutorProfile}
                    onClick={() => handleOpenApply(job)}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      alreadyApplied
                        ? 'btn-glass-3d opacity-60 text-[var(--text-muted)] cursor-not-allowed'
                        : cooldown.locked && isSignedIn && hasCompleteTutorProfile
                        ? 'btn-glass-3d opacity-60 text-[var(--text-muted)] cursor-not-allowed'
                        : 'btn-glass-primary'
                    }`}
                  >
                    {alreadyApplied ? t.tuitionBoard.appliedBtn : t.tuitionBoard.applyBtn}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Apply Confirmation Modal */}
      {selectedTuition && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 sm:backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="apply-modal-title"
        >
          <div className="glass-panel-strong w-full max-w-lg rounded-2xl p-5 sm:p-6 space-y-5 relative max-h-[92dvh] overflow-y-auto overscroll-contain">
            <button
              type="button"
              onClick={() => setSelectedTuition(null)}
              aria-label="Close application modal"
              className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pr-8">
              <h2 id="apply-modal-title" className="font-display text-xl font-bold text-[var(--text-primary)]">
                {t.tuitionBoard.modalApplyTitle}
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {selectedTuition.studentClass} · {selectedTuition.subjects.join(', ')} · {selectedTuition.area}
              </p>
            </div>

            {!hasCompleteTutorProfile ? (
              <div className="space-y-4">
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {t.tuitionBoard.needProfileWarn}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTuition(null);
                    onGoTutorProfile();
                  }}
                  className="btn-glass-primary w-full min-h-[46px] py-3 rounded-2xl text-sm font-semibold cursor-pointer"
                >
                  {t.tuitionBoard.goProfile}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="flex items-start gap-2 text-xs text-[var(--text-secondary)] glass-subtle rounded-xl p-3.5 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{t.tuitionBoard.modalPrivacyNote}</span>
                </p>

                <div className="space-y-1.5">
                  <label htmlFor="apply-message" className="text-sm font-medium text-[var(--text-primary)]">
                    {t.tuitionBoard.messageLabel}
                  </label>
                  <textarea
                    id="apply-message"
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={t.tuitionBoard.messagePlaceholder}
                    maxLength={500}
                    className="w-full px-3.5 py-2.5 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>

                {applyError && (
                  <p className="text-xs text-red-800 bg-red-50/80 border border-red-300/60 rounded-xl px-3 py-2">
                    {applyError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmApply}
                  className="btn-glass-primary w-full min-h-[46px] py-3 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? '...' : t.tuitionBoard.confirmApply}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
