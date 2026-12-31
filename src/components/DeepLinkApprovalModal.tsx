import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Lock,
  MessageCircle,
  PhoneCall,
  User,
  X,
} from 'lucide-react';
import { TuitionApplication } from '../types';
import {
  CMC_COLLEGE_NAME,
  formatRemainingTime,
  getApprovalRemainingMs,
  isApprovalWindowExpired,
  toTelHref,
  toWhatsAppHref,
} from '../utils/rules';

interface DeepLinkApprovalModalProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  application: TuitionApplication | null;
  nowMs?: number;
  onClose: () => void;
  onRespond: (
    app: TuitionApplication,
    decision: 'accepted' | 'declined'
  ) => Promise<void>;
}

export const DeepLinkApprovalModal: React.FC<DeepLinkApprovalModalProps> = ({
  open,
  loading,
  error,
  application,
  nowMs,
  onClose,
  onRespond,
}) => {
  const [busy, setBusy] = useState<'accepted' | 'declined' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setBusy(null);
      setActionError(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleDecision = async (decision: 'accepted' | 'declined') => {
    if (!application) return;
    setBusy(decision);
    setActionError(null);
    try {
      await onRespond(application, decision);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw === 'APPROVAL_EXPIRED') {
        setActionError('Approval window expired (24h). Contact option is no longer available.');
      } else if (raw.startsWith('{') || raw.includes('permission-denied') || raw.includes('insufficient permissions')) {
        setActionError('Could not update application. It may have already been responded to or expired.');
      } else {
        setActionError(raw || 'Could not update application. Please try again.');
      }
    } finally {
      setBusy(null);
    }
  };

  const currentMs = nowMs ?? Date.now();
  const isAccepted = application?.status === 'accepted';
  const isDeclined = application?.status === 'declined';
  const isPending = application?.status === 'pending';
  const approvalExpired = Boolean(
    application && isPending && isApprovalWindowExpired(application, currentMs)
  );
  const approvalRemainingMs =
    application && isPending ? getApprovalRemainingMs(application, currentMs) : 0;
  const telHref = application ? toTelHref(application.tutorPhoneShared) : '';
  const waHref = application
    ? toWhatsAppHref(
        application.tutorPhoneShared,
        `Hello ${application.tutorName}, I approved your tuition application on CMC Tutors.`
      )
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 sm:backdrop-blur-sm overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deeplink-approval-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel-strong w-full max-w-md rounded-3xl p-5 sm:p-7 space-y-5 relative max-h-[92dvh] overflow-y-auto overscroll-contain">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close application review"
          className="btn-glass-3d absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {loading ? (
          <div className="py-10 text-center space-y-3">
            <div className="w-10 h-10 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin mx-auto" />
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              Loading tutor application...
            </p>
          </div>
        ) : error || !application ? (
          <div className="py-6 text-center space-y-3 pr-2">
            <AlertCircle className="w-9 h-9 text-amber-700 mx-auto" aria-hidden="true" />
            <h2
              id="deeplink-approval-title"
              className="font-display text-lg font-bold text-[var(--text-primary)]"
            >
              Application Unavailable
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              {error || 'This approval link is invalid or the application was removed.'}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="btn-glass-primary px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        ) : (
          <>
            <div className="space-y-1 pr-9">
              <p className="text-xs font-semibold text-[var(--accent)]">
                {application.tuitionCode ? `#${application.tuitionCode} · ` : ''}
                {isAccepted
                  ? 'Approved'
                  : isDeclined
                  ? 'Declined'
                  : 'Tutor Application Review'}
              </p>
              <h2
                id="deeplink-approval-title"
                className="font-display text-xl font-bold text-[var(--text-primary)]"
              >
                {application.tutorName}
              </h2>
              <p className="text-xs text-[var(--text-muted)] truncate">
                {application.tuitionTitle}
              </p>
            </div>

            <div className="flex items-center gap-4">
              {application.tutorPhotoUrl ? (
                <img
                  src={application.tutorPhotoUrl}
                  alt={application.tutorName}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-2xl object-cover object-top shrink-0 border border-[var(--border-glass)]"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl glass-subtle border border-[var(--border-glass)] flex items-center justify-center text-[var(--text-muted)] shrink-0">
                  <User className="w-9 h-9" aria-hidden="true" />
                </div>
              )}

              <div className="glass-subtle rounded-2xl p-3.5 space-y-1.5 text-xs flex-1 min-w-0">
                <p>
                  <span className="font-semibold text-[var(--text-primary)]">College: </span>
                  <span className="text-[var(--text-secondary)]">{CMC_COLLEGE_NAME}</span>
                </p>
                <p>
                  <span className="font-semibold text-[var(--text-primary)]">Year: </span>
                  <span className="text-[var(--text-secondary)]">{application.tutorYear}</span>
                </p>
                <p>
                  <span className="font-semibold text-[var(--text-primary)]">Session: </span>
                  <span className="text-[var(--text-secondary)]">{application.tutorBatch}</span>
                </p>
              </div>
            </div>

            {application.tutorExperience && (
              <div className="glass-subtle rounded-2xl p-3.5 space-y-1 text-xs">
                <p className="font-semibold text-[var(--text-primary)]">
                  Experience &amp; Tutoring Methods
                </p>
                <p className="text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">
                  {application.tutorExperience}
                </p>
              </div>
            )}

            {isAccepted && application.tutorPhoneShared ? (
              <div className="glass-panel rounded-2xl p-4 space-y-3">
                <div>
                  <p className="text-[11px] font-semibold text-[var(--accent)]">
                    Tutor Mobile Number
                  </p>
                  <p className="font-mono-nums text-lg font-bold text-[var(--text-primary)]">
                    {application.tutorPhoneShared}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {telHref && (
                    <a
                      href={telHref}
                      className="btn-glass-primary flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold"
                    >
                      <PhoneCall className="w-4 h-4" aria-hidden="true" />
                      <span>Call Now</span>
                    </a>
                  )}
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-glass-3d flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-emerald-800"
                    >
                      <MessageCircle className="w-4 h-4" aria-hidden="true" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  We also notified the tutor with your contact number via SMS (if enabled).
                </p>
              </div>
            ) : isAccepted ? (
              <div className="glass-panel rounded-2xl p-4 text-xs font-medium text-[var(--accent)]">
                Approved — tutor mobile number is pending.
              </div>
            ) : isDeclined ? (
              <div className="glass-subtle rounded-2xl p-4 text-xs text-[var(--text-secondary)]">
                This application has been declined.
              </div>
            ) : approvalExpired ? (
              <div
                role="alert"
                className="rounded-2xl p-4 text-xs font-medium bg-red-50/90 border border-red-300/70 text-red-800 flex items-start gap-2"
              >
                <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Approval window expired (24h). Contact option for this tutor is no longer available.
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="rounded-xl px-3.5 py-2.5 text-xs bg-amber-500/12 text-amber-950 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Approve within 24h</span>
                  </span>
                  <span className="font-mono-nums font-bold">
                    {formatRemainingTime(approvalRemainingMs)}
                  </span>
                </div>
                <p className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Tutor mobile number unlocks immediately after you accept.</span>
                </p>
              </div>
            )}

            {actionError && (
              <p
                role="alert"
                className="text-xs text-red-800 bg-red-50/90 border border-red-300/70 rounded-xl px-3.5 py-2.5"
              >
                {actionError}
              </p>
            )}

            {!isAccepted && !isDeclined && !approvalExpired && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleDecision('accepted')}
                  className="btn-glass-primary flex-1 inline-flex items-center justify-center gap-1.5 py-3 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>{busy === 'accepted' ? 'Accepting...' : 'Accept'}</span>
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleDecision('declined')}
                  className="btn-glass-danger flex-1 inline-flex items-center justify-center gap-1.5 py-3 rounded-2xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                  <span>{busy === 'declined' ? 'Declining...' : 'Decline'}</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
