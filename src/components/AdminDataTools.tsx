import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CloudUpload,
  Database,
  Download,
  KeyRound,
  Search,
  Trash2,
} from 'lucide-react';
import { Language, SiteCatalog, SiteContent } from '../types';
import {
  AdminAccountSummary,
  ClearFirebaseTargets,
} from '../lib/firestoreService';

interface AdminDataToolsProps {
  lang: Language;
  accounts: AdminAccountSummary[];
  catalog: SiteCatalog;
  content: SiteContent | null;
  onResetAccountPin: (
    role: 'tutor' | 'guardian',
    phoneKey: string,
    phone: string,
    newPin: string
  ) => Promise<void>;
  onDeleteAccount: (role: 'tutor' | 'guardian', phoneKey: string) => Promise<void>;
  onPushAllConfig: (catalog: SiteCatalog, content: SiteContent) => Promise<void>;
  onExportAllData: () => Promise<Record<string, unknown>>;
  onClearData: (targets: ClearFirebaseTargets) => Promise<{ deletedCount: number }>;
  defaultContent: SiteContent;
}

export const AdminDataTools: React.FC<AdminDataToolsProps> = ({
  lang,
  accounts,
  catalog,
  content,
  onResetAccountPin,
  onDeleteAccount,
  onPushAllConfig,
  onExportAllData,
  onClearData,
  defaultContent,
}) => {
  const bn = lang === 'bn';
  const [search, setSearch] = useState('');
  const [phoneInputs, setPhoneInputs] = useState<Record<string, string>>({});
  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [targets, setTargets] = useState<ClearFirebaseTargets>({
    tutors: true,
    tuitions: true,
    applications: true,
    notifications: true,
    accounts: false,
    siteConfig: false,
  });
  const [confirmText, setConfirmText] = useState('');

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((a) =>
      `${a.name} ${a.role} ${a.phoneKey} ${a.tutorId ?? ''}`.toLowerCase().includes(q)
    );
  }, [accounts, search]);

  const anySelected = Object.values(targets).some(Boolean);
  const confirmReady = confirmText.trim().toUpperCase() === 'DELETE' && anySelected;

  const toggleTarget = (key: keyof ClearFirebaseTargets) => {
    setTargets((prev) => ({ ...prev, [key]: !prev[key] }));
    setStatusMsg(null);
  };

  const handleResetPin = async (acc: AdminAccountSummary) => {
    const phone = (phoneInputs[acc.phoneKey] ?? '').trim();
    const nextPin = (pinInputs[acc.phoneKey] ?? '').replace(/\D/g, '').slice(0, 4);
    if (!phone) {
      setStatusMsg(
        bn
          ? 'পিন রিসেট করতে ইউজারের মোবাইল নম্বর (01XXXXXXXXX) দিন।'
          : 'Enter the account mobile number (01XXXXXXXXX) to reset the PIN.'
      );
      return;
    }
    if (!/^\d{4}$/.test(nextPin)) {
      setStatusMsg(bn ? '৪ সংখ্যার নতুন পিন লিখুন।' : 'Enter a 4-digit new PIN.');
      return;
    }
    setBusyKey(`pin:${acc.phoneKey}`);
    setStatusMsg(null);
    try {
      await onResetAccountPin(acc.role, acc.phoneKey, phone, nextPin);
      setPhoneInputs((prev) => ({ ...prev, [acc.phoneKey]: '' }));
      setPinInputs((prev) => ({ ...prev, [acc.phoneKey]: '' }));
      setStatusMsg(
        bn
          ? `${acc.name}-এর পিন সফলভাবে রিসেট করা হয়েছে।`
          : `PIN reset successfully for ${acc.name}.`
      );
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'PHONE_MISMATCH') {
        setStatusMsg(
          bn
            ? 'এই মোবাইল নম্বরটি এই অ্যাকাউন্টের সাথে মিলছে না।'
            : 'That mobile number does not match this account.'
        );
      } else if (code === 'INVALID_PHONE') {
        setStatusMsg(
          bn ? 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)।' : 'Enter a valid BD mobile number.'
        );
      } else {
        setStatusMsg(err instanceof Error ? err.message : 'Failed to reset PIN.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteAcc = async (acc: AdminAccountSummary) => {
    setBusyKey(`del:${acc.phoneKey}`);
    setStatusMsg(null);
    try {
      await onDeleteAccount(acc.role, acc.phoneKey);
      setStatusMsg(
        bn
          ? `${acc.name}-এর অ্যাকাউন্ট মুছে ফেলা হয়েছে।`
          : `Account deleted for ${acc.name}.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to delete account.');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePushAll = async () => {
    setBusyKey('push');
    setStatusMsg(null);
    try {
      await onPushAllConfig(catalog, content ?? defaultContent);
      setStatusMsg(
        bn
          ? 'সকল অপশন ও বাংলা/ইংরেজি লেখা Firebase-এ পুশ করা হয়েছে!'
          : 'All options and bilingual site text pushed to Firebase!'
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to push config.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleExport = async () => {
    setBusyKey('export');
    setStatusMsg(null);
    try {
      const payload = await onExportAllData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cmctutors-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg(
        bn
          ? 'সম্পূর্ণ ব্যাকআপ JSON ফাইল ডাউনলোড হয়েছে।'
          : 'Full backup JSON downloaded.'
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to export data.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleClear = async () => {
    if (!confirmReady) return;
    setBusyKey('clear');
    setStatusMsg(null);
    try {
      const res = await onClearData(targets);
      setConfirmText('');
      setStatusMsg(
        bn
          ? `Firebase থেকে মোট ${res.deletedCount}টি ডকুমেন্ট মুছে ফেলা হয়েছে।`
          : `Cleared ${res.deletedCount} documents from Firebase.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to clear Firebase data.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="glass-panel rounded-xl px-4 py-3 text-sm text-[var(--accent)] font-medium">
          {statusMsg}
        </div>
      )}

      {/* Firebase Push / Export / Wipe Control */}
      <section className="glass-panel rounded-3xl p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              {bn ? 'Firebase ডেটা কন্ট্রোল' : 'Firebase Data Controls'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handlePushAll()}
              className="btn-glass-primary min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-60"
            >
              <CloudUpload className="w-4 h-4" aria-hidden="true" />
              <span>
                {busyKey === 'push'
                  ? bn
                    ? 'পুশ হচ্ছে...'
                    : 'Pushing...'
                  : bn
                  ? 'সব কনফিগ Firebase-এ সেট করুন'
                  : 'Push All Config'}
              </span>
            </button>

            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleExport()}
              className="btn-glass-3d min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              <span>
                {busyKey === 'export'
                  ? bn
                    ? 'তৈরি হচ্ছে...'
                    : 'Exporting...'
                  : bn
                  ? 'সব ডেটা এক্সপোর্ট (JSON)'
                  : 'Export Backup (JSON)'}
              </span>
            </button>
          </div>
        </div>

        {/* Selective Wipe Section */}
        <div className="rounded-2xl border border-red-300/60 bg-red-50/40 p-4 sm:p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <h3 className="text-sm sm:text-base font-semibold text-red-900">
                {bn ? 'Firebase-এর তথ্য ক্লিয়ার / মুছে ফেলুন' : 'Clear All Firebase Data'}
              </h3>
              <p className="text-xs text-red-800/90">
                {bn
                  ? 'যেসব ডেটা মুছতে চান তা নির্বাচন করুন। এটি স্থায়ীভাবে মুছে যাবে—আগে ব্যাকআপ JSON ডাউনলোড করে নেওয়া নিরাপদ।'
                  : 'Select which collections to wipe permanently. Download a JSON backup first.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {(
              [
                { key: 'tutors', label: bn ? 'টিউটর ও ডকুমেন্ট' : 'Tutors & Documents' },
                { key: 'tuitions', label: bn ? 'সকল টিউশন পোস্ট' : 'All Tuitions' },
                { key: 'applications', label: bn ? 'সকল আবেদন' : 'All Applications' },
                { key: 'notifications', label: bn ? 'নোটিফিকেশন' : 'Notifications' },
                { key: 'accounts', label: bn ? 'লগইন অ্যাকাউন্ট (PIN)' : 'Login Accounts (PIN)' },
                { key: 'siteConfig', label: bn ? 'সাইট অপশন ও টেক্সট' : 'Site Options & Copy' },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/70 border border-red-200/70 text-xs sm:text-sm text-[var(--text-primary)] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={targets[item.key]}
                  onChange={() => toggleTarget(item.key)}
                  className="accent-red-700"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={bn ? 'নিশ্চিত করতে DELETE লিখুন' : 'Type DELETE to confirm'}
              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-mono-nums bg-white/85 border border-red-300/70 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-red-600"
            />
            <button
              type="button"
              disabled={!confirmReady || busyKey !== null}
              onClick={() => void handleClear()}
              className="btn-glass-danger min-h-[42px] inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-45"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>
                {busyKey === 'clear'
                  ? bn
                    ? 'মুছে ফেলা হচ্ছে...'
                    : 'Clearing...'
                  : bn
                  ? 'নির্বাচিত ডেটা মুছে ফেলুন'
                  : 'Clear Selected Data'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Accounts List + Admin 4-digit PIN Reset */}
      <section className="glass-panel rounded-3xl p-5 sm:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              {bn
                ? `সকল অ্যাকাউন্ট ও পিন রিসেট (${accounts.length})`
                : `All Accounts & PIN Reset (${accounts.length})`}
            </h2>
          </div>

          <div className="relative w-full sm:w-60">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bn ? 'নাম বা রোল খুঁজুন...' : 'Filter accounts...'}
              className="w-full h-9 pl-9 pr-3 rounded-xl text-xs sm:text-sm glass-subtle text-[var(--text-primary)]"
            />
          </div>
        </div>

        {filteredAccounts.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)] text-center py-6">
            {bn ? 'কোনো অ্যাকাউন্ট পাওয়া যায়নি।' : 'No accounts found.'}
          </p>
        ) : (
          <div className="space-y-2.5 max-h-[55dvh] overflow-y-auto pr-1">
            {filteredAccounts.map((acc) => (
              <article
                key={`${acc.role}:${acc.phoneKey}`}
                className="glass-subtle rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-medium text-[var(--accent)] uppercase">
                    {acc.role === 'tutor' ? (bn ? 'টিউটর' : 'Tutor') : bn ? 'গার্ডিয়ান' : 'Guardian'}
                  </p>
                  <h3 className="font-display font-semibold text-[var(--text-primary)] truncate">
                    {acc.name}
                  </h3>
                  <p className="font-mono-nums text-[11px] text-[var(--text-muted)] truncate">
                    {acc.phoneKey}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    type="tel"
                    inputMode="tel"
                    value={phoneInputs[acc.phoneKey] ?? ''}
                    onChange={(e) =>
                      setPhoneInputs((prev) => ({
                        ...prev,
                        [acc.phoneKey]: e.target.value,
                      }))
                    }
                    placeholder={bn ? 'মোবাইল নম্বর' : 'Mobile #'}
                    className="w-32 h-9 px-2.5 rounded-xl text-xs font-mono-nums glass-panel text-[var(--text-primary)]"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={pinInputs[acc.phoneKey] ?? ''}
                    onChange={(e) =>
                      setPinInputs((prev) => ({
                        ...prev,
                        [acc.phoneKey]: e.target.value.replace(/\D/g, '').slice(0, 4),
                      }))
                    }
                    placeholder={bn ? 'নতুন পিন' : 'New PIN'}
                    className="w-24 h-9 px-2.5 rounded-xl text-xs font-mono-nums text-center glass-panel text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleResetPin(acc)}
                    className="btn-glass-primary h-9 px-3 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-60"
                  >
                    {busyKey === `pin:${acc.phoneKey}`
                      ? '...'
                      : bn
                      ? 'পিন সেট'
                      : 'Reset PIN'}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleDeleteAcc(acc)}
                    className="btn-glass-danger h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{bn ? 'মুছুন' : 'Delete'}</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
