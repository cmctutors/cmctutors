import React, { useRef } from 'react';
import { ArrowRight, BookOpen, GraduationCap, Users } from 'lucide-react';
import { Language } from '../types';
import { getCopy } from '../i18n/translations';
import { detectMultiClick } from '../utils/rules';

interface EntryGatewayProps {
  lang: Language;
  onChooseTutor: () => void;
  onChooseGuardian: () => void;
  onBrowseTuitions: () => void;
  onTriggerAdmin: () => void;
}

export const EntryGateway: React.FC<EntryGatewayProps> = ({
  lang,
  onChooseTutor,
  onChooseGuardian,
  onBrowseTuitions,
  onTriggerAdmin,
}) => {
  const t = getCopy(lang);
  const bn = lang === 'bn';
  const clickTimestampsRef = useRef<number[]>([]);

  const handleCopyrightClick = () => {
    const result = detectMultiClick(clickTimestampsRef.current, Date.now(), 5, 2500);
    clickTimestampsRef.current = result.timestamps;
    if (result.triggered) {
      onTriggerAdmin();
    }
  };

  return (
    <div className="min-h-[calc(100dvh-3.5rem)] sm:min-h-[calc(100dvh-4rem)] flex flex-col justify-between">
      <main className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-12 flex-1 flex items-center">
        <div className="glass-panel-strong w-full rounded-3xl p-5 sm:p-10 space-y-6 sm:space-y-8">
          <div className="text-center max-w-xl mx-auto space-y-2.5">
            <p className="text-xs sm:text-sm font-semibold text-[var(--accent)]">
              {t.gateway.kicker}
            </p>
            <h1
              className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[var(--text-primary)] leading-[1.15]"
              style={{ textWrap: 'balance' }}
            >
              {bn ? 'লগইন করুন' : 'Sign in to continue'}
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">
              {bn
                ? 'ড্যাশবোর্ডের জন্য লগইন করুন অথবা সরাসরি টিউশন দেখুন।'
                : 'Sign in for dashboards or browse open tuitions directly.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 items-stretch">
            <div className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5">
              <div className="space-y-2.5">
                <div className="w-11 h-11 rounded-2xl glass-subtle flex items-center justify-center text-[var(--accent)]">
                  <GraduationCap className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  {t.gateway.tutorTitle}
                </h2>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {t.gateway.tutorDesc}
                </p>
              </div>
              <button
                type="button"
                onClick={onChooseTutor}
                className="btn-glass-primary w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                <span>{t.gateway.tutorBtn}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>

            <div className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5">
              <div className="space-y-2.5">
                <div className="w-11 h-11 rounded-2xl glass-subtle flex items-center justify-center text-[var(--accent)]">
                  <Users className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  {bn ? 'গার্ডিয়ান / স্টুডেন্ট' : 'Guardian / Student'}
                </h2>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {bn
                    ? 'মোবাইল ও পিনে লগইন করে পোস্ট ও আবেদন দেখুন।'
                    : 'Login with mobile & PIN to post & manage.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onChooseGuardian}
                className="btn-glass-primary w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                <span>{bn ? 'গার্ডিয়ান লগইন' : 'Guardian Login'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={onBrowseTuitions}
              className="btn-glass-3d w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl text-sm font-semibold text-[var(--text-primary)] whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span>{bn ? 'লগইন ছাড়া শুধু টিউশন দেখুন' : 'Browse Tuitions Only'}</span>
            </button>
          </div>
        </div>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-4 sm:px-6 pb-6 pt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-[var(--text-muted)]">
        <p className="text-center">
          <span
            onClick={handleCopyrightClick}
            className="select-none cursor-default"
          >
            ©
          </span>{' '}
          <span className="font-mono-nums">2026</span> {t.footer.rights}
        </p>
      </footer>
    </div>
  );
};
