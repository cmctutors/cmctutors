import React, { useRef } from 'react';
import { Language } from '../types';
import { useSiteCopy } from '../i18n/SiteContentContext';
import { detectMultiClick } from '../utils/rules';

interface FooterProps {
  lang: Language;
  onTriggerAdmin: () => void;
}

export const Footer: React.FC<FooterProps> = ({ lang, onTriggerAdmin }) => {
  const t = useSiteCopy(lang);
  const clickTimestampsRef = useRef<number[]>([]);

  const handleCopyrightClick = () => {
    const result = detectMultiClick(clickTimestampsRef.current, Date.now(), 5, 2500);
    clickTimestampsRef.current = result.timestamps;
    if (result.triggered) {
      onTriggerAdmin();
    }
  };

  return (
    <footer className="mt-12 border-t border-[var(--border-glass)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex items-center justify-center text-xs sm:text-sm text-[var(--text-muted)]">
        <p className="text-center leading-relaxed">
          <span
            onClick={handleCopyrightClick}
            className="select-none cursor-default"
          >
            ©
          </span>{' '}
          <span className="font-mono-nums">2026</span> {t.footer.rights}
        </p>
      </div>
    </footer>
  );
};
