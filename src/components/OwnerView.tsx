import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Package,
  BarChart3,
  Users,
  Settings,
  ShoppingBag,
  Upload,
  AlertTriangle,
  Power,
  Check,
  X,
  LogOut,
  Trash2,
  Lock,
  Unlock,
  Coffee,
  Layers,
  Store,
  Flame,
  CalendarCheck,
  MessageCircle,
  Edit3,
} from 'lucide-react';
import {
  addDoc,
  approveOrderCancellation,
  collection,
  createStaffAccount,
  db,
  doc,
  formatMT,
  formatTime,
  limit,
  logAudit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from '../lib/backend';
import { compressAndUploadImage } from '../lib/media';
import {
  AuditLog,
  Category,
  ComboItem,
  DailyClose,
  DeliveryZone,
  Order,
  PaymentMethod,
  Product,
  RestaurantSettings,
  UserProfile,
} from '../types';
import { BrandLogo, ProductImage } from './BrandVisuals';
import { CounterView } from './CounterView';
import { KitchenView } from './KitchenView';
import { ChatDrawer } from './ChatDrawer';

interface OwnerViewProps {
  settings: RestaurantSettings;
  categories: Category[];
  products: Product[];
  currentUser: UserProfile;
  onLogout: () => void;
}

type OwnerTab =
  | 'produtos'
  | 'stock'
  | 'pedidos'
  | 'relatorios'
  | 'equipa'
  | 'config'
  | 'balcao'
  | 'cozinha';

export function OwnerView({
  settings,
  categories,
  products,
  currentUser,
  onLogout,
}: OwnerViewProps) {
  const [tab, setTab] = useState<OwnerTab>('produtos');

  // Real-time orders, staff users, audit logs, daily closes
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [dailyCloses, setDailyCloses] = useState<DailyClose[]>([]);
  const [chatOrder, setChatOrder] = useState<Order | null>(null);

  // Category modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catOrder, setCatOrder] = useState(1);
  const [catPhotoUrl, setCatPhotoUrl] = useState('');
  const [catUploading, setCatUploading] = useState(false);

  // Product / Drink / Combo modal state
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodCatId, setProdCatId] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodStock, setProdStock] = useState('20');
  const [prodPhotoUrl, setProdPhotoUrl] = useState('');
  const [prodIsCombo, setProdIsCombo] = useState(false);
  const [prodComboItems, setProdComboItems] = useState<ComboItem[]>([]);
  const [prodUploading, setProdUploading] = useState(false);
  const [prodSaving, setProdSaving] = useState(false);

  // Stock quick edit buffer
  const [stockDrafts, setStockDrafts] = useState<Record<string, number>>({});
  const [stockSavedMsg, setStockSavedMsg] = useState(false);

  // Staff creation state
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPass, setStaffPass] = useState('');
  const [staffRole, setStaffRole] = useState<'balcao' | 'cozinha'>('balcao');
  const [staffError, setStaffError] = useState('');
  const [staffLoading, setStaffLoading] = useState(false);

  // Settings form state
  const [cfg, setCfg] = useState<RestaurantSettings>(settings);
  const [newZoneName, setNewZoneName] = useState('');
  const [newZonePrice, setNewZonePrice] = useState('');
  const [cfgUploading, setCfgUploading] = useState<'logo' | 'cover' | null>(null);
  const [cfgSaved, setCfgSaved] = useState(false);

  // Cancel modal for owner direct cancel
  const [cancelOrderTarget, setCancelOrderTarget] = useState<Order | null>(null);
  const [cancelReasonText, setCancelReasonText] = useState('');

  useEffect(() => {
    setCfg(settings);
  }, [settings]);

  useEffect(() => {
    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(250)),
      (snap) => {
        setOrders(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
        );
      }
    );

    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      const list = snap.docs.map((d) => d.data() as UserProfile);
      list.sort((a, b) => b.createdAt - a.createdAt);
      setUsers(list);
    });

    const unsubLogs = onSnapshot(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(80)),
      (snap) => {
        setAuditLogs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))
        );
      }
    );

    const unsubCloses = onSnapshot(
      query(collection(db, 'dailyCloses'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setDailyCloses(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DailyClose, 'id'>) }))
        );
      }
    );

    return () => {
      unsubOrders();
      unsubUsers();
      unsubLogs();
      unsubCloses();
    };
  }, []);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock < 5).length,
    [products]
  );

  const cancelRequestCount = useMemo(
    () => orders.filter((o) => o.cancelRequested && o.status !== 'cancelado').length,
    [orders]
  );

  // Today's analytics
  const todayStats = useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const startMs = startOfDay.getTime();

    const todaysOrders = orders.filter((o) => o.createdAt >= startMs);
    const validOrders = todaysOrders.filter(
      (o) => o.status !== 'cancelado' && o.paymentStatus === 'pago'
    );
    const cancelledOrders = todaysOrders.filter((o) => o.status === 'cancelado');

    const byMethod: Record<PaymentMethod, number> = {
      Dinheiro: 0,
      'M-Pesa': 0,
      'e-Mola': 0,
      mKesh: 0,
    };

    const productCounts: Record<string, { name: string; qty: number; revenue: number }> = {};
    let totalRevenue = 0;

    validOrders.forEach((o) => {
      totalRevenue += o.total;
      if (byMethod[o.paymentMethod] !== undefined) {
        byMethod[o.paymentMethod] += o.total;
      }
      o.items.forEach((item) => {
        if (!productCounts[item.productId]) {
          productCounts[item.productId] = { name: item.name, qty: 0, revenue: 0 };
        }
        productCounts[item.productId].qty += item.qty;
        productCounts[item.productId].revenue += item.price * item.qty;
      });
    });

    const topProducts = Object.values(productCounts).sort((a, b) => b.qty - a.qty);

    return {
      totalOrders: validOrders.length,
      cancelledCount: cancelledOrders.length,
      totalRevenue,
      byMethod,
      topProducts,
      allCancelled: orders.filter((o) => o.status === 'cancelado'),
    };
  }, [orders]);

  // Handlers
  const handleUploadCategoryPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCatUploading(true);
    try {
      const url = await compressAndUploadImage(file, 'categories', 'category');
      setCatPhotoUrl(url);
    } finally {
      setCatUploading(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    await addDoc(collection(db, 'categories'), {
      name: catName.trim(),
      photoUrl: catPhotoUrl,
      order: Number(catOrder) || 1,
      active: true,
      createdAt: Date.now(),
    });
    await logAudit('Criar Categoria', currentUser, catName.trim());
    setCatName('');
    setCatPhotoUrl('');
    setCatOrder(categories.length + 1);
    setCatModalOpen(false);
  };

  const openNewProductModal = (presetType: 'prato' | 'bebida' | 'combo') => {
    setEditingProdId(null);
    setProdName('');
    setProdPrice('');
    setProdDesc('');
    setProdStock('30');
    setProdPhotoUrl('');
    setProdIsCombo(presetType === 'combo');
    setProdComboItems([]);

    if (presetType === 'bebida') {
      const drinkCat = categories.find((c) =>
        c.name.toLowerCase().includes('bebida')
      );
      setProdCatId(drinkCat?.id || categories[0]?.id || '');
    } else if (presetType === 'combo') {
      const comboCat = categories.find((c) =>
        c.name.toLowerCase().includes('combo')
      );
      setProdCatId(comboCat?.id || categories[0]?.id || '');
    } else {
      setProdCatId(categories[0]?.id || '');
    }
    setProdModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProdId(p.id);
    setProdName(p.name);
    setProdPrice(String(p.price));
    setProdCatId(p.categoryId);
    setProdDesc(p.description || '');
    setProdStock(String(p.stock));
    setProdPhotoUrl(p.photoUrl || '');
    setProdIsCombo(Boolean(p.isCombo));
    setProdComboItems(p.comboItems || []);
    setProdModalOpen(true);
  };

  const handleUploadProductPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProdUploading(true);
    try {
      const url = await compressAndUploadImage(file, 'products', 'product');
      setProdPhotoUrl(url);
    } finally {
      setProdUploading(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim() || !prodPrice || prodSaving) return;
    setProdSaving(true);
    try {
      const payload = {
        name: prodName.trim(),
        price: Number(prodPrice) || 0,
        categoryId: prodCatId || categories[0]?.id || '',
        photoUrl: prodPhotoUrl,
        description: prodDesc.trim(),
        stock: Number(prodStock) || 0,
        isCombo: prodIsCombo,
        comboItems: prodIsCombo ? prodComboItems : [],
      };

      if (editingProdId) {
        await updateDoc(doc(db, 'products', editingProdId), payload);
        await logAudit('Editar Produto', currentUser, prodName.trim(), editingProdId);
      } else {
        const ref = await addDoc(collection(db, 'products'), {
          ...payload,
          active: true,
          createdAt: Date.now(),
        });
        await logAudit('Criar Produto', currentUser, prodName.trim(), ref.id);
      }
      setProdModalOpen(false);
    } finally {
      setProdSaving(false);
    }
  };

  const toggleProductActive = async (p: Product) => {
    await updateDoc(doc(db, 'products', p.id), { active: !p.active });
    await logAudit(
      p.active ? 'Desativar Produto' : 'Ativar Produto',
      currentUser,
      p.name,
      p.id
    );
  };

  const handleSaveStockAll = async () => {
    const updates = Object.entries(stockDrafts).map(([id, val]) =>
      updateDoc(doc(db, 'products', id), { stock: Math.max(0, Number(val)) })
    );
    await Promise.all(updates);
    if (updates.length > 0) {
      await logAudit('Atualizar Stock', currentUser, `${updates.length} produtos`);
    }
    setStockDrafts({});
    setStockSavedMsg(true);
    setTimeout(() => setStockSavedMsg(false), 2000);
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError('');
    setStaffLoading(true);
    try {
      await createStaffAccount(staffName, staffEmail, staffPass, staffRole, currentUser);
      setStaffName('');
      setStaffEmail('');
      setStaffPass('');
    } catch (err: unknown) {
      setStaffError((err as Error).message || 'Erro ao criar conta');
    } finally {
      setStaffLoading(false);
    }
  };

  const toggleUserActive = async (u: UserProfile) => {
    await updateDoc(doc(db, 'users', u.uid), { active: !u.active });
    await logAudit(
      u.active ? 'Bloquear Conta' : 'Ativar Conta',
      currentUser,
      `${u.name} (${u.role})`,
      u.uid
    );
  };

  const handleUploadSettingImg = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'logo' | 'cover'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCfgUploading(field);
    try {
      const url = await compressAndUploadImage(file, 'brand', field);
      setCfg((prev) => ({
        ...prev,
        ...(field === 'logo' ? { logoUrl: url } : { coverUrl: url }),
      }));
    } finally {
      setCfgUploading(null);
    }
  };

  const handleAddDeliveryZone = () => {
    if (!newZoneName.trim() || !newZonePrice) return;
    const zone: DeliveryZone = {
      id: `${Date.now()}`,
      zone: newZoneName.trim(),
      price: Number(newZonePrice) || 0,
    };
    setCfg((prev) => ({
      ...prev,
      deliveryFees: [...(prev.deliveryFees || []), zone],
    }));
    setNewZoneName('');
    setNewZonePrice('');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await setDoc(doc(db, 'settings', 'main'), cfg, { merge: true });
    await logAudit('Atualizar Definições', currentUser, cfg.restaurantName);
    setCfgSaved(true);
    setTimeout(() => setCfgSaved(false), 2000);
  };

  const handleCloseDay = async () => {
    const dateLabel = new Date().toLocaleDateString('pt-PT');
    const closeData: Omit<DailyClose, 'id'> = {
      dateLabel,
      totalOrders: todayStats.totalOrders,
      cancelledOrders: todayStats.cancelledCount,
      totalRevenue: todayStats.totalRevenue,
      byMethod: todayStats.byMethod,
      stockSnapshot: products.map((p) => ({ id: p.id, name: p.name, stock: p.stock })),
      closedBy: currentUser.name,
      createdAt: Date.now(),
    };
    const ref = await addDoc(collection(db, 'dailyCloses'), closeData);
    await logAudit('Fecho do Dia', currentUser, `${dateLabel} · ${formatMT(todayStats.totalRevenue)}`, ref.id);
  };

  const navItems: Array<{ key: OwnerTab; label: string; Icon: React.ElementType; badge?: number }> = [
    { key: 'produtos', label: 'Produtos', Icon: Package },
    { key: 'stock', label: 'Stock', Icon: Layers, badge: lowStockCount },
    { key: 'pedidos', label: 'Pedidos', Icon: ShoppingBag, badge: cancelRequestCount },
    { key: 'relatorios', label: 'Relatórios', Icon: BarChart3 },
    { key: 'equipa', label: 'Equipa', Icon: Users },
    { key: 'config', label: 'Config', Icon: Settings },
    { key: 'balcao', label: 'Balcão', Icon: Store },
    { key: 'cozinha', label: 'Cozinha', Icon: Flame },
  ];

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F5F5F0]">
      {/* Owner Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[#121318]/95 backdrop-blur-md border-b border-white/10 px-4">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo logoUrl={settings.logoUrl} name={settings.restaurantName} size="sm" />
            <span className="font-display font-bold text-white truncate">
              Dono · {settings.restaurantName}
            </span>
          </div>

          <button
            onClick={onLogout}
            className="min-h-[40px] px-3.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white/80 flex items-center gap-1.5 shrink-0"
          >
            <LogOut className="w-4 h-4 text-[#F4C462]" />
            Sair
          </button>
        </div>
      </header>

      {/* Navigation Strip */}
      <div className="bg-[#0D0E12] border-b border-white/10 px-4">
        <div className="max-w-7xl mx-auto flex items-center gap-1.5 py-2 overflow-x-auto no-scrollbar">
          {navItems.map(({ key, label, Icon, badge }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                tab === key
                  ? 'bg-[#FF5500] text-white'
                  : 'bg-[#121318] text-white/70 hover:text-white border border-white/5'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {badge !== undefined && badge > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-red-600 text-white font-mono-num text-[11px]">
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Embedded Counter or Kitchen Views */}
      {tab === 'balcao' && (
        <CounterView
          settings={settings}
          categories={categories}
          products={products}
          currentUser={currentUser}
          onLogout={onLogout}
          embeddedInOwner
        />
      )}

      {tab === 'cozinha' && (
        <KitchenView
          settings={settings}
          currentUser={currentUser}
          onLogout={onLogout}
          embeddedInOwner
        />
      )}

      {/* Owner Tabs Content */}
      {tab !== 'balcao' && tab !== 'cozinha' && (
        <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
          {/* 1. PRODUTOS & CATEGORIAS */}
          {tab === 'produtos' && (
            <div className="space-y-6">
              {/* Quick + Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => {
                    setCatOrder(categories.length + 1);
                    setCatModalOpen(true);
                  }}
                  className="min-h-[46px] px-4 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Categoria
                </button>
                <button
                  onClick={() => openNewProductModal('prato')}
                  className="min-h-[46px] px-4 rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Produto
                </button>
                <button
                  onClick={() => openNewProductModal('bebida')}
                  className="min-h-[46px] px-4 rounded-xl bg-[#F4C462] hover:bg-[#E5B552] text-[#08080A] text-xs font-bold flex items-center gap-1.5"
                >
                  <Coffee className="w-4 h-4" />
                  Bebida
                </button>
                <button
                  onClick={() => openNewProductModal('combo')}
                  className="min-h-[46px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4 text-[#FF5500]" />
                  Combo
                </button>
              </div>

              {/* Categories Strip */}
              <div className="space-y-2.5">
                <h3 className="font-display text-sm font-bold text-white/70">
                  Categorias ({categories.length})
                </h3>
                {categories.length === 0 ? (
                  <p className="text-xs text-white/40">Sem categorias ainda</p>
                ) : (
                  <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
                    {categories
                      .slice()
                      .sort((a, b) => a.order - b.order)
                      .map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center gap-2.5 bg-[#121318] border border-white/10 rounded-xl p-2 pr-3 shrink-0"
                        >
                          {c.photoUrl && (
                            <img
                              src={c.photoUrl}
                              alt={c.name}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-lg object-cover"
                            />
                          )}
                          <span className="text-xs font-bold text-white">{c.name}</span>
                          <span className="text-[11px] font-mono-num text-white/40">#{c.order}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Products Grid */}
              <div className="space-y-3">
                <h3 className="font-display text-sm font-bold text-white/70">
                  Menu ({products.length})
                </h3>
                {products.length === 0 ? (
                  <div className="rounded-2xl bg-[#121318] border border-white/10 py-14 text-center text-white/50 text-sm">
                    Sem produtos ainda
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {products.map((p) => {
                      const cat = categories.find((c) => c.id === p.categoryId);
                      const low = p.stock < 5;
                      return (
                        <div
                          key={p.id}
                          className={`rounded-2xl bg-[#121318] border p-3.5 flex gap-3.5 items-center ${
                            p.active ? 'border-white/10' : 'border-white/5 opacity-55'
                          }`}
                        >
                          <div className="w-20 h-20 rounded-xl overflow-hidden bg-[#08080A] shrink-0">
                            <ProductImage src={p.photoUrl} alt={p.name} />
                          </div>
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-display text-sm font-bold text-white truncate">
                                {p.name}
                              </p>
                              <button
                                onClick={() => openEditProduct(p)}
                                aria-label="Editar"
                                className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 shrink-0"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            </div>
                            <p className="text-xs text-white/50 truncate">
                              {cat?.name || 'Sem categoria'}
                              {p.isCombo ? ' · Combo' : ''}
                            </p>
                            <div className="flex items-center justify-between pt-1">
                              <span className="font-mono-num text-sm font-bold text-[#F4C462]">
                                {formatMT(p.price)}
                              </span>
                              <span
                                className={`font-mono-num text-xs font-bold ${
                                  low ? 'text-red-400' : 'text-white/60'
                                }`}
                              >
                                Stock: {p.stock}
                              </span>
                            </div>
                          </div>
                          <button
                            onClick={() => toggleProductActive(p)}
                            title={p.active ? 'Desativar' : 'Ativar'}
                            className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center font-bold text-xs shrink-0 transition-colors ${
                              p.active
                                ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/40'
                                : 'bg-white/5 text-white/40 border border-white/10'
                            }`}
                          >
                            <Power className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. STOCK MANHÃ */}
          {tab === 'stock' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">Stock do Dia</h2>
                  {lowStockCount > 0 && (
                    <p className="text-xs text-red-400 flex items-center gap-1 mt-0.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {lowStockCount} com stock baixo (&lt; 5)
                    </p>
                  )}
                </div>
                <button
                  onClick={handleSaveStockAll}
                  className="min-h-[44px] px-5 rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white text-xs font-bold flex items-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  {stockSavedMsg ? 'Guardado!' : 'Guardar Stock'}
                </button>
              </div>

              {products.length === 0 ? (
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-12 text-center text-sm text-white/50">
                  Sem produtos ainda
                </div>
              ) : (
                <div className="space-y-2.5">
                  {products.map((p) => {
                    const val = stockDrafts[p.id] ?? p.stock;
                    const isLow = val < 5;
                    return (
                      <div
                        key={p.id}
                        className={`rounded-2xl p-3.5 border flex flex-wrap items-center justify-between gap-3 ${
                          isLow
                            ? 'bg-red-950/25 border-red-500/50'
                            : 'bg-[#121318] border-white/10'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#08080A] shrink-0">
                            <ProductImage src={p.photoUrl} alt={p.name} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-white truncate">
                              {p.name}
                            </p>
                            {isLow && (
                              <span className="text-xs text-red-400 font-semibold flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" />
                                Stock baixo
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {[10, 20, 40].map((add) => (
                            <button
                              key={add}
                              type="button"
                              onClick={() =>
                                setStockDrafts((prev) => ({
                                  ...prev,
                                  [p.id]: (prev[p.id] ?? p.stock) + add,
                                }))
                              }
                              className="min-h-[40px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 font-mono-num text-xs font-bold text-white"
                            >
                              +{add}
                            </button>
                          ))}
                          <input
                            type="number"
                            min={0}
                            value={val}
                            onChange={(e) =>
                              setStockDrafts((prev) => ({
                                ...prev,
                                [p.id]: Math.max(0, Number(e.target.value)),
                              }))
                            }
                            className="w-20 min-h-[40px] px-2.5 rounded-xl bg-[#08080A] border border-white/15 font-mono-num text-sm font-bold text-center text-[#F4C462] focus:outline-none focus:border-[#FF5500]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 3. PEDIDOS & APROVAÇÃO CANCELAMENTO */}
          {tab === 'pedidos' && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold text-white">
                Todos os Pedidos ({orders.length})
              </h2>

              {orders.length === 0 ? (
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-12 text-center text-sm text-white/50">
                  Sem pedidos ainda
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {orders.map((order) => (
                    <div
                      key={order.id}
                      className={`rounded-2xl p-4 border space-y-3 ${
                        order.cancelRequested && order.status !== 'cancelado'
                          ? 'bg-red-950/25 border-red-500'
                          : 'bg-[#121318] border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-base font-extrabold text-[#F4C462]">
                            {order.orderNumber}
                          </span>
                          <span className="text-sm font-bold text-white">{order.customerName}</span>
                        </div>
                        <span className="font-mono-num text-sm font-bold text-white">
                          {formatMT(order.total)}
                        </span>
                      </div>

                      <div className="text-xs text-white/55 flex flex-wrap gap-2">
                        <span className="font-mono-num">{formatTime(order.createdAt)}</span>
                        <span>·</span>
                        <span>{order.paymentMethod}</span>
                        <span>·</span>
                        <span className="uppercase font-semibold text-[#0EA5E9]">
                          {order.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="text-xs text-white/80 space-y-0.5">
                        {order.items.map((i, idx) => (
                          <div key={idx}>
                            {i.qty}x {i.name}
                          </div>
                        ))}
                      </div>

                      {order.cancelRequested && order.status !== 'cancelado' && (
                        <div className="rounded-xl bg-[#08080A] border border-red-500/40 p-3 space-y-2.5">
                          <p className="text-xs text-red-300 font-semibold">
                            Pedido de Cancelamento ({order.cancelRequestBy}): {order.cancelRequestReason}
                          </p>
                          <div className="flex gap-2">
                            <button
                              onClick={() =>
                                approveOrderCancellation(
                                  order,
                                  order.cancelRequestReason || 'Aprovado pelo Dono',
                                  currentUser
                                )
                              }
                              className="flex-1 min-h-[40px] rounded-xl bg-red-600 text-white text-xs font-bold"
                            >
                              Aprovar Cancelar
                            </button>
                            <button
                              onClick={() =>
                                updateDoc(doc(db, 'orders', order.id), {
                                  cancelRequested: false,
                                })
                              }
                              className="flex-1 min-h-[40px] rounded-xl bg-white/10 text-white text-xs font-bold"
                            >
                              Recusar
                            </button>
                          </div>
                        </div>
                      )}

                      {order.status === 'cancelado' && (
                        <p className="text-xs text-red-400">
                          Cancelado por {order.cancelledBy} · {order.cancelReason}
                        </p>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        {order.status !== 'cancelado' && (
                          <>
                            <button
                              onClick={() => setChatOrder(order)}
                              className="min-h-[40px] px-3 rounded-xl bg-[#0EA5E9]/15 text-[#0EA5E9] text-xs font-bold flex items-center gap-1.5"
                            >
                              <MessageCircle className="w-4 h-4" />
                              Chat
                            </button>
                            <button
                              onClick={() => setCancelOrderTarget(order)}
                              className="min-h-[40px] px-3 rounded-xl bg-red-500/10 text-red-400 text-xs font-bold ml-auto"
                            >
                              Cancelar
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. RELATÓRIOS & FECHO DO DIA */}
          {tab === 'relatorios' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-white">Vendas de Hoje</h2>
                <button
                  onClick={handleCloseDay}
                  className="min-h-[46px] px-5 rounded-xl bg-[#F4C462] hover:bg-[#E5B552] text-[#08080A] text-xs font-extrabold flex items-center gap-2"
                >
                  <CalendarCheck className="w-4 h-4" />
                  Fechar Dia
                </button>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-xs text-white/50">Total Hoje</p>
                  <p className="font-mono-num text-xl font-extrabold text-[#F4C462] mt-1">
                    {formatMT(todayStats.totalRevenue)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-xs text-white/50">Pedidos Pagos</p>
                  <p className="font-mono-num text-xl font-extrabold text-white mt-1">
                    {todayStats.totalOrders}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-xs text-white/50">Dinheiro</p>
                  <p className="font-mono-num text-lg font-bold text-emerald-400 mt-1">
                    {formatMT(todayStats.byMethod.Dinheiro)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-xs text-white/50">M-Pesa</p>
                  <p className="font-mono-num text-lg font-bold text-[#FF5500] mt-1">
                    {formatMT(todayStats.byMethod['M-Pesa'])}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-xs text-white/50">e-Mola</p>
                  <p className="font-mono-num text-lg font-bold text-[#0EA5E9] mt-1">
                    {formatMT(todayStats.byMethod['e-Mola'])}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-xs text-white/50">mKesh</p>
                  <p className="font-mono-num text-lg font-bold text-white mt-1">
                    {formatMT(todayStats.byMethod.mKesh)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Top Selling Products */}
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold text-white">Mais Vendidos Hoje</h3>
                  {todayStats.topProducts.length === 0 ? (
                    <p className="text-xs text-white/40">Sem vendas hoje</p>
                  ) : (
                    <div className="space-y-2">
                      {todayStats.topProducts.slice(0, 8).map((item, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between text-sm py-2 border-b border-white/5 last:border-0"
                        >
                          <span className="text-white/90">
                            <span className="font-mono-num text-[#FF5500] mr-2">{item.qty}x</span>
                            {item.name}
                          </span>
                          <span className="font-mono-num text-xs font-bold text-[#F4C462]">
                            {formatMT(item.revenue)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cancelled Orders Audit (Never deleted) */}
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold text-red-400">
                    Cancelados ({todayStats.allCancelled.length})
                  </h3>
                  {todayStats.allCancelled.length === 0 ? (
                    <p className="text-xs text-white/40">Nenhum cancelado</p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {todayStats.allCancelled.map((o) => (
                        <div
                          key={o.id}
                          className="rounded-xl bg-[#08080A] border border-white/5 p-3 text-xs space-y-1"
                        >
                          <div className="flex justify-between font-bold">
                            <span className="font-mono-num text-[#F4C462]">{o.orderNumber}</span>
                            <span className="font-mono-num text-white/50">
                              {o.cancelledAt ? formatTime(o.cancelledAt) : formatTime(o.createdAt)}
                            </span>
                          </div>
                          <p className="text-white/80">Por: {o.cancelledBy || '—'}</p>
                          <p className="text-red-400">Motivo: {o.cancelReason || '—'}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Daily Closes History */}
              <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">Fechos do Dia</h3>
                {dailyCloses.length === 0 ? (
                  <p className="text-xs text-white/40">Sem fechos registados</p>
                ) : (
                  <div className="space-y-2">
                    {dailyCloses.map((dc) => (
                      <div
                        key={dc.id}
                        className="rounded-xl bg-[#08080A] border border-white/5 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <span className="font-mono-num font-bold text-white">{dc.dateLabel}</span>
                          <span className="text-white/40 mx-2">·</span>
                          <span className="text-white/70">{dc.totalOrders} pedidos</span>
                          <span className="text-white/40 mx-2">·</span>
                          <span className="text-white/50">Por {dc.closedBy}</span>
                        </div>
                        <span className="font-mono-num text-sm font-extrabold text-[#F4C462]">
                          {formatMT(dc.totalRevenue)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5. EQUIPA & UTILIZADORES */}
          {tab === 'equipa' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Create Balcão / Cozinha */}
              <div className="lg:col-span-5 rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-4 h-fit">
                <h3 className="font-display text-base font-bold text-white">Criar Conta Equipa</h3>
                <form onSubmit={handleCreateStaff} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setStaffRole('balcao')}
                      className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                        staffRole === 'balcao'
                          ? 'bg-[#0EA5E9] border-[#0EA5E9] text-white'
                          : 'bg-[#08080A] border-white/10 text-white/70'
                      }`}
                    >
                      Balcão
                    </button>
                    <button
                      type="button"
                      onClick={() => setStaffRole('cozinha')}
                      className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                        staffRole === 'cozinha'
                          ? 'bg-[#FF5500] border-[#FF5500] text-white'
                          : 'bg-[#08080A] border-white/10 text-white/70'
                      }`}
                    >
                      Cozinha
                    </button>
                  </div>

                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="Nome"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white focus:outline-none focus:border-[#FF5500]"
                  />
                  <input
                    type="email"
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="Email (ex: balcao1@tofo.mz)"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white focus:outline-none focus:border-[#FF5500]"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={staffPass}
                    onChange={(e) => setStaffPass(e.target.value)}
                    placeholder="Senha (mín. 6)"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white focus:outline-none focus:border-[#FF5500]"
                  />

                  {staffError && <p className="text-xs text-red-400">{staffError}</p>}

                  <button
                    type="submit"
                    disabled={staffLoading}
                    className="w-full min-h-[48px] rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white font-bold text-sm"
                  >
                    {staffLoading ? 'A criar...' : 'Criar Conta'}
                  </button>
                </form>
              </div>

              {/* Users List + Who Did What */}
              <div className="lg:col-span-7 space-y-5">
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-white">
                    Contas ({users.length})
                  </h3>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {users.map((u) => (
                      <div
                        key={u.uid}
                        className="flex items-center justify-between gap-3 bg-[#08080A] rounded-xl p-3 border border-white/5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-white truncate">{u.name}</p>
                          <p className="text-xs text-white/50 truncate">
                            {u.role.toUpperCase()} · {u.phone || u.email}
                          </p>
                        </div>
                        {u.role !== 'dono' && (
                          <button
                            onClick={() => toggleUserActive(u)}
                            className={`min-h-[38px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 ${
                              u.active
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-red-500/15 text-red-400'
                            }`}
                          >
                            {u.active ? (
                              <>
                                <Unlock className="w-3.5 h-3.5" />
                                Ativo
                              </>
                            ) : (
                              <>
                                <Lock className="w-3.5 h-3.5" />
                                Bloqueado
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-white">Quem Fez o Quê</h3>
                  {auditLogs.length === 0 ? (
                    <p className="text-xs text-white/40">Sem ações ainda</p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {auditLogs.map((log) => (
                        <div
                          key={log.id}
                          className="flex items-center justify-between gap-3 text-xs py-2 border-b border-white/5 last:border-0"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-white">{log.actorName}</span>
                            <span className="text-white/40 mx-1.5">·</span>
                            <span className="text-[#0EA5E9]">{log.action}</span>
                            <p className="text-white/55 truncate">{log.details}</p>
                          </div>
                          <span className="font-mono-num text-white/40 shrink-0">
                            {formatTime(log.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 6. CONFIGURAÇÕES (RESTAURANTE + PAGAMENTOS + ENTREGA) */}
          {tab === 'config' && (
            <form onSubmit={handleSaveSettings} className="space-y-6 max-w-4xl">
              {/* Brand & Beach Photos */}
              <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-4">
                <h3 className="font-display text-base font-bold text-white">Restaurante</h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-white/60 block mb-1.5">Logo</label>
                    <div className="flex items-center gap-3">
                      <BrandLogo logoUrl={cfg.logoUrl} name={cfg.restaurantName} size="lg" />
                      <label className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-2 cursor-pointer">
                        <Upload className="w-4 h-4" />
                        {cfgUploading === 'logo' ? 'A enviar...' : 'Enviar Logo'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleUploadSettingImg(e, 'logo')}
                        />
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-white/60 block mb-1.5">Foto Capa Praia</label>
                    <div className="flex items-center gap-3">
                      <div className="w-24 h-16 rounded-xl overflow-hidden bg-[#08080A] border border-white/10 shrink-0">
                        {cfg.coverUrl ? (
                          <img
                            src={cfg.coverUrl}
                            alt="Capa"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-white/25 text-xs">
                            Sem foto
                          </div>
                        )}
                      </div>
                      <label className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-2 cursor-pointer">
                        <Upload className="w-4 h-4" />
                        {cfgUploading === 'cover' ? 'A enviar...' : 'Enviar Capa'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleUploadSettingImg(e, 'cover')}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={cfg.restaurantName}
                    onChange={(e) => setCfg({ ...cfg, restaurantName: e.target.value })}
                    placeholder="Nome do Restaurante"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={cfg.location}
                    onChange={(e) => setCfg({ ...cfg, location: e.target.value })}
                    placeholder="Localização (ex: Praia do Tofo, Inhambane)"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={cfg.whatsapp}
                    onChange={(e) => setCfg({ ...cfg, whatsapp: e.target.value })}
                    placeholder="WhatsApp (ex: 258841234567)"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white font-mono-num"
                  />
                  <input
                    type="text"
                    value={cfg.openingHours}
                    onChange={(e) => setCfg({ ...cfg, openingHours: e.target.value })}
                    placeholder="Horário (ex: 10h - 22h)"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                </div>
              </div>

              {/* Payment Accounts */}
              <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-4">
                <h3 className="font-display text-base font-bold text-white">
                  Contas de Pagamento
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={cfg.mpesaNumber}
                    onChange={(e) => setCfg({ ...cfg, mpesaNumber: e.target.value })}
                    placeholder="Número M-Pesa"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white font-mono-num"
                  />
                  <input
                    type="text"
                    value={cfg.mpesaName}
                    onChange={(e) => setCfg({ ...cfg, mpesaName: e.target.value })}
                    placeholder="Nome M-Pesa"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={cfg.emolaNumber}
                    onChange={(e) => setCfg({ ...cfg, emolaNumber: e.target.value })}
                    placeholder="Número e-Mola"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white font-mono-num"
                  />
                  <input
                    type="text"
                    value={cfg.emolaName}
                    onChange={(e) => setCfg({ ...cfg, emolaName: e.target.value })}
                    placeholder="Nome e-Mola"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={cfg.mkeshNumber}
                    onChange={(e) => setCfg({ ...cfg, mkeshNumber: e.target.value })}
                    placeholder="Número mKesh"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white font-mono-num"
                  />
                  <input
                    type="text"
                    value={cfg.mkeshName}
                    onChange={(e) => setCfg({ ...cfg, mkeshName: e.target.value })}
                    placeholder="Nome mKesh"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                </div>
              </div>

              {/* Delivery Zones */}
              <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-4">
                <h3 className="font-display text-base font-bold text-white">Taxas de Entrega</h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newZoneName}
                    onChange={(e) => setNewZoneName(e.target.value)}
                    placeholder="Zona (ex: Tofo, Inhambane)"
                    className="flex-1 min-w-[160px] min-h-[44px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                  <input
                    type="number"
                    value={newZonePrice}
                    onChange={(e) => setNewZonePrice(e.target.value)}
                    placeholder="Taxa MT"
                    className="w-28 min-h-[44px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={handleAddDeliveryZone}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0EA5E9] text-white text-xs font-bold flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" />
                    Zona
                  </button>
                </div>

                {cfg.deliveryFees.length > 0 && (
                  <div className="space-y-2">
                    {cfg.deliveryFees.map((z) => (
                      <div
                        key={z.id}
                        className="flex items-center justify-between bg-[#08080A] rounded-xl px-3.5 py-2.5 text-sm"
                      >
                        <span className="text-white font-medium">{z.zone}</span>
                        <div className="flex items-center gap-3">
                          <span className="font-mono-num text-[#F4C462] font-bold">
                            {formatMT(z.price)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCfg((prev) => ({
                                ...prev,
                                deliveryFees: prev.deliveryFees.filter((x) => x.id !== z.id),
                              }))
                            }
                            className="text-white/40 hover:text-red-400"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="min-h-[50px] px-8 rounded-2xl bg-[#FF5500] hover:bg-[#E04B00] text-white font-bold text-sm flex items-center gap-2"
              >
                <Check className="w-5 h-5" />
                {cfgSaved ? 'Guardado!' : 'Guardar Tudo'}
              </button>
            </form>
          )}
        </main>
      )}

      {/* Modal: + Categoria */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCategory}
            className="w-full max-w-sm bg-[#121318] border border-white/10 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">Nova Categoria</h3>
              <button type="button" onClick={() => setCatModalOpen(false)}>
                <X className="w-5 h-5 text-white/50" />
              </button>
            </div>
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Nome (ex: Frangos, Bebidas)"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
            />
            <input
              type="number"
              value={catOrder}
              onChange={(e) => setCatOrder(Number(e.target.value))}
              placeholder="Ordem"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white font-mono-num"
            />
            <div className="flex items-center gap-3">
              {catPhotoUrl && (
                <img
                  src={catPhotoUrl}
                  alt="Preview"
                  className="w-12 h-12 rounded-xl object-cover"
                />
              )}
              <label className="flex-1 min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4" />
                {catUploading ? 'A comprimir...' : 'Escolher Foto'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadCategoryPhoto}
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={catUploading}
              className="w-full min-h-[48px] rounded-xl bg-[#0EA5E9] text-white font-bold text-sm"
            >
              Guardar Categoria
            </button>
          </form>
        </div>
      )}

      {/* Modal: + Produto / Bebida / Combo */}
      {prodModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-md bg-[#121318] border border-white/10 rounded-2xl p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                {editingProdId ? 'Editar Produto' : prodIsCombo ? 'Novo Combo' : 'Novo Produto'}
              </h3>
              <button type="button" onClick={() => setProdModalOpen(false)}>
                <X className="w-5 h-5 text-white/50" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-20 h-16 rounded-xl overflow-hidden bg-[#08080A] border border-white/10 shrink-0">
                <ProductImage src={prodPhotoUrl} alt={prodName || 'Foto'} />
              </div>
              <label className="flex-1 min-h-[46px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4" />
                {prodUploading ? 'A comprimir...' : 'Foto Real'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadProductPhoto}
                />
              </label>
            </div>

            <input
              type="text"
              required
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder={prodIsCombo ? 'Nome (ex: Completo + Coca)' : 'Nome do Prato / Bebida'}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                required
                min={0}
                value={prodPrice}
                onChange={(e) => setProdPrice(e.target.value)}
                placeholder="Preço (MT)"
                className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white font-mono-num"
              />
              <input
                type="number"
                required
                min={0}
                value={prodStock}
                onChange={(e) => setProdStock(e.target.value)}
                placeholder="Stock"
                className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white font-mono-num"
              />
            </div>

            <select
              value={prodCatId}
              onChange={(e) => setProdCatId(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
            >
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={prodDesc}
              onChange={(e) => setProdDesc(e.target.value)}
              placeholder="Descrição curta"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
            />

            <label className="flex items-center gap-2 text-xs font-semibold text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={prodIsCombo}
                onChange={(e) => setProdIsCombo(e.target.checked)}
                className="rounded"
              />
              É um Combo
            </label>

            {prodIsCombo && products.length > 0 && (
              <div className="rounded-xl bg-[#08080A] border border-white/10 p-3 space-y-2 max-h-36 overflow-y-auto">
                <p className="text-[11px] text-white/50">Itens do Combo:</p>
                {products
                  .filter((x) => !x.isCombo)
                  .map((item) => {
                    const checked = prodComboItems.some((c) => c.productId === item.id);
                    return (
                      <label key={item.id} className="flex items-center gap-2 text-xs text-white">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setProdComboItems((prev) => [
                                ...prev,
                                { productId: item.id, name: item.name, qty: 1 },
                              ]);
                            } else {
                              setProdComboItems((prev) =>
                                prev.filter((c) => c.productId !== item.id)
                              );
                            }
                          }}
                        />
                        {item.name}
                      </label>
                    );
                  })}
              </div>
            )}

            <button
              type="submit"
              disabled={prodUploading || prodSaving}
              className="w-full min-h-[48px] rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white font-bold text-sm"
            >
              {prodSaving ? 'A guardar...' : 'Guardar'}
            </button>
          </form>
        </div>
      )}

      {/* Owner Direct Cancel Modal */}
      {cancelOrderTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#121318] border border-white/10 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white">
              Cancelar {cancelOrderTarget.orderNumber}
            </h3>
            <input
              type="text"
              value={cancelReasonText}
              onChange={(e) => setCancelReasonText(e.target.value)}
              placeholder="Motivo do cancelamento"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
            />
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setCancelOrderTarget(null);
                  setCancelReasonText('');
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-white/5 text-white text-xs font-bold"
              >
                Voltar
              </button>
              <button
                disabled={!cancelReasonText.trim()}
                onClick={async () => {
                  await approveOrderCancellation(
                    cancelOrderTarget,
                    cancelReasonText.trim(),
                    currentUser
                  );
                  setCancelOrderTarget(null);
                  setCancelReasonText('');
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 disabled:opacity-40 text-white text-xs font-bold"
              >
                Confirmar Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chat Drawer */}
      {chatOrder && (
        <ChatDrawer
          order={chatOrder}
          currentUser={currentUser}
          roleView="dono"
          onClose={() => setChatOrder(null)}
        />
      )}
    </div>
  );
}
