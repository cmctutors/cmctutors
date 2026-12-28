import React, { useRef } from 'react';
import { Language } from '../types';
import { getCopy } from '../i18n/translations';
import { detectMultiClick } from '../utils/rules';

interface FooterProps {
  lang: Language;
  onTriggerAdmin: () => void;
}

export const Footer: React.FC<FooterProps> = ({ lang, onTriggerAdmin }) => {
  const t = getCopy(lang);
  const clickTimestampsRef = useRef<number[]>([]);

  const handleCopyrightClick = () => {
    const result = detectMultiClick(clickTimestampsRef.current, Date.now(), 5, 2500);
    clickTimestampsRef.current = result.timestamps;
    if (result.triggered) {
      onTriggerAdmin();
    }
  };

  return (
    <footer className="mt-14 border-t border-[var(--border-glass)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm text-[var(--text-muted)]">
        <p className="text-center sm:text-left">
          <span
            onClick={handleCopyrightClick}
            className="select-none cursor-default"
          >
            ©
          </span>{' '}
          <span className="font-mono-nums">2026</span> {t.footer.rights}
        </p>

        <div className="flex items-center gap-3">
          <span>{t.footer.cmcNote}</span>
        </div>
      </div>
    </footer>
  );
};
