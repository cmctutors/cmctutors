import React, { createContext, useContext, useMemo } from 'react';
import { CopyMap, Language, SiteContent } from '../types';
import { copy, getCopy } from './translations';

export type SiteCopy = ReturnType<typeof getCopy>;

function extractCopyMap(obj: Record<string, unknown>): CopyMap {
  const out: CopyMap = {};
  for (const [section, value] of Object.entries(obj)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const sectionMap: Record<string, string> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === 'string') {
        sectionMap[k] = v;
      }
    }
    if (Object.keys(sectionMap).length > 0) {
      out[section] = sectionMap;
    }
  }
  return out;
}

export const DEFAULT_SITE_CONTENT: SiteContent = {
  bn: extractCopyMap(copy.bn as unknown as Record<string, unknown>),
  en: extractCopyMap(copy.en as unknown as Record<string, unknown>),
};

export function sanitizeSiteContent(raw: unknown): SiteContent {
  const safeBn: CopyMap = {};
  const safeEn: CopyMap = {};
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const mergeLang = (
    target: CopyMap,
    defaults: CopyMap,
    incoming: unknown
  ) => {
    const incomingObj =
      incoming && typeof incoming === 'object' ? (incoming as Record<string, unknown>) : {};
    for (const [section, fields] of Object.entries(defaults)) {
      const incomingSection =
        incomingObj[section] && typeof incomingObj[section] === 'object'
          ? (incomingObj[section] as Record<string, unknown>)
          : {};
      const nextSection: Record<string, string> = {};
      for (const [key, fallbackVal] of Object.entries(fields)) {
        const candidate = incomingSection[key];
        nextSection[key] =
          typeof candidate === 'string' && candidate.trim().length > 0
            ? candidate.trim().slice(0, 400)
            : fallbackVal;
      }
      target[section] = nextSection;
    }
  };

  mergeLang(safeBn, DEFAULT_SITE_CONTENT.bn, src.bn);
  mergeLang(safeEn, DEFAULT_SITE_CONTENT.en, src.en);

  return { bn: safeBn, en: safeEn };
}

export function buildMergedCopy(lang: Language, content: SiteContent | null): SiteCopy {
  const base = copy[lang] as unknown as Record<string, unknown>;
  const overrides = content ? content[lang] : null;
  if (!overrides) return base as unknown as SiteCopy;

  const merged: Record<string, unknown> = { ...base };
  for (const [section, value] of Object.entries(base)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const secOverride = overrides[section];
      if (secOverride && typeof secOverride === 'object') {
        const nextSec: Record<string, unknown> = { ...(value as Record<string, unknown>) };
        for (const [k, v] of Object.entries(secOverride)) {
          if (typeof v === 'string' && v.trim().length > 0) {
            nextSec[k] = v;
          }
        }
        merged[section] = nextSec;
      }
    }
  }
  return merged as unknown as SiteCopy;
}

interface SiteContentContextValue {
  content: SiteContent | null;
  contentLoaded: boolean;
  hasRemoteContent: boolean;
  hasRemoteCatalog: boolean;
}

const SiteContentContext = createContext<SiteContentContextValue>({
  content: null,
  contentLoaded: false,
  hasRemoteContent: false,
  hasRemoteCatalog: false,
});

export const SiteContentProvider: React.FC<{
  content: SiteContent | null;
  contentLoaded: boolean;
  hasRemoteContent: boolean;
  hasRemoteCatalog: boolean;
  children: React.ReactNode;
}> = ({ content, contentLoaded, hasRemoteContent, hasRemoteCatalog, children }) => {
  const value = useMemo(
    () => ({ content, contentLoaded, hasRemoteContent, hasRemoteCatalog }),
    [content, contentLoaded, hasRemoteContent, hasRemoteCatalog]
  );
  return <SiteContentContext.Provider value={value}>{children}</SiteContentContext.Provider>;
};

export function useSiteContentMeta() {
  return useContext(SiteContentContext);
}

export function useSiteCopy(lang: Language): SiteCopy {
  const { content } = useContext(SiteContentContext);
  return useMemo(() => buildMergedCopy(lang, content), [lang, content]);
}
