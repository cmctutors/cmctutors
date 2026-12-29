import React, { useMemo, useState } from 'react';
import {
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
    if (!phone || !/^\d{4}$/.test(nextPin)) {
      setStatusMsg('Enter mobile # and 4-digit PIN');
      return;
    }
    setBusyKey(`pin:${acc.phoneKey}`);
    setStatusMsg(null);
    try {
      await onResetAccountPin(acc.role, acc.phoneKey, phone, nextPin);
      setPhoneInputs((prev) => ({ ...prev, [acc.phoneKey]: '' }));
      setPinInputs((prev) => ({ ...prev, [acc.phoneKey]: '' }));
      setStatusMsg(`PIN updated: ${acc.name}`);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setStatusMsg(
        code === 'PHONE_MISMATCH'
          ? 'Mobile # mismatch'
          : code === 'INVALID_PHONE'
          ? 'Invalid BD mobile #'
          : err instanceof Error
          ? err.message
          : 'Reset failed'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteAcc = async (acc: AdminAccountSummary) => {
    setBusyKey(`del:${acc.phoneKey}`);
    setStatusMsg(null);
    try {
      await onDeleteAccount(acc.role, acc.phoneKey);
      setStatusMsg(`Deleted: ${acc.name}`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePushAll = async () => {
    setBusyKey('push');
    setStatusMsg(null);
    try {
      await onPushAllConfig(catalog, content ?? defaultContent);
      setStatusMsg('Config pushed');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Push failed');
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
      setStatusMsg('Backup exported');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Export failed');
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
      setStatusMsg(`Cleared ${res.deletedCount} docs`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Clear failed');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-3.5">
      {statusMsg && (
        <div className="glass-panel rounded-xl px-3.5 py-2 text-xs font-medium text-[var(--accent)]">
          {statusMsg}
        </div>
      )}

      {/* Firebase Controls */}
      <section className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              Firebase
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busyKey !== null}
              title="Push all config to Firebase"
              aria-label="Push all config to Firebase"
              onClick={() => void handlePushAll()}
              className="btn-glass-primary w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer disabled:opacity-50"
            >
              <CloudUpload className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={busyKey !== null}
              title="Export JSON backup"
              aria-label="Export JSON backup"
              onClick={() => void handleExport()}
              className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-red-300/60 bg-red-50/40 p-3 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'tutors', label: 'Tutors' },
                { key: 'tuitions', label: 'Tuitions' },
                { key: 'applications', label: 'Apps' },
                { key: 'notifications', label: 'Alerts' },
                { key: 'accounts', label: 'Accounts' },
                { key: 'siteConfig', label: 'Config' },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/75 border border-red-200/70 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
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

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Type DELETE"
              className="flex-1 min-w-0 h-9 px-3 rounded-xl text-xs font-mono-nums bg-white/85 border border-red-300/70 text-[var(--text-primary)]"
            />
            <button
              type="button"
              disabled={!confirmReady || busyKey !== null}
              title="Clear selected Firebase data"
              aria-label="Clear selected Firebase data"
              onClick={() => void handleClear()}
              className="btn-glass-danger w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-xl cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Accounts + PIN Reset */}
      <section className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              Accounts ({accounts.length})
            </h2>
          </div>

          <div className="relative w-36 sm:w-48">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find..."
              className="w-full h-8 pl-8 pr-2.5 rounded-xl text-xs glass-subtle text-[var(--text-primary)]"
            />
          </div>
        </div>

        {filteredAccounts.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] text-center py-4">No accounts</p>
        ) : (
          <div className="space-y-2 max-h-[55dvh] overflow-y-auto pr-1">
            {filteredAccounts.map((acc) => (
              <article
                key={`${acc.role}:${acc.phoneKey}`}
                className="glass-subtle rounded-2xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-[10px] font-medium text-[var(--accent)] uppercase">
                    {acc.role}
                  </p>
                  <h3 className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                    {acc.name}
                  </h3>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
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
                    placeholder="01XXXXXXXXX"
                    className="w-28 h-8 px-2 rounded-lg text-xs font-mono-nums glass-panel text-[var(--text-primary)]"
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
                    placeholder="PIN"
                    className="w-14 h-8 px-2 rounded-lg text-xs font-mono-nums text-center glass-panel text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    title={`Set 4-digit PIN for ${acc.name}`}
                    aria-label={`Set 4-digit PIN for ${acc.name}`}
                    onClick={() => void handleResetPin(acc)}
                    className="btn-glass-primary w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    title={`Delete ${acc.name}`}
                    aria-label={`Delete ${acc.name}`}
                    onClick={() => void handleDeleteAcc(acc)}
                    className="btn-glass-danger w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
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
