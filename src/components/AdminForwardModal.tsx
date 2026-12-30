import React, { useEffect, useState } from 'react';
import { Check, Copy, MessageCircle, Send, X } from 'lucide-react';
import { isValidBdPhone, normalizeBdPhone, toWhatsAppHref } from '../utils/rules';
import { adminSendSms } from '../lib/smsClient';

export interface ForwardTarget {
  heading: string;
  defaultPhone: string;
  defaultMessage: string;
  shareUrl: string;
}

interface AdminForwardModalProps {
  target: ForwardTarget | null;
  onClose: () => void;
}

export const AdminForwardModal: React.FC<AdminForwardModalProps> = ({ target, onClose }) => {
  const [phone, setPhone] = useState(target?.defaultPhone ?? '');
  const [message, setMessage] = useState(target?.defaultMessage ?? '');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (target) {
      setPhone(target.defaultPhone);
      setMessage(target.defaultMessage);
      setFeedback(null);
      setCopied(false);
    }
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const cleanPhone = normalizeBdPhone(phone);
  const waHref = toWhatsAppHref(cleanPhone, message);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setFeedback({ kind: 'ok', text: 'Message copied.' });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback({ kind: 'err', text: 'Could not copy message.' });
    }
  };

  const handleSendSms = async () => {
    setFeedback(null);
    if (!isValidBdPhone(cleanPhone)) {
      setFeedback({ kind: 'err', text: 'Enter a valid BD mobile number (01XXXXXXXXX).' });
      return;
    }
    if (message.trim().length < 3) {
      setFeedback({ kind: 'err', text: 'Message is empty.' });
      return;
    }
    setSending(true);
    try {
      const res = await adminSendSms(cleanPhone, message.trim());
      if (res.ok) {
        setFeedback({ kind: 'ok', text: `SMS sent to ${cleanPhone}.` });
      } else {
        setFeedback({ kind: 'err', text: res.error || 'SMS could not be sent.' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-forward-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel-strong w-full max-w-md rounded-3xl p-5 sm:p-6 space-y-4 relative max-h-[92dvh] overflow-y-auto overscroll-contain">
        <button
          type="button"
          onClick={onClose}
          title="Close"
          aria-label="Close forward dialog"
          className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-0.5 pr-10">
          <h2
            id="admin-forward-title"
            className="font-display text-lg font-bold text-[var(--text-primary)]"
          >
            {target.heading}
          </h2>
          <p className="text-[11px] font-mono-nums text-[var(--text-muted)] break-all">
            {target.shareUrl}
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="forward-phone"
            className="text-xs font-medium text-[var(--text-primary)]"
          >
            Recipient Mobile (BD)
          </label>
          <input
            id="forward-phone"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="017XXXXXXXX"
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-mono-nums glass-subtle text-[var(--text-primary)]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="forward-msg"
              className="text-xs font-medium text-[var(--text-primary)]"
            >
              Message
            </label>
            <span className="font-mono-nums text-[10px] text-[var(--text-muted)]">
              {message.length}/450
            </span>
          </div>
          <textarea
            id="forward-msg"
            rows={4}
            maxLength={450}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl text-xs sm:text-sm glass-subtle text-[var(--text-primary)]"
          />
        </div>

        {feedback && (
          <p
            role="status"
            className={`text-xs rounded-xl px-3 py-2 ${
              feedback.kind === 'ok'
                ? 'bg-emerald-500/15 text-emerald-900'
                : 'bg-red-50/90 text-red-800 border border-red-300/70'
            }`}
          >
            {feedback.text}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            title="Copy message"
            aria-label="Copy message"
            onClick={() => void handleCopy()}
            className="btn-glass-3d w-10 h-10 inline-flex items-center justify-center rounded-xl cursor-pointer"
          >
            {copied ? (
              <Check className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            ) : (
              <Copy className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              title="Forward on WhatsApp"
              aria-label="Forward on WhatsApp"
              className="btn-glass-3d w-10 h-10 inline-flex items-center justify-center rounded-xl text-emerald-700"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
            </a>
          )}

          <button
            type="button"
            disabled={sending}
            title="Send SMS via BulkSMSBD"
            aria-label="Send SMS via BulkSMSBD"
            onClick={() => void handleSendSms()}
            className="btn-glass-primary w-10 h-10 inline-flex items-center justify-center rounded-xl disabled:opacity-60 cursor-pointer"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
