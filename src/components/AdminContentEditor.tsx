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

const SECTION_LABELS: Record<string, string> = {
  nav: 'Nav',
  tuitionBoard: 'Board',
  guardianDash: 'Guardian',
  tutorDash: 'Tutor',
  admin: 'Admin',
  hero: 'Buttons',
  footer: 'Footer',
  auth: 'Auth',
  tutorDirectory: 'Labels',
  gateway: 'Gateway',
  sections: 'Sections',
  modes: 'Modes',
};

export const AdminContentEditor: React.FC<AdminContentEditorProps> = ({
  catalog,
  content,
  onSaveContent,
  onPushAll,
}) => {
  const { hasRemoteCatalog, hasRemoteContent } = useSiteContentMeta();
  const sections = useMemo(
    () => Object.keys(DEFAULT_SITE_CONTENT.en).filter((s) => s !== 'modes'),
    []
  );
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
          const enVal = draft.en[sec]?.[k] ?? '';
          if (`${sec}.${k} ${enVal}`.toLowerCase().includes(q)) {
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

  const handleFieldChange = (section: string, key: string, value: string) => {
    setDraft((prev) => ({
      ...prev,
      en: {
        ...prev.en,
        [section]: {
          ...(prev.en[section] ?? {}),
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
      setMsg('Saved');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(null);
    }
  };

  const handlePushAll = async () => {
    setBusy('push');
    setMsg(null);
    try {
      await onPushAll(catalog, draft);
      setMsg('Pushed to Firebase');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Push failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="glass-panel rounded-3xl p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Text (EN)
          </h2>
          <span className="text-[11px] font-mono-nums text-[var(--text-muted)]">
            {hasRemoteCatalog ? 'Catalog ✓' : 'Catalog —'} · {hasRemoteContent ? 'Copy ✓' : 'Copy —'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handlePushAll()}
            className="btn-glass-3d h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-60"
          >
            <CloudUpload className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>{busy === 'push' ? 'Pushing...' : 'Push All'}</span>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleSave()}
            className="btn-glass-primary h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{busy === 'save' ? 'Saving...' : 'Save'}</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="glass-subtle rounded-xl px-3.5 py-2 text-xs text-[var(--accent)] font-medium">
          {msg}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap gap-1.5">
          {sections.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => {
                setSearch('');
                setSelectedSection(sec);
              }}
              className={`h-8 px-3 rounded-xl text-xs font-medium cursor-pointer ${
                !search.trim() && selectedSection === sec
                  ? 'btn-glass-primary'
                  : 'btn-glass-3d text-[var(--text-secondary)]'
              }`}
            >
              {SECTION_LABELS[sec] ?? sec}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-52 shrink-0">
          <Search
            className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find..."
            className="w-full h-8 pl-8 pr-3 rounded-xl text-xs glass-subtle text-[var(--text-primary)]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[60dvh] overflow-y-auto pr-1">
        {activeFields.length === 0 ? (
          <p className="sm:col-span-2 text-xs text-[var(--text-muted)] py-6 text-center">
            No matches
          </p>
        ) : (
          activeFields.map(({ section, key }) => (
            <div key={`${section}.${key}`} className="glass-subtle rounded-xl p-3 space-y-1">
              <label className="block text-[11px] font-mono-nums text-[var(--text-muted)]">
                {section}.{key}
              </label>
              <input
                type="text"
                maxLength={400}
                value={draft.en[section]?.[key] ?? ''}
                onChange={(e) => handleFieldChange(section, key, e.target.value)}
                className="w-full h-9 px-3 rounded-lg text-xs sm:text-sm glass-panel text-[var(--text-primary)]"
              />
            </div>
          ))
        )}
      </div>
    </section>
  );
};
