import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  auth,
  collection,
  db,
  DEFAULT_SETTINGS,
  doc,
  getAuthorizedTeamRole,
  getDoc,
  onAuthStateChanged,
  onSnapshot,
  setDoc,
  signOut,
} from './lib/backend';
import { Category, Product, RestaurantSettings, UserProfile } from './types';
import { AuthView } from './components/AuthView';
import { CustomerView } from './components/CustomerView';
import { Flame } from 'lucide-react';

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

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'cliente' | 'equipa'>('cliente');

  const [settings, setSettings] = useState<RestaurantSettings>(DEFAULT_SETTINGS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  // Real-time Settings, Categories, Products listeners
  useEffect(() => {
    const unsubSettings = onSnapshot(doc(db, 'settings', 'main'), (snap) => {
      if (snap.exists()) {
        setSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<RestaurantSettings>) });
      } else {
        setSettings(DEFAULT_SETTINGS);
      }
    });

    const unsubCats = onSnapshot(collection(db, 'categories'), (snap) => {
      const list: Category[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Category, 'id'>),
      }));
      list.sort((a, b) => a.order - b.order);
      setCategories(list);
    });

    const unsubProds = onSnapshot(collection(db, 'products'), (snap) => {
      const list: Product[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Product, 'id'>),
      }));
      list.sort((a, b) => b.createdAt - a.createdAt);
      setProducts(list);
    });

    return () => {
      unsubSettings();
      unsubCats();
      unsubProds();
    };
  }, []);

  // Enforce strict role isolation on URL path (e.g. Balcao cannot open /dono)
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

  // Auth listener & user role resolution
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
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

    return () => unsub();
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

  // Show Auth modal/screen when requested by unauthenticated visitor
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

  // Role-based routing
  if (currentUser?.role === 'dono') {
    return (
      <Suspense fallback={loadingFallback}>
        <OwnerView
          settings={settings}
          categories={categories}
          products={products}
          currentUser={currentUser}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  if (currentUser?.role === 'balcao') {
    return (
      <Suspense fallback={loadingFallback}>
        <CounterView
          settings={settings}
          categories={categories}
          products={products}
          currentUser={currentUser}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  if (currentUser?.role === 'cozinha') {
    return (
      <Suspense fallback={loadingFallback}>
        <KitchenView
          settings={settings}
          currentUser={currentUser}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  // Default: Customer / Public Beach Storefront
  return (
    <CustomerView
      settings={settings}
      categories={categories}
      products={products}
      currentUser={currentUser}
      onRequireAuth={(mode = 'cliente') => {
        setAuthInitialMode(mode);
        setShowAuthScreen(true);
      }}
      onLogout={handleLogout}
    />
  );
}
