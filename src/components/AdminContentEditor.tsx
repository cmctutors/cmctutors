import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CloudUpload,
  Compass,
  DoorOpen,
  FileText,
  GraduationCap,
  KeyRound,
  Layers,
  LayoutTemplate,
  MousePointerClick,
  Save,
  Search,
  Shield,
  Sliders,
  Tag,
} from 'lucide-react';
import { Language, SiteCatalog, SiteContent } from '../types';
import { DEFAULT_SITE_CONTENT, useSiteContentMeta } from '../i18n/SiteContentContext';

interface AdminContentEditorProps {
  lang: Language;
  catalog: SiteCatalog;
  content: SiteContent | null;
  onSaveContent: (next: SiteContent) => Promise<void>;
  onPushAll: (catalog: SiteCatalog, content: SiteContent) => Promise<void>;
}

const SECTION_META: Record<string, { label: string; Icon: React.FC<{ className?: string }> }> = {
  nav: { label: 'Nav', Icon: Compass },
  tuitionBoard: { label: 'Board', Icon: BookOpen },
  guardianDash: { label: 'Guardian', Icon: Shield },
  tutorDash: { label: 'Tutor', Icon: GraduationCap },
  admin: { label: 'Admin', Icon: Sliders },
  hero: { label: 'Buttons', Icon: MousePointerClick },
  footer: { label: 'Footer', Icon: LayoutTemplate },
  auth: { label: 'Auth', Icon: KeyRound },
  tutorDirectory: { label: 'Labels', Icon: Tag },
  gateway: { label: 'Gateway', Icon: DoorOpen },
  sections: { label: 'Sections', Icon: Layers },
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
    <section className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
          <h2 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate">
            Text (EN)
          </h2>
          <span className="text-[10px] font-mono-nums text-[var(--text-muted)] shrink-0">
            {hasRemoteCatalog ? 'C✓' : 'C—'} {hasRemoteContent ? 'T✓' : 'T—'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={busy !== null}
            title="Push all config to Firebase"
            aria-label="Push all config to Firebase"
            onClick={() => void handlePushAll()}
            className="btn-glass-3d w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer disabled:opacity-50"
          >
            <CloudUpload className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={busy !== null}
            title="Save site text"
            aria-label="Save site text"
            onClick={() => void handleSave()}
            className="btn-glass-primary w-9 h-9 inline-flex items-center justify-center rounded-xl cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {msg && (
        <div className="glass-subtle rounded-xl px-3.5 py-2 text-xs text-[var(--accent)] font-medium">
          {msg}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 rounded-2xl glass-subtle overflow-x-auto max-w-full">
          {sections.map((sec) => {
            const meta = SECTION_META[sec] ?? { label: sec, Icon: FileText };
            const SecIcon = meta.Icon;
            const active = !search.trim() && selectedSection === sec;
            return (
              <button
                key={sec}
                type="button"
                title={meta.label}
                aria-label={meta.label}
                onClick={() => {
                  setSearch('');
                  setSelectedSection(sec);
                }}
                className={`w-9 h-9 shrink-0 rounded-xl inline-flex items-center justify-center cursor-pointer ${
                  active
                    ? 'btn-glass-primary'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <SecIcon className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-48 shrink-0">
          <Search
            className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find..."
            className="w-full h-9 pl-8 pr-3 rounded-xl text-xs glass-subtle text-[var(--text-primary)]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[58dvh] overflow-y-auto pr-1">
        {activeFields.length === 0 ? (
          <p className="sm:col-span-2 text-xs text-[var(--text-muted)] py-6 text-center">
            No matches
          </p>
        ) : (
          activeFields.map(({ section, key }) => (
            <div key={`${section}.${key}`} className="glass-subtle rounded-xl p-2.5 space-y-1">
              <label className="block text-[10px] font-mono-nums text-[var(--text-muted)] truncate">
                {section}.{key}
              </label>
              <input
                type="text"
                maxLength={400}
                value={draft.en[section]?.[key] ?? ''}
                onChange={(e) => handleFieldChange(section, key, e.target.value)}
                className="w-full h-8 px-2.5 rounded-lg text-xs glass-panel text-[var(--text-primary)]"
              />
            </div>
          ))
        )}
      </div>
    </section>
  );
};
