import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, LogOut, Search, User, X } from 'lucide-react';
import { AppView, GuardianSession, Language, TutorSession } from '../types';
import { getCopy } from '../i18n/translations';

interface NavbarProps {
  view: AppView;
  onNavigate: (view: AppView) => void;
  lang: Language;
  onSetLang: (lang: Language) => void;
  tutorSession: TutorSession | null;
  guardianSession: GuardianSession | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onOpenAuth: (role: 'tutor' | 'guardian') => void;
  onSignOut: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  view,
  onNavigate,
  lang,
  onSetLang,
  tutorSession,
  guardianSession,
  searchQuery,
  onSearchChange,
  onOpenAuth,
  onSignOut,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const t = getCopy(lang);
  const bn = lang === 'bn';
  const isLoggedIn = Boolean(tutorSession || guardianSession);
  const profileView: AppView = guardianSession ? 'guardian' : 'tutor';
  const isProfileActive = view === profileView;

  useEffect(() => {
    if (searchOpen) {
      inputRef.current?.focus();
    }
  }, [searchOpen]);

  const handleSearchInput = (value: string) => {
    onSearchChange(value);
    if (view !== 'tuitions' && value.trim().length > 0) {
      onNavigate('tuitions');
    }
  };

  const handleToggleSearch = () => {
    setSearchOpen((prev) => !prev);
  };

  const handleCloseSearch = () => {
    setSearchOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 glass-panel border-x-0 border-t-0">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              onNavigate('tuitions');
              setSearchOpen(false);
            }}
            className="font-display text-[15px] sm:text-xl font-bold text-[var(--text-primary)] shrink-0 cursor-pointer whitespace-nowrap rounded-md"
          >
            {t.brand}
          </button>

          <button
            type="button"
            onClick={() => {
              onNavigate('tuitions');
              setSearchOpen(false);
            }}
            className={`h-8 sm:h-9 px-2 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'tuitions' ? 'btn-glass-primary' : 'btn-glass-3d text-[var(--text-primary)]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">{bn ? 'টিউশন' : 'Tuitions'}</span>
            <span className="hidden sm:inline">{bn ? 'টিউশন দেখুন' : 'View Tuitions'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* Search Toggle Button */}
          <button
            type="button"
            onClick={handleToggleSearch}
            aria-label={searchOpen ? (bn ? 'সার্চ বন্ধ করুন' : 'Close search') : (bn ? 'খুঁজুন' : 'Search')}
            aria-expanded={searchOpen}
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl inline-flex items-center justify-center cursor-pointer shrink-0 ${
              searchOpen || searchQuery.trim() ? 'btn-glass-primary' : 'btn-glass-3d'
            }`}
          >
            {searchOpen ? (
              <X className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Search className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          {/* BN / EN Toggle */}
          <div
            className="inline-flex items-center p-0.5 rounded-xl glass-subtle shrink-0"
            role="group"
            aria-label="Language"
          >
            <button
              type="button"
              onClick={() => onSetLang('bn')}
              className={`px-1.5 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'bn'
                  ? 'btn-glass-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              BN
            </button>
            <button
              type="button"
              onClick={() => onSetLang('en')}
              className={`px-1.5 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'en'
                  ? 'btn-glass-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              EN
            </button>
          </div>

          {isLoggedIn ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onNavigate(profileView);
                  setSearchOpen(false);
                }}
                aria-label={bn ? 'প্রোফাইল' : 'Profile'}
                className={`h-8 sm:h-9 px-2 sm:px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  isProfileActive ? 'btn-glass-primary' : 'btn-glass-3d'
                }`}
              >
                <User className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{bn ? 'প্রোফাইল' : 'Profile'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSignOut();
                  setSearchOpen(false);
                }}
                aria-label={t.nav.signOut}
                className="h-8 sm:h-9 px-2 sm:px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 btn-glass-3d whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t.nav.signOut}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                onOpenAuth('tutor');
                setSearchOpen(false);
              }}
              className="h-8 sm:h-9 px-2.5 sm:px-4 rounded-xl text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center btn-glass-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              {bn ? 'লগইন' : 'Login'}
            </button>
          )}
        </div>
      </div>

      {/* Expandable Search Bar Dropdown */}
      {searchOpen && (
        <div className="border-t border-[var(--border-glass)] px-3 sm:px-6 lg:px-8 py-2.5 glass-panel-strong">
          <div className="max-w-7xl mx-auto relative flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => handleSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') handleCloseSearch();
                }}
                placeholder={t.tuitionBoard.searchPlaceholder}
                className="w-full h-10 pl-9 pr-9 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label={bn ? 'মুছুন' : 'Clear search'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
