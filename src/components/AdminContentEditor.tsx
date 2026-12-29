import React, { useEffect, useMemo, useState } from 'react';
import { CloudUpload, FileText, Save, Search } from 'lucide-react';
import { Language, SiteCatalog, SiteContent } from '../types';
import { DEFAULT_SITE_CONTENT, useSiteContentMeta } from '../i18n/SiteContentContext';

interface AdminContentEditorProps {
  lang: Language;
  catalog: SiteCatalog;
  content: SiteContent | null;
  onSaveContent: (next: SiteContent) => Promise<void>;
  onPushAll: (catalog: SiteCatalog, content: SiteContent) => Promise<void>;
}

const SECTION_LABELS: Record<string, { bn: string; en: string }> = {
  nav: { bn: 'নেভিগেশন', en: 'Navigation' },
  tuitionBoard: { bn: 'টিউশন বোর্ড', en: 'Tuition Board' },
  guardianDash: { bn: 'গার্ডিয়ান পোর্টাল', en: 'Guardian Portal' },
  tutorDash: { bn: 'টিউটর প্রোফাইল', en: 'Tutor Profile' },
  admin: { bn: 'অ্যাডমিন প্যানেল', en: 'Admin Panel' },
  hero: { bn: 'হিরো ও বাটন', en: 'Hero & Buttons' },
  footer: { bn: 'ফুটার', en: 'Footer' },
  auth: { bn: 'লগইন / অথ', en: 'Auth' },
  tutorDirectory: { bn: 'টিউটর লেবেল', en: 'Tutor Labels' },
  gateway: { bn: 'গেটওয়ে', en: 'Gateway' },
  sections: { bn: 'সেকশন', en: 'Sections' },
  modes: { bn: 'ভাষা বাটন', en: 'Language Toggle' },
};

export const AdminContentEditor: React.FC<AdminContentEditorProps> = ({
  lang,
  catalog,
  content,
  onSaveContent,
  onPushAll,
}) => {
  const bn = lang === 'bn';
  const { hasRemoteCatalog, hasRemoteContent } = useSiteContentMeta();
  const sections = useMemo(() => Object.keys(DEFAULT_SITE_CONTENT.en), []);
  const [selectedSection, setSelectedSection] = useState<string>('nav');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<SiteContent>(() => content ?? DEFAULT_SITE_CONTENT);
  const [busy, setBusy] = useState<'save' | 'push' | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraft(content ?? DEFAULT_SITE_CONTENT);
  }, [content]);

  const activeFields = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      const matches: Array<{ section: string; key: string }> = [];
      for (const sec of sections) {
        const keys = Object.keys(DEFAULT_SITE_CONTENT.en[sec] ?? {});
        for (const k of keys) {
          const bnVal = draft.bn[sec]?.[k] ?? '';
          const enVal = draft.en[sec]?.[k] ?? '';
          if (
            `${sec}.${k} ${bnVal} ${enVal}`.toLowerCase().includes(q)
          ) {
            matches.push({ section: sec, key: k });
          }
        }
      }
      return matches;
    }
    return Object.keys(DEFAULT_SITE_CONTENT.en[selectedSection] ?? {}).map((k) => ({
      section: selectedSection,
      key: k,
    }));
  }, [search, sections, selectedSection, draft]);

  const handleFieldChange = (
    targetLang: 'bn' | 'en',
    section: string,
    key: string,
    value: string
  ) => {
    setDraft((prev) => ({
      ...prev,
      [targetLang]: {
        ...prev[targetLang],
        [section]: {
          ...(prev[targetLang][section] ?? {}),
          [key]: value,
        },
      },
    }));
    setMsg(null);
  };

  const handleSave = async () => {
    setBusy('save');
    setMsg(null);
    try {
      await onSaveContent(draft);
      setMsg(
        bn
          ? 'সব টেক্সট সফলভাবে Firebase-এ সংরক্ষিত হয়েছে।'
          : 'All site copy saved live to Firebase.'
      );
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to save copy.');
    } finally {
      setBusy(null);
    }
  };

  const handlePushAll = async () => {
    setBusy('push');
    setMsg(null);
    try {
      await onPushAll(catalog, draft);
      setMsg(
        bn
          ? 'সকল অপশন (সেশন, এরিয়া, বিষয়, শ্রেণি, মাধ্যম) ও সব বাংলা/ইংরেজি টেক্সট Firebase-এ পুশ করা হয়েছে!'
          : 'All options and bilingual site text pushed to Firebase!'
      );
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to push config to Firebase.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="glass-panel rounded-3xl p-5 sm:p-7 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              {bn ? 'সাইটের সকল টেক্সট (Firebase)' : 'All Site Text (Firebase)'}
            </h2>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Catalog: {hasRemoteCatalog ? 'Live in Firebase' : 'Not pushed yet'} · Copy:{' '}
            {hasRemoteContent ? 'Live in Firebase' : 'Not pushed yet'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handlePushAll()}
            className="btn-glass-3d min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-60"
          >
            <CloudUpload className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            <span>
              {busy === 'push'
                ? bn
                  ? 'পুশ হচ্ছে...'
                  : 'Pushing...'
                : bn
                ? 'সকল তথ্য Firebase-এ পুশ করুন'
                : 'Push All to Firebase'}
            </span>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleSave()}
            className="btn-glass-primary min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>
              {busy === 'save'
                ? bn
                  ? 'সেভ হচ্ছে...'
                  : 'Saving...'
                : bn
                ? 'টেক্সট সেভ করুন'
                : 'Save Text'}
            </span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="glass-subtle rounded-xl px-4 py-2.5 text-sm text-[var(--accent)] font-medium">
          {msg}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {sections.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => {
                setSearch('');
                setSelectedSection(sec);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                !search.trim() && selectedSection === sec
                  ? 'btn-glass-primary'
                  : 'btn-glass-3d text-[var(--text-secondary)]'
              }`}
            >
              {SECTION_LABELS[sec]?.[lang] ?? sec}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-56 shrink-0">
          <Search
            className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={bn ? 'টেক্সট খুঁজুন...' : 'Find text...'}
            className="w-full h-9 pl-8 pr-3 rounded-xl text-xs glass-subtle text-[var(--text-primary)]"
          />
        </div>
      </div>

      <div className="space-y-3 max-h-[60dvh] overflow-y-auto pr-1">
        {activeFields.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)] py-6 text-center">
            {bn ? 'কোনো টেক্সট মেলেনি।' : 'No matching text fields.'}
          </p>
        ) : (
          activeFields.map(({ section, key }) => (
            <div
              key={`${section}.${key}`}
              className="glass-subtle rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <div className="sm:col-span-2 text-[11px] font-mono-nums text-[var(--text-muted)]">
                {section}.{key}
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                  বাংলা (BN)
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={draft.bn[section]?.[key] ?? ''}
                  onChange={(e) => handleFieldChange('bn', section, key, e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl text-xs sm:text-sm glass-panel text-[var(--text-primary)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                  English (EN)
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={draft.en[section]?.[key] ?? ''}
                  onChange={(e) => handleFieldChange('en', section, key, e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl text-xs sm:text-sm glass-panel text-[var(--text-primary)]"
                />
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
};
