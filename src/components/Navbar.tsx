import React, { useState } from 'react';
import { Menu, Search, X } from 'lucide-react';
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const t = getCopy(lang);
  const bn = lang === 'bn';
  const isLoggedIn = Boolean(tutorSession || guardianSession);

  const navItems: { id: AppView; label: string }[] = tutorSession
    ? [
        { id: 'tuitions', label: t.nav.tuitions },
        { id: 'tutor', label: t.nav.tutor },
      ]
    : guardianSession
    ? [
        { id: 'tuitions', label: t.nav.tuitions },
        { id: 'guardian', label: t.nav.guardian },
      ]
    : [{ id: 'tuitions', label: t.nav.tuitions }];

  const handleNav = (id: AppView) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const handleSearchInput = (value: string) => {
    onSearchChange(value);
    if (view !== 'tuitions' && value.trim().length > 0) {
      onNavigate('tuitions');
    }
  };

  return (
    <header className="sticky top-0 z-40 glass-panel border-x-0 border-t-0">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        <button
          type="button"
          onClick={() => handleNav(tutorSession ? 'tuitions' : guardianSession ? 'guardian' : 'home')}
          className="font-display text-base sm:text-xl font-bold text-[var(--text-primary)] shrink-0 cursor-pointer whitespace-nowrap rounded-md"
        >
          {t.brand}
        </button>

        {/* Search Bar inside Navigation Bar */}
        <div className="relative flex-1 max-w-xs sm:max-w-sm min-w-0">
          <label htmlFor="nav-tuition-search" className="sr-only">
            {t.tuitionBoard.searchPlaceholder}
          </label>
          <Search
            className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--text-muted)] absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="nav-tuition-search"
            type="search"
            value={searchQuery}
            onChange={(e) => handleSearchInput(e.target.value)}
            placeholder={bn ? 'খুঁজুন...' : 'Search...'}
            className="w-full h-9 sm:h-10 pl-8 sm:pl-9 pr-7 rounded-xl text-base sm:text-sm glass-subtle text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label={bn ? 'খোঁজা মুছুন' : 'Clear search'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-5 text-sm font-medium shrink-0"
        >
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--accent)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-[var(--accent)]" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* BN / EN Toggle */}
          <div
            className="hidden sm:inline-flex items-center p-0.5 rounded-xl glass-subtle"
            role="group"
            aria-label="Language"
          >
            <button
              type="button"
              onClick={() => onSetLang('bn')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'en'
                  ? 'btn-glass-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              EN
            </button>
          </div>

          {isLoggedIn ? (
            <button
              type="button"
              onClick={onSignOut}
              className="hidden sm:inline-flex items-center justify-center px-3.5 py-2 rounded-xl text-xs font-semibold btn-glass-3d whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.nav.signOut}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('tutor')}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-semibold btn-glass-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              {bn ? 'লগইন' : 'Login'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl btn-glass-3d cursor-pointer shrink-0"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[var(--border-glass)] px-4 py-3.5 space-y-2.5 glass-panel-strong">
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full min-h-[42px] text-left px-4 py-2 rounded-xl text-sm font-medium cursor-pointer ${
                  active ? 'btn-glass-primary font-semibold' : 'btn-glass-3d'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-glass)]">
            <div className="inline-flex items-center p-0.5 rounded-xl glass-subtle" role="group" aria-label="Language">
              <button
                type="button"
                onClick={() => onSetLang('bn')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  lang === 'bn' ? 'btn-glass-primary' : 'text-[var(--text-secondary)]'
                }`}
              >
                BN
              </button>
              <button
                type="button"
                onClick={() => onSetLang('en')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  lang === 'en' ? 'btn-glass-primary' : 'text-[var(--text-secondary)]'
                }`}
              >
                EN
              </button>
            </div>

            {isLoggedIn ? (
              <button
                type="button"
                onClick={() => {
                  onSignOut();
                  setMobileOpen(false);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold btn-glass-3d cursor-pointer"
              >
                {t.nav.signOut}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onOpenAuth('tutor');
                  setMobileOpen(false);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold btn-glass-primary cursor-pointer"
              >
                {bn ? 'লগইন' : 'Login'}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
