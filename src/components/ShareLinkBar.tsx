import { useState } from 'react';
import { Check, Copy, Link2, Share2 } from 'lucide-react';
import { Language } from '../types';

interface ShareLinkBarProps {
  url: string;
  lang: Language;
  label?: string;
  compact?: boolean;
  onCopied?: (url: string) => void;
}

export function ShareLinkBar({
  url,
  lang,
  label,
  compact = false,
  onCopied,
}: ShareLinkBarProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    onCopied?.(url);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: label || 'CMC Tutors',
          url,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    await handleCopy();
  };

  if (compact) {
    return (
      <div className="inline-flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleCopy}
          title={lang === 'bn' ? 'লিংক কপি করুন' : 'Copy link'}
          className="btn-glass-3d inline-flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copied
            ? lang === 'bn'
              ? 'কপি হয়েছে'
              : 'Copied'
            : lang === 'bn'
              ? 'লিংক কপি'
              : 'Copy link'}
        </button>
        <button
          type="button"
          onClick={handleShare}
          title={lang === 'bn' ? 'শেয়ার করুন' : 'Share'}
          className="btn-glass-primary inline-flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
        >
          <Share2 className="h-3.5 w-3.5" />
          {lang === 'bn' ? 'শেয়ার' : 'Share'}
        </button>
      </div>
    );
  }

  return (
    <div className="glass-subtle rounded-2xl p-3.5">
      {label && (
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
          <Link2 className="h-3.5 w-3.5 shrink-0" />
          <span>{label}</span>
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 truncate rounded-xl glass-panel px-3 py-2 font-mono-nums text-xs text-[var(--text-secondary)]">
          {url}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="btn-glass-3d inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied
              ? lang === 'bn'
                ? 'কপি হয়েছে'
                : 'Copied'
              : lang === 'bn'
                ? 'কপি'
                : 'Copy'}
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="btn-glass-primary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Share2 className="h-3.5 w-3.5" />
            {lang === 'bn' ? 'শেয়ার' : 'Share'}
          </button>
        </div>
      </div>
    </div>
  );
}
