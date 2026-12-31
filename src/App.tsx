import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  AppView,
  ApplicationStatus,
  Gender,
  GuardianNotification,
  GuardianSession,
  GuardianTuitionRecord,
  Language,
  SiteCatalog,
  SiteContent,
  TuitionApplication,
  TuitionPost,
  TuitionPostInput,
  TuitionStatus,
  TutorDocument,
  TutorProfile,
  TutorSession,
  UserRole,
  VerificationStatus,
} from './types';
import { DEFAULT_SITE_CATALOG } from './data/seed';
import { auth, googleProvider } from './lib/firebase';
import {
  AdminAccountSummary,
  ClearFirebaseTargets,
  clearFirebaseDataAdmin,
  confirmApplicationContact,
  createTuitionPost,
  deleteAccountAdmin,
  deleteApplicationAdmin,
  deleteTuitionPost,
  deleteTutorAdmin,
  exportAllFirebaseDataAdmin,
  fetchAllAccountsAdmin,
  fetchAllApplicationsAdmin,
  fetchAllTuitionsAdmin,
  fetchAllTutorsAdmin,
  fetchApplicationByShortCode,
  fetchGuardianApplicationById,
  fetchGuardianApplicationsByPhoneKey,
  fetchGuardianPhoneForSms,
  fetchGuardianTuitionsByPhoneKey,
  fetchOpenTuitions,
  fetchOwnTutorProfile,
  fetchSiteCatalogWithMeta,
  fetchSiteContentWithMeta,
  fetchSmsGatewayConfig,
  fetchTuitionByCode,
  fetchTuitionById,
  fetchTutorApplications,
  fetchTutorDocument,
  loginGuardianWithPhonePin,
  loginTutorWithPhonePin,
  markGuardianNotificationsRead,
  pushAllConfigToFirebase,
  registerGuardianWithPhonePin,
  registerTutorWithPhonePin,
  resetAccountPinAdmin,
  resetPinWithVerifiedPhone,
  respondToApplication,
  saveSiteCatalog,
  saveSiteContent,
  saveSmsGatewayConfig,
  saveTutorProfileAndDocs,
  shareTutorPhoneOnAcceptedApp,
  submitTuitionApplication,
  subscribeGuardianNotifications,
  updateApplicationAdmin,
  updateTuitionPost,
  updateTuitionStatus,
  updateTutorAdmin,
  updateTutorCooldown,
  updateTutorVerificationAdmin,
  uploadTutorVerificationDoc,
} from './lib/firestoreService';
import {
  canTutorApplyWithDocs,
  computeCooldownState,
  getTuitionCode,
  isAuthorizedAdminEmail,
  parseDeepLinkParams,
} from './utils/rules';
import {
  DetectedLocation,
  loadSavedLocation,
  requestBrowserLocationWithStatus,
} from './utils/location';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { AuthModal } from './components/AuthModal';
import { TuitionBoard } from './components/TuitionBoard';
import { GuardianDashboard } from './components/GuardianDashboard';
import { TutorDashboard } from './components/TutorDashboard';
import { AdminPanel } from './components/AdminPanel';
import { DeepLinkApprovalModal } from './components/DeepLinkApprovalModal';
import { SiteContentProvider } from './i18n/SiteContentContext';
import { notifyGuardianNewApplication, notifyTutorAccepted } from './lib/smsClient';

function MainApp() {
  const [view, setView] = useState<AppView>(() => {
    if (typeof window !== 'undefined') {
      const deep = parseDeepLinkParams(window.location.search);
      if (deep.tuitionId || deep.tuitionCode) return 'tuitions';
      if (sessionStorage.getItem('omega_guardian_session')) return 'guardian';
      if (sessionStorage.getItem('omega_tutor_session')) return 'tuitions';
    }
    return 'tuitions';
  });

  const [lang] = useState<Language>('en');

  // Firebase Auth is reserved for Admin oversight only
  const [fbUser, setFbUser] = useState<User | null>(null);

  // Tutor Mobile + PIN session (no PIN/hash ever stored)
  const [tutorSession, setTutorSession] = useState<TutorSession | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem('omega_tutor_session');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as TutorSession;
      if (parsed && parsed.uid && parsed.phoneKey && parsed.name) return parsed;
    } catch {
      return null;
    }
    return null;
  });

  // Guardian Mobile + PIN session (no PIN/hash ever stored)
  const [guardianSession, setGuardianSession] = useState<GuardianSession | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem('omega_guardian_session');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as GuardianSession;
      if (parsed && parsed.phoneKey && parsed.phone && parsed.name) return parsed;
    } catch {
      return null;
    }
    return null;
  });

  // Auto-open the Login Popup on website entry when unauthenticated (unless dismissed or deep-linked to a tuition)
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const hasSession =
      Boolean(sessionStorage.getItem('omega_tutor_session')) ||
      Boolean(sessionStorage.getItem('omega_guardian_session'));
    if (hasSession) return false;
    const deep = parseDeepLinkParams(window.location.search);
    if (
      deep.tuitionId ||
      deep.tuitionCode ||
      deep.appCode ||
      (deep.applicationId && deep.guardianPhoneKey)
    ) {
      return false;
    }
    if (sessionStorage.getItem('cmc_login_popup_seen') === '1') return false;
    return true;
  });

  const [authRole, setAuthRole] = useState<UserRole>(() => {
    if (typeof window !== 'undefined') {
      const deep = parseDeepLinkParams(window.location.search);
      if (deep.appCode || deep.applicationId) return 'guardian';
    }
    return 'tutor';
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [publicTuitions, setPublicTuitions] = useState<TuitionPost[]>([]);
  const [deepLinkTuition, setDeepLinkTuition] = useState<TuitionPost | null>(null);
  const [deepLinkAppOpen, setDeepLinkAppOpen] = useState(false);
  const [deepLinkAppLoading, setDeepLinkAppLoading] = useState(false);
  const [deepLinkAppError, setDeepLinkAppError] = useState<string | null>(null);
  const [deepLinkApp, setDeepLinkApp] = useState<TuitionApplication | null>(null);
  const [catalog, setCatalog] = useState<SiteCatalog>(() => ({
    sessions: [...DEFAULT_SITE_CATALOG.sessions],
    areas: [...DEFAULT_SITE_CATALOG.areas],
    subjects: [...DEFAULT_SITE_CATALOG.subjects],
    studentClasses: [...DEFAULT_SITE_CATALOG.studentClasses],
    curriculums: [...DEFAULT_SITE_CATALOG.curriculums],
  }));
  const [siteContent, setSiteContent] = useState<SiteContent | null>(null);
  const [contentLoaded, setContentLoaded] = useState(false);
  const [hasRemoteContent, setHasRemoteContent] = useState(false);
  const [hasRemoteCatalog, setHasRemoteCatalog] = useState(false);
  const [smsEnabled, setSmsEnabled] = useState(true);

  // Tutor state (scoped to logged-in tutor only)
  const [ownTutorProfile, setOwnTutorProfile] = useState<TutorProfile | null>(null);
  const [ownTutorDoc, setOwnTutorDoc] = useState<TutorDocument | null>(null);
  const [tutorApplications, setTutorApplications] = useState<TuitionApplication[]>([]);

  // Guardian state (scoped strictly to authenticated guardianSession.phoneKey)
  const [guardianTuitions, setGuardianTuitions] = useState<GuardianTuitionRecord[]>([]);
  const [guardianApplications, setGuardianApplications] = useState<TuitionApplication[]>([]);
  const [guardianNotifications, setGuardianNotifications] = useState<GuardianNotification[]>([]);
  const prevUnreadCountRef = useRef(0);

  // Admin state
  const [adminTutors, setAdminTutors] = useState<TutorProfile[]>([]);
  const [adminTuitions, setAdminTuitions] = useState<TuitionPost[]>([]);
  const [adminApps, setAdminApps] = useState<TuitionApplication[]>([]);
  const [adminAccounts, setAdminAccounts] = useState<AdminAccountSummary[]>([]);

  const [toast, setToast] = useState<string | null>(null);
  const [adminAuthLoading, setAdminAuthLoading] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [searchQuery, setSearchQuery] = useState('');

  // Persistent Location record
  const [userLocation, setUserLocation] = useState<DetectedLocation | null>(() =>
    loadSavedLocation()
  );
  const [locating, setLocating] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const refreshLocation = useCallback(
    async (silent = false): Promise<DetectedLocation | null> => {
      setLocating(true);
      try {
        const result = await requestBrowserLocationWithStatus(!silent);
        if (result.location) {
          setUserLocation(result.location);
          if (!silent) {
            const label = result.location.nearestArea ?? `${result.location.lat.toFixed(4)}, ${result.location.lng.toFixed(4)}`;
            showToast(
              lang === 'bn' ? `লোকেশন রেকর্ড হয়েছে: ${label}` : `Location saved: ${label}`
            );
          }
          return result.location;
        }
        if (!silent) {
          showToast(
            result.status === 'denied'
              ? lang === 'bn'
                ? 'লোকেশন পারমিশন বন্ধ আছে।'
                : 'Location permission denied.'
              : lang === 'bn'
              ? 'লোকেশন পাওয়া যায়নি।'
              : 'Could not detect location.'
          );
        }
        return null;
      } finally {
        setLocating(false);
      }
    },
    [lang, showToast]
  );

  useEffect(() => {
    document.documentElement.classList.remove('dark');
    localStorage.removeItem('omega_theme');
  }, []);

  // Prompt location permission once per session on website entry
  useEffect(() => {
    if (sessionStorage.getItem('cmc_geo_prompted') === '1') return;
    sessionStorage.setItem('cmc_geo_prompted', '1');
    void refreshLocation(true);
  }, [refreshLocation]);

  useEffect(() => {
    document.documentElement.lang = 'en';
    localStorage.setItem('omega_lang', 'en');
  }, []);

  const loadPublicTuitions = async () => {
    const remoteTuitions = await fetchOpenTuitions();
    setPublicTuitions(remoteTuitions);
    return remoteTuitions;
  };

  // Load live catalog options + site copy + open tuitions and resolve ?c=<code> or ?tuition=<id> deep links
  useEffect(() => {
    void Promise.all([
      fetchSiteCatalogWithMeta(),
      fetchSiteContentWithMeta(),
      fetchSmsGatewayConfig(),
    ])
      .then(([catRes, contentRes, smsCfg]) => {
        setCatalog(catRes.catalog);
        setHasRemoteCatalog(catRes.exists);
        setSiteContent(contentRes.content);
        setHasRemoteContent(contentRes.exists);
        setSmsEnabled(smsCfg.enabled);
      })
      .finally(() => {
        setContentLoaded(true);
      });
    void loadPublicTuitions().then(async (list) => {
      const deep = parseDeepLinkParams(window.location.search);

      if (deep.appCode) {
        setAuthModalOpen(false);
        setDeepLinkAppOpen(true);
        setDeepLinkAppLoading(true);
        setDeepLinkAppError(null);
        try {
          const { app: foundApp } = await fetchApplicationByShortCode(deep.appCode);
          if (!foundApp) {
            setDeepLinkAppError('This approval link is invalid or expired.');
          } else {
            setDeepLinkApp(foundApp);
            setNowMs(Date.now());
          }
        } catch {
          setDeepLinkAppError('Could not load application details.');
        } finally {
          setDeepLinkAppLoading(false);
        }
        return;
      }

      if (deep.applicationId && deep.guardianPhoneKey) {
        setAuthModalOpen(false);
        setDeepLinkAppOpen(true);
        setDeepLinkAppLoading(true);
        setDeepLinkAppError(null);
        try {
          const foundApp = await fetchGuardianApplicationById(
            deep.guardianPhoneKey,
            deep.applicationId
          );
          if (!foundApp) {
            setDeepLinkAppError('This approval link is invalid or expired.');
          } else {
            setDeepLinkApp(foundApp);
            setNowMs(Date.now());
          }
        } catch {
          setDeepLinkAppError('Could not load application details.');
        } finally {
          setDeepLinkAppLoading(false);
        }
        return;
      }

      if (!deep.tuitionId && !deep.tuitionCode) return;

      if (deep.tuitionCode) {
        const hitByCode = list.find((t) => getTuitionCode(t) === deep.tuitionCode);
        if (hitByCode) {
          setDeepLinkTuition(hitByCode);
          setView('tuitions');
          return;
        }
        const remoteByCode = await fetchTuitionByCode(deep.tuitionCode);
        if (remoteByCode) {
          setDeepLinkTuition(remoteByCode);
          setView('tuitions');
          return;
        }
      }

      if (deep.tuitionId) {
        const hit = list.find((t) => t.id === deep.tuitionId);
        if (hit) {
          setDeepLinkTuition(hit);
          setView('tuitions');
          return;
        }
        const remote = await fetchTuitionById(deep.tuitionId);
        if (remote) {
          setDeepLinkTuition(remote);
          setView('tuitions');
        }
      }
    });
  }, []);

  // Firebase Auth listener (Admin Google Sign-In)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
    });
    return () => unsub();
  }, []);

  const isAdmin = useMemo(() => {
    return isAuthorizedAdminEmail(fbUser?.email, fbUser?.emailVerified);
  }, [fbUser]);

  // Load tutor's own profile, private docs, and own applications when logged in
  useEffect(() => {
    if (!tutorSession) {
      setOwnTutorProfile(null);
      setOwnTutorDoc(null);
      setTutorApplications([]);
      return;
    }

    let cancelled = false;
    const loadTutorData = async () => {
      try {
        const [tProf, tDoc, tApps] = await Promise.all([
          fetchOwnTutorProfile(tutorSession.uid).catch(() => null),
          fetchTutorDocument(tutorSession.uid).catch(() => null),
          fetchTutorApplications(tutorSession.uid).catch(() => []),
        ]);
        if (cancelled) return;
        setOwnTutorProfile(tProf);
        setOwnTutorDoc(tDoc);
        setTutorApplications(tApps);

        if (tProf && tProf.cooldownUntilMs > 0) {
          await updateTutorCooldown(tutorSession.uid, 0, '').catch(() => undefined);
          if (!cancelled) {
            setOwnTutorProfile({ ...tProf, cooldownUntilMs: 0, activeApplicationId: '' });
          }
        }
      } catch (err) {
        console.error('Failed loading tutor data:', err);
      }
    };
    void loadTutorData();
    return () => {
      cancelled = true;
    };
  }, [tutorSession]);

  // Load guardian's own tuitions, applications, and live notifications when logged in
  useEffect(() => {
    if (!guardianSession) {
      setGuardianTuitions([]);
      setGuardianApplications([]);
      setGuardianNotifications([]);
      prevUnreadCountRef.current = 0;
      return;
    }
    const gKey = guardianSession.phoneKey;
    prevUnreadCountRef.current = -1;
    void Promise.all([
      fetchGuardianTuitionsByPhoneKey(gKey).catch(() => []),
      fetchGuardianApplicationsByPhoneKey(gKey).catch(() => []),
    ]).then(([posts, apps]) => {
      setGuardianTuitions(posts);
      setGuardianApplications(apps);
    }).catch((err) => {
      console.warn('Guardian data load failed:', err);
    });

    const unsub = subscribeGuardianNotifications(gKey, (items) => {
      setGuardianNotifications(items);
      const unread = items.filter((n) => !n.read).length;
      if (unread > prevUnreadCountRef.current && prevUnreadCountRef.current >= 0) {
        showToast(
          lang === 'bn'
            ? `নতুন আবেদন এসেছে! (${unread})`
            : `New application! (${unread} unread)`
        );
        void fetchGuardianApplicationsByPhoneKey(gKey)
          .then(setGuardianApplications)
          .catch(() => undefined);
      }
      prevUnreadCountRef.current = unread;
    });
    return () => unsub();
  }, [guardianSession, lang, showToast]);

  // Admin data loader
  const loadAdminData = async () => {
    if (!isAdmin) return;
    try {
      const [allTutors, allTuitions, allApps, allAccounts] = await Promise.all([
        fetchAllTutorsAdmin(),
        fetchAllTuitionsAdmin(),
        fetchAllApplicationsAdmin(),
        fetchAllAccountsAdmin(),
      ]);
      setAdminTutors(allTutors);
      setAdminTuitions(allTuitions);
      setAdminApps(allApps);
      setAdminAccounts(allAccounts);
    } catch (err) {
      console.error('Admin fetch error:', err);
      const raw = err instanceof Error ? err.message : String(err);
      const msg =
        lang === 'bn'
          ? `ডেটা লোড করতে Firebase সমস্যা হয়েছে: ${raw}`
          : `Firebase error loading admin data: ${raw}`;
      setAdminAuthError(msg);
      showToast(msg);
    }
  };

  useEffect(() => {
    if (view === 'admin' && isAdmin) {
      void loadAdminData();
    }
  }, [view, isAdmin]);

  const cooldown = useMemo(() => {
    return computeCooldownState(
      tutorApplications.map((a) => ({
        id: a.id,
        status: a.status,
        createdAtMs: a.createdAtMs ?? 0,
        tuitionTitle: a.tuitionTitle,
      })),
      ownTutorProfile?.cooldownUntilMs ?? 0,
      nowMs
    );
  }, [tutorApplications, ownTutorProfile, nowMs]);

  const hasActiveContactTimer = useMemo(() => {
    const checkAccepted = (apps: TuitionApplication[]) =>
      apps.some(
        (a) =>
          a.status === 'accepted' &&
          !a.contactConfirmed &&
          typeof a.contactWindowUntilMs === 'number' &&
          a.contactWindowUntilMs > nowMs
      );
    const checkPendingApproval = (apps: TuitionApplication[]) =>
      apps.some(
        (a) =>
          a.status === 'pending' &&
          typeof a.createdAtMs === 'number' &&
          a.createdAtMs + 24 * 60 * 60 * 1000 > nowMs
      );
    return (
      checkAccepted(tutorApplications) ||
      checkAccepted(guardianApplications) ||
      checkPendingApproval(guardianApplications) ||
      Boolean(deepLinkAppOpen && deepLinkApp && checkPendingApproval([deepLinkApp]))
    );
  }, [tutorApplications, guardianApplications, deepLinkAppOpen, deepLinkApp, nowMs]);

  useEffect(() => {
    if (!cooldown.locked && !hasActiveContactTimer) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown.locked, hasActiveContactTimer]);

  const appliedTuitionIds = useMemo(() => {
    return new Set(tutorApplications.map((a) => a.tuitionId));
  }, [tutorApplications]);

  const hasCompleteTutorProfile = Boolean(tutorSession);
  const canApplyWithDocs = Boolean(
    tutorSession &&
      canTutorApplyWithDocs(
        ownTutorDoc?.studentIdImage,
        ownTutorDoc?.nidImage,
        ownTutorProfile?.verificationStatus
      )
  );

  const openAuthModal = (role: UserRole) => {
    setAuthError(null);
    setAuthRole(role);
    setAuthModalOpen(true);
  };

  const closeAuthModal = useCallback(() => {
    sessionStorage.setItem('cmc_login_popup_seen', '1');
    setAuthModalOpen(false);
  }, []);

  const formatAuthError = (err: unknown): string => {
    const code = err instanceof Error ? err.message : '';
    const bn = lang === 'bn';
    if (code === 'PHONE_EXISTS') {
      return bn
        ? 'এই নম্বরে অ্যাকাউন্ট আছে। লগইন করুন।'
        : 'Account already exists. Please sign in.';
    }
    if (code === 'INVALID_CREDENTIALS') {
      return bn ? 'মোবাইল বা পিন সঠিক নয়।' : 'Invalid mobile number or PIN.';
    }
    if (code === 'INVALID_PHONE') {
      return bn ? 'সঠিক মোবাইল নম্বর দিন।' : 'Enter a valid BD mobile number.';
    }
    if (code === 'INVALID_PIN') {
      return bn ? '৪ সংখ্যার পিন দিন।' : 'Enter a 4-digit PIN.';
    }
    if (code === 'INVALID_EMAIL') {
      return bn ? 'সঠিক ইমেইল এড্রেস দিন।' : 'Enter a valid email address.';
    }
    return bn ? 'লগইন হয়নি। আবার চেষ্টা করুন।' : 'Authentication failed.';
  };

  const handleTutorLogin = async (phone: string, pin: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const session = await loginTutorWithPhonePin(phone, pin);
      setGuardianSession(null);
      sessionStorage.removeItem('omega_guardian_session');
      setTutorSession(session);
      sessionStorage.setItem('omega_tutor_session', JSON.stringify(session));
      sessionStorage.setItem('cmc_login_popup_seen', '1');
      setAuthModalOpen(false);
      setView('tuitions');
      showToast(lang === 'bn' ? `স্বাগতম, ${session.name}!` : `Welcome, ${session.name}!`);
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleTutorRegister = async (params: {
    phone: string;
    pin: string;
    name: string;
    email?: string;
    year: string;
    batch: string;
    course: string;
    gender: Gender;
    photoUrl: string;
  }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const session = await registerTutorWithPhonePin(params);
      setGuardianSession(null);
      sessionStorage.removeItem('omega_guardian_session');
      setTutorSession(session);
      sessionStorage.setItem('omega_tutor_session', JSON.stringify(session));
      sessionStorage.setItem('cmc_login_popup_seen', '1');
      setAuthModalOpen(false);
      setView('tuitions');
      showToast('Registered! Upload your verification document in Profile to apply.');
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGuardianLogin = async (phone: string, pin: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const session = await loginGuardianWithPhonePin(phone, pin);
      setTutorSession(null);
      sessionStorage.removeItem('omega_tutor_session');
      setGuardianSession(session);
      sessionStorage.setItem('omega_guardian_session', JSON.stringify(session));
      sessionStorage.setItem('cmc_login_popup_seen', '1');
      setAuthModalOpen(false);
      setView('guardian');
      showToast(lang === 'bn' ? `স্বাগতম, ${session.name}!` : `Welcome, ${session.name}!`);
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGuardianRegister = async (params: {
    phone: string;
    pin: string;
    name: string;
    email?: string;
  }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const session = await registerGuardianWithPhonePin(params);
      setTutorSession(null);
      sessionStorage.removeItem('omega_tutor_session');
      setGuardianSession(session);
      sessionStorage.setItem('omega_guardian_session', JSON.stringify(session));
      sessionStorage.setItem('cmc_login_popup_seen', '1');
      setAuthModalOpen(false);
      setView('guardian');
      showToast(lang === 'bn' ? 'অ্যাকাউন্ট তৈরি হয়েছে!' : 'Account created!');
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetPin = async (role: UserRole, phone: string, newPin: string) => {
    const result = await resetPinWithVerifiedPhone({ role, phone, newPin });
    await signOut(auth).catch(() => undefined);

    sessionStorage.setItem('cmc_login_popup_seen', '1');
    if (result.tutorSession) {
      setGuardianSession(null);
      sessionStorage.removeItem('omega_guardian_session');
      setTutorSession(result.tutorSession);
      sessionStorage.setItem('omega_tutor_session', JSON.stringify(result.tutorSession));
      setAuthModalOpen(false);
      setView('tuitions');
    } else if (result.guardianSession) {
      setTutorSession(null);
      sessionStorage.removeItem('omega_tutor_session');
      setGuardianSession(result.guardianSession);
      sessionStorage.setItem('omega_guardian_session', JSON.stringify(result.guardianSession));
      setAuthModalOpen(false);
      setView('guardian');
    }
    showToast(lang === 'bn' ? 'নতুন পিন সেট হয়েছে।' : 'New PIN saved.');
  };

  const handleSignOut = () => {
    setTutorSession(null);
    setGuardianSession(null);
    sessionStorage.removeItem('omega_tutor_session');
    sessionStorage.removeItem('omega_guardian_session');
    sessionStorage.removeItem('omega_entered');
    setOwnTutorProfile(null);
    setOwnTutorDoc(null);
    setTutorApplications([]);
    setGuardianTuitions([]);
    setGuardianApplications([]);
    setGuardianNotifications([]);
    setView('tuitions');
    showToast(lang === 'bn' ? 'লগআউট হয়েছে।' : 'Signed out.');
  };

  const formatAdminFirebaseError = (err: unknown): string => {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    const message = err instanceof Error ? err.message : String(err ?? '');
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const bn = lang === 'bn';

    if (code === 'auth/unauthorized-domain' || message.includes('unauthorized-domain')) {
      return bn
        ? `এই ডোমেইনটি (${host}) Firebase Authentication-এ অনুমোদিত নয়। Firebase Console → Authentication → Settings → Authorized domains-এ "${host}" যোগ করুন।`
        : `This domain (${host}) is not authorized in Firebase Authentication. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    if (code === 'auth/popup-blocked' || message.includes('popup-blocked')) {
      return bn
        ? 'ব্রাউজার পপ-আপ ব্লক করেছে। পপ-আপ অনুমতি দিয়ে আবার চেষ্টা করুন।'
        : 'Popup was blocked by the browser. Allow popups and try again.';
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return bn
        ? 'Google লগইন পপ-আপ বন্ধ করা হয়েছে। আবার চেষ্টা করুন।'
        : 'Google sign-in popup was closed. Please try again.';
    }
    if (code === 'auth/operation-not-allowed') {
      return bn
        ? 'Firebase-এ Google Sign-In চালু করা নেই। Firebase Console → Authentication → Sign-in method থেকে Google চালু করুন।'
        : 'Google Sign-In is disabled. Enable Google in Firebase Console → Authentication → Sign-in method.';
    }
    if (code === 'auth/network-request-failed') {
      return bn
        ? 'নেটওয়ার্ক সমস্যার কারণে Firebase-এ সংযোগ হয়নি। ইন্টারনেট চেক করে আবার চেষ্টা করুন।'
        : 'Network error connecting to Firebase. Check your connection and try again.';
    }
    if (code === 'auth/internal-error' || message.includes('internal-error')) {
      return bn
        ? `Firebase internal error হয়েছে (${host})। ব্রাউজার থার্ড-পার্টি কুকি/অ্যাড-ব্লকার চেক করুন এবং ডোমেইনটি Authorized domains-এ আছে কি না দেখুন।`
        : `Firebase internal error on ${host}. Check third-party cookies/ad blockers and ensure this domain is in Authorized domains.`;
    }
    return code
      ? `${bn ? 'Firebase ত্রুটি' : 'Firebase error'} (${code}): ${message}`
      : message || (bn ? 'অ্যাডমিন লগইন ব্যর্থ হয়েছে।' : 'Admin sign-in failed.');
  };

  const handleAdminGoogleSignIn = async () => {
    if (adminAuthLoading) return;
    setAdminAuthError(null);
    setAdminAuthLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!isAuthorizedAdminEmail(cred.user.email, cred.user.emailVerified)) {
        const pickedEmail = cred.user.email || 'unknown';
        await signOut(auth);
        const msg =
          lang === 'bn'
            ? `এই Google অ্যাকাউন্ট (${pickedEmail}) অ্যাডমিন হিসেবে অনুমোদিত নয়। fahiim.shahriiar@gmail.com নির্বাচন করুন।`
            : `This Google account (${pickedEmail}) is not authorized as admin. Please select fahiim.shahriiar@gmail.com.`;
        setAdminAuthError(msg);
        showToast(msg);
        return;
      }
      await cred.user.getIdToken(true).catch(() => undefined);
      setAdminAuthError(null);
      showToast(lang === 'bn' ? 'অ্যাডমিন লগইন সফল।' : 'Admin sign-in successful.');
    } catch (err) {
      const msg = formatAdminFirebaseError(err);
      setAdminAuthError(msg);
      showToast(msg);
    } finally {
      setAdminAuthLoading(false);
    }
  };

  const handleAdminSignOut = async () => {
    setAdminAuthError(null);
    await signOut(auth);
    showToast(lang === 'bn' ? 'অ্যাডমিন লগআউট হয়েছে।' : 'Admin signed out.');
  };

  const handleSaveTutorProfile = async (params: {
    name: string;
    phone: string;
    year: string;
    batch: string;
    course: string;
    subjects: string[];
    experience: string;
    preferredAreas: string[];
    expectedSalary: number;
    gender: Gender;
    bio: string;
    photoUrl: string;
    birthYear: number;
    studentIdImage: string;
    nidImage: string;
    locationNearestArea?: string;
    locationUpdatedAtMs?: number;
  }) => {
    if (!tutorSession) return;
    const res = await saveTutorProfileAndDocs({
      uid: tutorSession.uid,
      currentVerificationStatus: ownTutorProfile?.verificationStatus ?? 'pending',
      ...params,
    });
    const [updatedProf, updatedDoc] = await Promise.all([
      fetchOwnTutorProfile(tutorSession.uid),
      fetchTutorDocument(tutorSession.uid),
    ]);
    setOwnTutorProfile(updatedProf);
    setOwnTutorDoc(updatedDoc);
    if (res.autoVerified) {
      showToast('Auto-verified! Your ID/NID is saved.');
    }
  };

  const handleUploadVerificationDoc = async (
    kind: 'studentId' | 'nid',
    dataUrl: string,
    phoneOverride?: string,
    birthYearOverride?: number
  ) => {
    if (!tutorSession) return;
    const res = await uploadTutorVerificationDoc({
      uid: tutorSession.uid,
      phone: phoneOverride || ownTutorDoc?.phone || '',
      birthYear: birthYearOverride ?? ownTutorDoc?.birthYear ?? 2002,
      existingStudentIdImage: ownTutorDoc?.studentIdImage ?? '',
      existingNidImage: ownTutorDoc?.nidImage ?? '',
      kind,
      dataUrl,
      currentVerificationStatus: ownTutorProfile?.verificationStatus ?? 'pending',
    });
    setOwnTutorDoc({
      uid: tutorSession.uid,
      phone: res.phone,
      birthYear: res.birthYear,
      studentIdImage: res.studentIdImage,
      nidImage: res.nidImage,
    });
    setOwnTutorProfile((prev) =>
      prev
        ? {
            ...prev,
            hasDocuments: true,
            verified: res.verified,
            verificationStatus: res.verificationStatus,
          }
        : prev
    );
    showToast(
      res.verified
        ? 'Uploaded & auto-verified!'
        : 'Document uploaded.'
    );
  };

  const handlePostTuition = async (data: TuitionPostInput) => {
    const { guardianPhoneKey: gKey } = await createTuitionPost(data);
    await loadPublicTuitions();

    if (guardianSession && guardianSession.phoneKey === gKey) {
      const [posts, apps] = await Promise.all([
        fetchGuardianTuitionsByPhoneKey(gKey),
        fetchGuardianApplicationsByPhoneKey(gKey),
      ]);
      setGuardianTuitions(posts);
      setGuardianApplications(apps);
    }

    if (isAdmin) {
      const allTuitions = await fetchAllTuitionsAdmin();
      setAdminTuitions(allTuitions);
    }
  };

  const handleUpdateTuition = async (
    tuitionId: string,
    guardianPhoneKey: string,
    data: TuitionPostInput
  ) => {
    await updateTuitionPost(tuitionId, guardianPhoneKey, data);
    await loadPublicTuitions();

    if (guardianSession && guardianSession.phoneKey === guardianPhoneKey) {
      const posts = await fetchGuardianTuitionsByPhoneKey(guardianPhoneKey);
      setGuardianTuitions(posts);
    }
    if (isAdmin) {
      const allTuitions = await fetchAllTuitionsAdmin();
      setAdminTuitions(allTuitions);
    }
  };

  const handleUpdateTuitionStatus = async (
    tuitionId: string,
    guardianPhoneKey: string,
    status: TuitionStatus
  ) => {
    await updateTuitionStatus(tuitionId, guardianPhoneKey, status);
    await loadPublicTuitions();

    if (guardianSession && guardianSession.phoneKey === guardianPhoneKey) {
      const posts = await fetchGuardianTuitionsByPhoneKey(guardianPhoneKey);
      setGuardianTuitions(posts);
    }
    if (isAdmin) {
      const allTuitions = await fetchAllTuitionsAdmin();
      setAdminTuitions(allTuitions);
    }
    showToast(
      status === 'closed'
        ? lang === 'bn'
          ? 'টিউশন বন্ধ করা হয়েছে।'
          : 'Tuition closed.'
        : lang === 'bn'
        ? 'টিউশন পুনরায় চালু হয়েছে।'
        : 'Tuition re-opened.'
    );
  };

  const handleDeleteTuition = async (tuitionId: string, gPhoneKey?: string) => {
    await deleteTuitionPost(tuitionId, gPhoneKey);
    setGuardianTuitions((prev) => prev.filter((x) => x.id !== tuitionId));
    setAdminTuitions((prev) => prev.filter((x) => x.id !== tuitionId));
    void loadPublicTuitions();
    showToast(lang === 'bn' ? 'টিউশন মুছে ফেলা হয়েছে।' : 'Tuition deleted.');
  };

  const handleDeleteTutor = async (tutorId: string) => {
    await deleteTutorAdmin(tutorId);
    setAdminTutors((prev) => prev.filter((x) => x.uid !== tutorId));
    showToast(lang === 'bn' ? 'টিউটর মুছে ফেলা হয়েছে।' : 'Tutor deleted.');
  };

  const handleAdminUpdateTutor = async (
    tutorId: string,
    patch: {
      name: string;
      year: string;
      batch: string;
      course: string;
      gender: Gender;
      subjects: string[];
      preferredAreas: string[];
      expectedSalary: number;
      experience: string;
      bio: string;
      verificationStatus: VerificationStatus;
    }
  ) => {
    await updateTutorAdmin(tutorId, patch);
    setAdminTutors((prev) =>
      prev.map((x) =>
        x.uid === tutorId
          ? {
              ...x,
              ...patch,
              verified: patch.verificationStatus === 'approved',
            }
          : x
      )
    );
    showToast(lang === 'bn' ? 'টিউটরের তথ্য আপডেট হয়েছে।' : 'Tutor profile updated.');
  };

  const handleAdminUpdateTuition = async (
    tuitionId: string,
    guardianPhoneKey: string,
    data: TuitionPostInput,
    status: TuitionStatus
  ) => {
    await updateTuitionPost(tuitionId, guardianPhoneKey, data);
    await updateTuitionStatus(tuitionId, guardianPhoneKey, status);
    await loadPublicTuitions();
    if (isAdmin) {
      const allTuitions = await fetchAllTuitionsAdmin();
      setAdminTuitions(allTuitions);
    }
    showToast(lang === 'bn' ? 'টিউশন তথ্য আপডেট হয়েছে।' : 'Tuition updated.');
  };

  const handleAdminUpdateApplication = async (
    app: TuitionApplication,
    patch: {
      status: ApplicationStatus;
      message: string;
      tutorPhoneShared: string;
      guardianPhoneShared: string;
      guardianAddressShared: string;
      contactConfirmed: boolean;
    }
  ) => {
    await updateApplicationAdmin(app, patch);
    setAdminApps((prev) => prev.map((x) => (x.id === app.id ? { ...x, ...patch } : x)));
    if (patch.status === 'accepted') {
      setAdminTuitions((prev) =>
        prev.map((t) =>
          t.id === app.tuitionId
            ? {
                ...t,
                status: 'closed',
                acceptedTutorId: app.tutorId,
                contactConfirmed: Boolean(patch.contactConfirmed),
              }
            : t
        )
      );
    }
    void loadPublicTuitions();
    showToast('Application updated.');
  };

  const handleAdminDeleteApplication = async (app: TuitionApplication) => {
    await deleteApplicationAdmin(app);
    setAdminApps((prev) => prev.filter((x) => x.id !== app.id));
    showToast(lang === 'bn' ? 'আবেদন মুছে ফেলা হয়েছে।' : 'Application deleted.');
  };

  const handleSaveSiteContent = async (nextContent: SiteContent) => {
    const saved = await saveSiteContent(nextContent);
    setSiteContent(saved);
    setHasRemoteContent(true);
    showToast(lang === 'bn' ? 'সাইটের টেক্সট সংরক্ষিত হয়েছে।' : 'Site copy saved.');
  };

  const handlePushAllConfig = async (nextCatalog: SiteCatalog, nextContent: SiteContent) => {
    const saved = await pushAllConfigToFirebase(nextCatalog, nextContent);
    setCatalog(saved.catalog);
    setSiteContent(saved.content);
    setHasRemoteCatalog(true);
    setHasRemoteContent(true);
    showToast(
      lang === 'bn'
        ? 'সকল অপশন ও টেক্সট Firebase-এ পুশ করা হয়েছে!'
        : 'All options & text pushed to Firebase!'
    );
  };

  const handleSubmitApplication = async (tuition: TuitionPost, message: string) => {
    if (!tutorSession) {
      openAuthModal('tutor');
      return;
    }
    const activeTutor =
      ownTutorProfile ?? (await fetchOwnTutorProfile(tutorSession.uid).catch(() => null));
    if (!activeTutor) {
      throw new Error('Could not load your tutor profile. Please try again.');
    }
    const activeDoc =
      ownTutorDoc ?? (await fetchTutorDocument(tutorSession.uid).catch(() => null));
    if (
      !canTutorApplyWithDocs(
        activeDoc?.studentIdImage,
        activeDoc?.nidImage,
        activeTutor.verificationStatus
      )
    ) {
      throw new Error('VERIFICATION_REQUIRED');
    }
    const { id: appId, appCode } = await submitTuitionApplication({
      tuition,
      tutor: activeTutor,
      message,
    });
    // Fire-and-forget SMS notification to guardian with short one-click approval link
    if (smsEnabled) {
      void fetchGuardianPhoneForSms(tuition.guardianPhoneKey, tuition.id).then((gPhone) => {
        if (!gPhone) return;
        void notifyGuardianNewApplication({
          guardianPhone: gPhone,
          applicationId: appId,
          appCode,
          guardianPhoneKey: tuition.guardianPhoneKey,
          tuitionCode: getTuitionCode(tuition),
          tutorName: activeTutor.name,
          tutorYear: activeTutor.year,
        }).catch(() => undefined);
      });
    }
    const updatedApps = await fetchTutorApplications(tutorSession.uid);
    setTutorApplications(updatedApps);
    setOwnTutorProfile({ ...activeTutor, cooldownUntilMs: 0, activeApplicationId: '' });
    void loadPublicTuitions();
    setNowMs(Date.now());
    showToast('Application sent.');
  };

  const handleRespondApp = async (
    app: TuitionApplication,
    decision: 'accepted' | 'declined'
  ) => {
    const post = guardianTuitions.find((p) => p.id === app.tuitionId);
    const result = await respondToApplication(
      app,
      decision,
      post
        ? {
            phone: post.guardianPhone,
            fullAddress: post.fullAddress,
            guardianName: post.guardianName,
            lat: post.locationLat,
            lng: post.locationLng,
          }
        : undefined
    );
    // Immediately update UI state before background sync finishes
    setGuardianApplications((prev) =>
      prev.map((item) => (item.id === app.id ? { ...item, ...result } : item))
    );
    if (decision === 'accepted') {
      setGuardianTuitions((prev) =>
        prev.map((p) =>
          p.id === app.tuitionId
            ? {
                ...p,
                status: 'closed',
                acceptedTutorId: app.tutorId,
                contactWindowUntilMs: result.contactWindowUntilMs,
                contactConfirmed: false,
              }
            : p
        )
      );
    }
    if (guardianSession) {
      Promise.all([
        fetchGuardianApplicationsByPhoneKey(guardianSession.phoneKey),
        fetchGuardianTuitionsByPhoneKey(guardianSession.phoneKey),
      ])
        .then(([gApps, gPosts]) => {
          setGuardianApplications(gApps);
          setGuardianTuitions(gPosts);
        })
        .catch(() => undefined);
    }
    void loadPublicTuitions();
    setNowMs(Date.now());
    if (smsEnabled && decision === 'accepted' && result.tutorPhoneShared && result.guardianPhoneShared) {
      void notifyTutorAccepted({
        tutorPhone: result.tutorPhoneShared,
        guardianPhone: result.guardianPhoneShared,
        guardianName: result.guardianNameShared || post?.guardianName || 'Guardian',
        tuitionCode: app.tuitionCode || '',
        applicationId: app.id,
      }).catch(() => undefined);
    }
    showToast(
      decision === 'accepted'
        ? result.tutorPhoneShared
          ? `Accepted! Tutor mobile: ${result.tutorPhoneShared}`
          : 'Accepted! Tuition closed.'
        : 'Application declined.'
    );
  };

  const handleDeepLinkRespondApp = async (
    app: TuitionApplication,
    decision: 'accepted' | 'declined'
  ) => {
    const result = await respondToApplication(app, decision);
    setDeepLinkApp((prev) => (prev && prev.id === app.id ? { ...prev, ...result } : prev));
    if (smsEnabled && decision === 'accepted' && result.tutorPhoneShared && result.guardianPhoneShared) {
      void notifyTutorAccepted({
        tutorPhone: result.tutorPhoneShared,
        guardianPhone: result.guardianPhoneShared,
        guardianName: result.guardianNameShared || 'Guardian',
        tuitionCode: app.tuitionCode || '',
        applicationId: app.id,
      }).catch(() => undefined);
    }
    if (guardianSession && guardianSession.phoneKey === app.guardianPhoneKey) {
      void Promise.all([
        fetchGuardianApplicationsByPhoneKey(guardianSession.phoneKey),
        fetchGuardianTuitionsByPhoneKey(guardianSession.phoneKey),
      ])
        .then(([gApps, gPosts]) => {
          setGuardianApplications(gApps);
          setGuardianTuitions(gPosts);
        })
        .catch(() => undefined);
    }
    void loadPublicTuitions();
    setNowMs(Date.now());
    showToast(
      decision === 'accepted'
        ? result.tutorPhoneShared
          ? `Approved! Tutor mobile: ${result.tutorPhoneShared}`
          : 'Approved!'
        : 'Application declined.'
    );
  };

  const handleAdminRespondApp = async (
    app: TuitionApplication,
    decision: 'accepted' | 'declined'
  ) => {
    const result = await respondToApplication(app, decision, undefined, { allowExpired: true });
    setAdminApps((prev) =>
      prev.map((item) => (item.id === app.id ? { ...item, ...result } : item))
    );
    if (decision === 'accepted') {
      setAdminTuitions((prev) =>
        prev.map((t) =>
          t.id === app.tuitionId
            ? { ...t, status: 'closed', acceptedTutorId: app.tutorId }
            : t
        )
      );
      if (smsEnabled && result.tutorPhoneShared && result.guardianPhoneShared) {
        void notifyTutorAccepted({
          tutorPhone: result.tutorPhoneShared,
          guardianPhone: result.guardianPhoneShared,
          guardianName: result.guardianNameShared || 'Guardian',
          tuitionCode: app.tuitionCode || '',
          applicationId: app.id,
        }).catch(() => undefined);
      }
    }
    void loadPublicTuitions();
    showToast(decision === 'accepted' ? 'Application accepted.' : 'Application declined.');
  };

  const handleAdminConfirmContact = async (app: TuitionApplication) => {
    await confirmApplicationContact(app);
    setAdminApps((prev) =>
      prev.map((item) => (item.id === app.id ? { ...item, contactConfirmed: true } : item))
    );
    void loadPublicTuitions();
    showToast('Contact confirmed.');
  };

  const handleConfirmContact = async (app: TuitionApplication) => {
    await confirmApplicationContact(app);
    if (guardianSession) {
      const [gApps, gPosts] = await Promise.all([
        fetchGuardianApplicationsByPhoneKey(guardianSession.phoneKey),
        fetchGuardianTuitionsByPhoneKey(guardianSession.phoneKey),
      ]);
      setGuardianApplications(gApps);
      setGuardianTuitions(gPosts);
    }
    if (tutorSession) {
      const tApps = await fetchTutorApplications(tutorSession.uid);
      setTutorApplications(tApps);
    }
    void loadPublicTuitions();
    showToast(lang === 'bn' ? 'যোগাযোগ নিশ্চিত হয়েছে।' : 'Contact confirmed.');
  };

  const handleMarkNotificationsRead = async () => {
    if (!guardianSession) return;
    const unreadIds = guardianNotifications.filter((n) => !n.read).map((n) => n.id);
    await markGuardianNotificationsRead(guardianSession.phoneKey, unreadIds);
    setGuardianNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleSharePhone = async (app: TuitionApplication, phone: string) => {
    await shareTutorPhoneOnAcceptedApp(app, phone);
    if (tutorSession) {
      const updated = await fetchTutorApplications(tutorSession.uid);
      setTutorApplications(updated);
    }
    showToast(lang === 'bn' ? 'নম্বর শেয়ার হয়েছে।' : 'Phone shared.');
  };

  const handleVerifyTutor = async (tutorId: string, status: VerificationStatus) => {
    await updateTutorVerificationAdmin(tutorId, status);
    await loadAdminData();
    showToast(
      status === 'approved'
        ? lang === 'bn'
          ? 'টিউটর অনুমোদিত হয়েছে।'
          : 'Tutor approved.'
        : lang === 'bn'
        ? 'টিউটর বাতিল করা হয়েছে।'
        : 'Tutor rejected.'
    );
  };

  const handleTriggerAdmin = () => {
    setAuthModalOpen(false);
    setView('admin');
    window.scrollTo(0, 0);
  };

  const navigate = (next: AppView) => {
    if (next === 'guardian') {
      if (!guardianSession) {
        openAuthModal('guardian');
        return;
      }
      setView('guardian');
    } else if (next === 'tutor') {
      if (!tutorSession) {
        openAuthModal('tutor');
        return;
      }
      setView('tutor');
    } else if (next === 'home') {
      setView('tuitions');
    } else {
      setView(next);
    }
    window.scrollTo(0, 0);
  };

  return (
    <SiteContentProvider
      content={siteContent}
      contentLoaded={contentLoaded}
      hasRemoteContent={hasRemoteContent}
      hasRemoteCatalog={hasRemoteCatalog}
    >
      <div className="min-h-dvh flex flex-col overflow-x-clip">
        {!contentLoaded && (
          <div
            aria-hidden="true"
            className="h-0.5 w-full bg-[var(--accent)]/25 overflow-hidden fixed top-0 left-0 z-50"
          >
            <div className="h-full w-1/3 bg-[var(--accent)] animate-pulse" />
          </div>
        )}
      <Navbar
        view={view}
        onNavigate={navigate}
        lang={lang}
        tutorSession={tutorSession}
        guardianSession={guardianSession}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenAuth={openAuthModal}
        onSignOut={handleSignOut}
      />

      <main className="flex-1">
        {view === 'tuitions' && (
          <TuitionBoard
            lang={lang}
            tuitions={publicTuitions}
            applications={tutorApplications}
            appliedTuitionIds={appliedTuitionIds}
            cooldown={cooldown}
            nowMs={nowMs}
            hasCompleteTutorProfile={hasCompleteTutorProfile}
            canApplyWithDocs={canApplyWithDocs}
            onGoToVerification={() => {
              setView('tutor');
              window.setTimeout(() => {
                document
                  .getElementById('id-verification')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 120);
            }}
            isSignedIn={Boolean(tutorSession)}
            isGuardianSignedIn={Boolean(guardianSession && !tutorSession)}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery('')}
            userLocation={userLocation}
            preferredAreas={ownTutorProfile?.preferredAreas ?? []}
            preferredSubjects={ownTutorProfile?.subjects ?? []}
            catalog={catalog}
            deepLinkTuition={deepLinkTuition}
            onClearDeepLink={() => setDeepLinkTuition(null)}
            onRequireAuth={() => openAuthModal('tutor')}
            onSubmitApplication={handleSubmitApplication}
          />
        )}

        {view === 'guardian' && !tutorSession && (
          <GuardianDashboard
            lang={lang}
            guardianSession={guardianSession}
            myTuitions={guardianTuitions}
            applications={guardianApplications}
            notifications={guardianNotifications}
            nowMs={nowMs}
            userLocation={userLocation}
            locating={locating}
            onRefreshLocation={() => refreshLocation(false)}
            catalog={catalog}
            onRequireAuth={() => openAuthModal('guardian')}
            onPostTuition={handlePostTuition}
            onUpdateTuition={handleUpdateTuition}
            onUpdateTuitionStatus={handleUpdateTuitionStatus}
            onDeleteTuition={handleDeleteTuition}
            onRespondApp={handleRespondApp}
            onConfirmContact={handleConfirmContact}
            onMarkNotificationsRead={handleMarkNotificationsRead}
          />
        )}

        {view === 'tutor' && (
          <TutorDashboard
            lang={lang}
            tutorSession={tutorSession}
            tutorProfile={ownTutorProfile}
            tutorDoc={ownTutorDoc}
            applications={tutorApplications}
            cooldown={cooldown}
            nowMs={nowMs}
            userLocation={userLocation}
            catalog={catalog}
            onRequireAuth={() => openAuthModal('tutor')}
            onSaveProfile={handleSaveTutorProfile}
            onUploadVerificationDoc={handleUploadVerificationDoc}
            onSharePhone={handleSharePhone}
            onConfirmContact={handleConfirmContact}
          />
        )}

        {view === 'admin' && (
          <AdminPanel
            lang={lang}
            isAdmin={isAdmin}
            tutors={adminTutors}
            tuitions={adminTuitions}
            applications={adminApps}
            userLocation={userLocation}
            locating={locating}
            onRefreshLocation={() => refreshLocation(false)}
            adminAuthLoading={adminAuthLoading}
            adminAuthError={adminAuthError}
            onClearAdminAuthError={() => setAdminAuthError(null)}
            onAdminGoogleSignIn={handleAdminGoogleSignIn}
            onAdminSignOut={handleAdminSignOut}
            onVerifyTutor={handleVerifyTutor}
            onUpdateTutor={handleAdminUpdateTutor}
            onDeleteTutor={handleDeleteTutor}
            onUpdateTuition={handleAdminUpdateTuition}
            onUpdateTuitionStatus={handleUpdateTuitionStatus}
            onDeleteTuition={handleDeleteTuition}
            onUpdateApplication={handleAdminUpdateApplication}
            onRespondApplication={handleAdminRespondApp}
            onConfirmApplicationContact={handleAdminConfirmContact}
            onDeleteApplication={handleAdminDeleteApplication}
            onRefreshData={loadAdminData}
            onPostTuition={handlePostTuition}
            catalog={catalog}
            onSaveCatalog={async (nextCatalog) => {
              const saved = await saveSiteCatalog(nextCatalog);
              setCatalog(saved);
              setHasRemoteCatalog(true);
              showToast(
                lang === 'bn' ? 'অপশন ও সেশন সংরক্ষিত হয়েছে।' : 'Options & sessions saved.'
              );
            }}
            content={siteContent}
            onSaveContent={handleSaveSiteContent}
            onPushAllConfig={handlePushAllConfig}
            accounts={adminAccounts}
            onResetAccountPin={async (role, phoneKey, phone, newPin) => {
              await resetAccountPinAdmin(role, phoneKey, phone, newPin);
              showToast(lang === 'bn' ? 'পিন রিসেট হয়েছে।' : 'Account PIN reset.');
            }}
            onDeleteAccount={async (role, phoneKey) => {
              await deleteAccountAdmin(role, phoneKey);
              setAdminAccounts((prev) =>
                prev.filter((a) => !(a.role === role && a.phoneKey === phoneKey))
              );
              showToast(lang === 'bn' ? 'অ্যাকাউন্ট মুছে ফেলা হয়েছে।' : 'Account deleted.');
            }}
            onExportAllData={exportAllFirebaseDataAdmin}
            onClearData={async (targets: ClearFirebaseTargets) => {
              const res = await clearFirebaseDataAdmin(targets);
              if (targets.tutors) setAdminTutors([]);
              if (targets.tuitions) {
                setAdminTuitions([]);
                setPublicTuitions([]);
              }
              if (targets.applications) setAdminApps([]);
              if (targets.accounts) setAdminAccounts([]);
              if (targets.siteConfig) {
                setSiteContent(null);
                setHasRemoteContent(false);
                setHasRemoteCatalog(false);
              }
              void loadPublicTuitions();
              showToast(
                lang === 'bn'
                  ? `Firebase থেকে ${res.deletedCount}টি ডকুমেন্ট মুছে ফেলা হয়েছে।`
                  : `Cleared ${res.deletedCount} documents from Firebase.`
              );
              return res;
            }}
            smsEnabled={smsEnabled}
            onToggleSmsGateway={async (nextEnabled) => {
              const saved = await saveSmsGatewayConfig(nextEnabled);
              setSmsEnabled(saved);
              showToast(saved ? 'SMS Gateway turned ON.' : 'SMS Gateway turned OFF.');
            }}
          />
        )}
      </main>

      <Footer lang={lang} onTriggerAdmin={handleTriggerAdmin} />

      <AuthModal
        open={authModalOpen}
        defaultRole={authRole}
        lang={lang}
        loading={authLoading}
        error={authError}
        onClose={closeAuthModal}
        onTutorLogin={handleTutorLogin}
        onTutorRegister={handleTutorRegister}
        onGuardianLogin={handleGuardianLogin}
        onGuardianRegister={handleGuardianRegister}
        onResetPin={handleResetPin}
        sessions={catalog.sessions}
      />

      <DeepLinkApprovalModal
        open={deepLinkAppOpen}
        loading={deepLinkAppLoading}
        error={deepLinkAppError}
        application={deepLinkApp}
        nowMs={nowMs}
        onClose={() => {
          setDeepLinkAppOpen(false);
          setDeepLinkApp(null);
          setDeepLinkAppError(null);
          if (
            typeof window !== 'undefined' &&
            (window.location.search.includes('app=') ||
              /[?&]a=/.test(window.location.search))
          ) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
        onRespond={handleDeepLinkRespondApp}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 glass-panel-strong px-5 py-3 rounded-2xl text-sm font-medium text-[var(--text-primary)] max-w-[92vw] text-center"
        >
          {toast}
        </div>
      )}
      </div>
    </SiteContentProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
