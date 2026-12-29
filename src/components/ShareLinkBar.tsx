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

  const copyLabel = copied
    ? lang === 'bn'
      ? 'কপি হয়েছে'
      : 'Copied'
    : lang === 'bn'
      ? 'লিংক কপি করুন'
      : 'Copy link';
  const shareLabel = lang === 'bn' ? 'শেয়ার করুন' : 'Share';

  if (compact) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleCopy}
          title={copyLabel}
          aria-label={copyLabel}
          className="btn-glass-3d inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-[var(--text-primary)]"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          onClick={handleShare}
          title={shareLabel}
          aria-label={shareLabel}
          className="btn-glass-primary inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl"
        >
          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="glass-subtle rounded-2xl p-3">
      {label && (
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
          <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </div>
      )}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 truncate rounded-xl glass-panel px-3 py-2 font-mono-nums text-xs text-[var(--text-secondary)]">
          {url}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          title={copyLabel}
          aria-label={copyLabel}
          className="btn-glass-3d inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--text-primary)]"
        >
          {copied ? (
            <Check className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          onClick={handleShare}
          title={shareLabel}
          aria-label={shareLabel}
          className="btn-glass-primary inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl"
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
