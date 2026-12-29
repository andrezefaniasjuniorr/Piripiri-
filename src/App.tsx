import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  auth,
  collection,
  db,
  DEFAULT_CHICKEN_STOCK,
  DEFAULT_SETTINGS,
  doc,
  getAuthorizedTeamRole,
  getDoc,
  normalizeBrandName,
  onAuthStateChanged,
  onSnapshot,
  setDoc,
  signOut,
} from './lib/backend';
import { LanguageProvider } from './lib/i18n';
import { Category, ChickenStock, Product, RestaurantSettings, UserProfile } from './types';
import { AuthView } from './components/AuthView';
import { CustomerView } from './components/CustomerView';
import { OfflineBanner, PWAInstallFloatingCard } from './components/PWAControls';
import { registerSW } from 'virtual:pwa-register';
import { Flame } from 'lucide-react';

function readCachedJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeCachedJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

const CounterView = lazy(() =>
  import('./components/CounterView').then((m) => ({ default: m.CounterView }))
);
const KitchenView = lazy(() =>
  import('./components/KitchenView').then((m) => ({ default: m.KitchenView }))
);
const OwnerView = lazy(() =>
  import('./components/OwnerView').then((m) => ({ default: m.OwnerView }))
);

const ROLE_ROUTE_PATH: Record<UserProfile['role'], string> = {
  dono: '/dono',
  balcao: '/balcao',
  cozinha: '/cozinha',
  cliente: '/',
};

function AppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'cliente' | 'equipa'>('cliente');

  const [settings, setSettings] = useState<RestaurantSettings>(() => {
    const cached = readCachedJson<Partial<RestaurantSettings>>('ppt_cached_settings', {});
    return {
      ...DEFAULT_SETTINGS,
      ...cached,
      restaurantName: normalizeBrandName(cached.restaurantName || DEFAULT_SETTINGS.restaurantName),
    };
  });
  const [chickenStock, setChickenStock] = useState<ChickenStock>(() => ({
    ...DEFAULT_CHICKEN_STOCK,
    ...readCachedJson<Partial<ChickenStock>>('ppt_cached_chicken', {}),
  }));
  const [categories, setCategories] = useState<Category[]>(() =>
    readCachedJson<Category[]>('ppt_cached_categories', [])
  );
  const [products, setProducts] = useState<Product[]>(() =>
    readCachedJson<Product[]>('ppt_cached_products', [])
  );

  useEffect(() => {
    registerSW({ immediate: true });
  }, []);

  useEffect(() => {
    const unsubSettings = onSnapshot(doc(db, 'settings', 'main'), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<RestaurantSettings>;
        const next = {
          ...DEFAULT_SETTINGS,
          ...data,
          restaurantName: normalizeBrandName(data.restaurantName || DEFAULT_SETTINGS.restaurantName),
        };
        setSettings(next);
        writeCachedJson('ppt_cached_settings', next);
      } else {
        setSettings(DEFAULT_SETTINGS);
      }
    });

    const unsubChicken = onSnapshot(doc(db, 'settings', 'chickenStock'), (snap) => {
      if (snap.exists()) {
        const next = { ...DEFAULT_CHICKEN_STOCK, ...(snap.data() as Partial<ChickenStock>) };
        setChickenStock(next);
        writeCachedJson('ppt_cached_chicken', next);
      } else {
        setChickenStock(DEFAULT_CHICKEN_STOCK);
      }
    });

    const unsubCats = onSnapshot(collection(db, 'categories'), (snap) => {
      const list: Category[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Category, 'id'>),
      }));
      list.sort((a, b) => a.order - b.order);
      setCategories(list);
      writeCachedJson('ppt_cached_categories', list);
    });

    const unsubProds = onSnapshot(collection(db, 'products'), (snap) => {
      const list: Product[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Product, 'id'>),
      }));
      list.sort((a, b) => b.createdAt - a.createdAt);
      setProducts(list);
      writeCachedJson('ppt_cached_products', list);
    });

    return () => {
      unsubSettings();
      unsubChicken();
      unsubCats();
      unsubProds();
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const enforcePath = () => {
      const targetPath = currentUser ? ROLE_ROUTE_PATH[currentUser.role] : '/';
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, '', targetPath);
      }
    };
    enforcePath();
    window.addEventListener('popstate', enforcePath);
    return () => window.removeEventListener('popstate', enforcePath);
  }, [authReady, currentUser]);

  useEffect(() => {
    const offlineTimer = window.setTimeout(() => {
      if (!navigator.onLine) {
        setAuthReady(true);
      }
    }, 1500);

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      window.clearTimeout(offlineTimer);
      if (!fbUser) {
        setCurrentUser(null);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        const mappedRole = fbUser.email ? getAuthorizedTeamRole(fbUser.email) : null;

        if (mappedRole) {
          if (snap.exists()) {
            const existing = snap.data() as UserProfile;
            if (!existing.active) {
              await signOut(auth);
              setCurrentUser(null);
            } else {
              setCurrentUser({ ...existing, role: mappedRole });
            }
          } else {
            const nameByRole = { dono: 'Dono', balcao: 'Balcão', cozinha: 'Cozinha' };
            const teamProfile: UserProfile = {
              uid: fbUser.uid,
              name: nameByRole[mappedRole],
              phone: '',
              email: fbUser.email!.toLowerCase(),
              role: mappedRole,
              active: true,
              createdAt: Date.now(),
            };
            await setDoc(userRef, teamProfile);
            setCurrentUser(teamProfile);
          }
        } else if (snap.exists()) {
          const profile = snap.data() as UserProfile;
          if (!profile.active) {
            await signOut(auth);
            setCurrentUser(null);
          } else {
            setCurrentUser(profile);
          }
        } else {
          setCurrentUser(null);
        }
      } catch {
        setCurrentUser(null);
      } finally {
        setAuthReady(true);
      }
    });

    return () => {
      window.clearTimeout(offlineTimer);
      unsub();
    };
  }, []);

  const handleLogout = async () => {
    await signOut(auth);
    setCurrentUser(null);
    setShowAuthScreen(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#08080A] flex flex-col items-center justify-center gap-3 text-white/60">
        <Flame className="w-8 h-8 text-[#FF5500] animate-pulse" />
      </div>
    );
  }

  if (!currentUser && showAuthScreen) {
    return (
      <AuthView
        settings={settings}
        initialMode={authInitialMode}
        onBackToMenu={() => setShowAuthScreen(false)}
        onAuthenticated={(profile) => {
          setCurrentUser(profile);
          setShowAuthScreen(false);
        }}
      />
    );
  }

  const loadingFallback = (
    <div className="min-h-screen bg-[#08080A] flex flex-col items-center justify-center gap-3 text-white/60">
      <Flame className="w-8 h-8 text-[#FF5500] animate-pulse" />
    </div>
  );

  if (currentUser?.role === 'dono') {
    return (
      <>
        <OfflineBanner />
        <Suspense fallback={loadingFallback}>
          <OwnerView
            settings={settings}
            chickenStock={chickenStock}
            categories={categories}
            products={products}
            currentUser={currentUser}
            onLogout={handleLogout}
          />
        </Suspense>
      </>
    );
  }

  if (currentUser?.role === 'balcao') {
    return (
      <>
        <OfflineBanner />
        <Suspense fallback={loadingFallback}>
          <CounterView
            settings={settings}
            chickenStock={chickenStock}
            products={products}
            currentUser={currentUser}
            onLogout={handleLogout}
          />
        </Suspense>
      </>
    );
  }

  if (currentUser?.role === 'cozinha') {
    return (
      <>
        <OfflineBanner />
        <Suspense fallback={loadingFallback}>
          <KitchenView
            settings={settings}
            products={products}
            currentUser={currentUser}
            onLogout={handleLogout}
          />
        </Suspense>
      </>
    );
  }

  return (
    <>
      <OfflineBanner />
      <CustomerView
        settings={settings}
        chickenStock={chickenStock}
        products={products}
        currentUser={currentUser}
        onRequireAuth={(mode = 'cliente') => {
          setAuthInitialMode(mode);
          setShowAuthScreen(true);
        }}
        onLogout={handleLogout}
      />
      <PWAInstallFloatingCard />
    </>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}
