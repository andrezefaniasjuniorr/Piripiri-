import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  MapPin,
  Clock,
  Phone,
  MessageCircle,
  Copy,
  Check,
  RotateCcw,
  LogOut,
  User,
  X,
  Truck,
  Store,
  Timer,
  UtensilsCrossed,
  Flame,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  collection,
  db,
  onSnapshot,
  query,
  where,
  updateDoc,
  doc,
  createOrderTransaction,
  formatMT,
  formatTime,
} from '../lib/backend';
import {
  Category,
  Order,
  OrderItem,
  OrderType,
  PaymentMethod,
  Product,
  RestaurantSettings,
  UserProfile,
} from '../types';
import { BeachCoverFallback, BrandLogo, ProductImage } from './BrandVisuals';
import { ChatDrawer } from './ChatDrawer';

interface CustomerViewProps {
  settings: RestaurantSettings;
  categories: Category[];
  products: Product[];
  currentUser: UserProfile | null;
  onRequireAuth: (mode?: 'cliente' | 'equipa') => void;
  onLogout: () => void;
}

export function CustomerView({
  settings,
  categories,
  products,
  currentUser,
  onRequireAuth,
  onLogout,
}: CustomerViewProps) {
  const [tab, setTab] = useState<'menu' | 'pedidos'>('menu');
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [flyPulse, setFlyPulse] = useState(false);

  // Checkout state
  const [orderType, setOrderType] = useState<OrderType>('entrega');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');

  // Orders & Chat
  const [orders, setOrders] = useState<Order[]>([]);
  const [chatOrder, setChatOrder] = useState<Order | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(Date.now());

  // Tick every second for 5-min payment countdown
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Available digital payment methods configured by Dono
  const availablePayments = useMemo(() => {
    const list: Array<{ method: PaymentMethod; number: string; name: string }> = [];
    if (settings.mpesaNumber?.trim()) {
      list.push({
        method: 'M-Pesa',
        number: settings.mpesaNumber.trim(),
        name: settings.mpesaName?.trim() || settings.restaurantName,
      });
    }
    if (settings.emolaNumber?.trim()) {
      list.push({
        method: 'e-Mola',
        number: settings.emolaNumber.trim(),
        name: settings.emolaName?.trim() || settings.restaurantName,
      });
    }
    if (settings.mkeshNumber?.trim()) {
      list.push({
        method: 'mKesh',
        number: settings.mkeshNumber.trim(),
        name: settings.mkeshName?.trim() || settings.restaurantName,
      });
    }
    return list;
  }, [settings]);

  useEffect(() => {
    if (availablePayments.length > 0 && !availablePayments.some((p) => p.method === paymentMethod)) {
      setPaymentMethod(availablePayments[0].method);
    } else if (availablePayments.length === 0) {
      setPaymentMethod('');
    }
  }, [availablePayments, paymentMethod]);

  useEffect(() => {
    if (settings.deliveryFees.length > 0 && !settings.deliveryFees.some((z) => z.id === selectedZoneId)) {
      setSelectedZoneId(settings.deliveryFees[0].id);
    }
  }, [settings.deliveryFees, selectedZoneId]);

  // Listen to customer's own orders in real time
  useEffect(() => {
    if (!currentUser) {
      setOrders([]);
      return;
    }
    const q = query(collection(db, 'orders'), where('customerId', '==', currentUser.uid));
    const unsub = onSnapshot(q, (snap) => {
      const list: Order[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Order, 'id'>),
      }));
      list.sort((a, b) => b.createdAt - a.createdAt);
      setOrders(list);
    });
    return () => unsub();
  }, [currentUser]);

  // Auto-cancel unpaid orders past 5 minutes
  useEffect(() => {
    orders.forEach((order) => {
      if (
        order.status === 'aguardando_pagamento' &&
        order.paymentStatus === 'pendente' &&
        order.paymentDeadline &&
        nowTick >= order.paymentDeadline
      ) {
        updateDoc(doc(db, 'orders', order.id), {
          status: 'cancelado',
          paymentStatus: 'expirado',
          cancelReason: 'Não pago em 5 min',
          cancelledBy: 'Sistema',
          cancelledAt: Date.now(),
        }).catch(() => {});
      }
    });
  }, [orders, nowTick]);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.active).sort((a, b) => a.order - b.order),
    [categories]
  );

  const visibleProducts = useMemo(() => {
    return products.filter((p) => {
      if (!p.active) return false;
      if (selectedCat !== 'all' && p.categoryId !== selectedCat) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          (p.description && p.description.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [products, selectedCat, searchTerm]);

  const cartItems: OrderItem[] = useMemo(() => {
    const items: OrderItem[] = [];
    for (const [productId, qty] of Object.entries(cart)) {
      if (qty <= 0) continue;
      const p = products.find((x) => x.id === productId && x.active);
      if (p) {
        items.push({
          productId: p.id,
          name: p.name,
          price: p.price,
          qty: Math.min(qty, Math.max(0, p.stock)),
          photoUrl: p.photoUrl,
        });
      }
    }
    return items;
  }, [cart, products]);

  const cartCount = useMemo(() => cartItems.reduce((s, i) => s + i.qty, 0), [cartItems]);
  const subtotal = useMemo(() => cartItems.reduce((s, i) => s + i.price * i.qty, 0), [cartItems]);

  const selectedZone = useMemo(
    () => settings.deliveryFees.find((z) => z.id === selectedZoneId),
    [settings.deliveryFees, selectedZoneId]
  );

  const deliveryFee = orderType === 'entrega' ? selectedZone?.price || 0 : 0;
  const total = subtotal + deliveryFee;

  const addToCart = (product: Product) => {
    if (product.stock <= 0) return;
    setCart((prev) => {
      const current = prev[product.id] || 0;
      if (current >= product.stock) return prev;
      return { ...prev, [product.id]: current + 1 };
    });
    setFlyPulse(true);
    setTimeout(() => setFlyPulse(false), 320);
  };

  const updateCartQty = (productId: string, delta: number, maxStock: number) => {
    setCart((prev) => {
      const next = (prev[productId] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: Math.min(next, maxStock) };
    });
  };

  const handleCheckout = async () => {
    setCheckoutError('');
    if (!currentUser) {
      setCartOpen(false);
      onRequireAuth('cliente');
      return;
    }
    if (cartItems.length === 0) return;
    if (orderType === 'entrega' && settings.deliveryFees.length > 0 && !selectedZone) {
      setCheckoutError('Escolhe a zona');
      return;
    }
    if (orderType === 'entrega' && !address.trim()) {
      setCheckoutError('Coloca o endereço');
      return;
    }
    if (!paymentMethod) {
      setCheckoutError('Sem pagamento ativo');
      return;
    }

    setSubmitting(true);
    try {
      await createOrderTransaction({
        items: cartItems,
        subtotal,
        deliveryFee,
        total,
        paymentMethod,
        paymentStatus: 'pendente',
        status: 'aguardando_pagamento',
        type: orderType,
        customerId: currentUser.uid,
        customerName: currentUser.name,
        customerPhone: currentUser.phone || '',
        deliveryZone: orderType === 'entrega' ? selectedZone?.zone || 'Tofo' : '',
        address: orderType === 'entrega' ? address.trim() : '',
        createdBy: currentUser.name,
        createdByRole: 'cliente',
        deductStockImmediately: false,
      });
      setCart({});
      setCartOpen(false);
      setTab('pedidos');
    } catch (err: unknown) {
      setCheckoutError((err as Error).message || 'Erro ao pedir');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkPaid = async (orderId: string) => {
    await updateDoc(doc(db, 'orders', orderId), {
      paymentStatus: 'confirmar',
    });
  };

  const handleReorder = (order: Order) => {
    const nextCart: Record<string, number> = {};
    order.items.forEach((item) => {
      const p = products.find((x) => x.id === item.productId && x.active && x.stock > 0);
      if (p) {
        nextCart[p.id] = Math.min(item.qty, p.stock);
      }
    });
    if (Object.keys(nextCart).length > 0) {
      setCart(nextCart);
      setCartOpen(true);
    }
  };

  const copyText = (txt: string, key: string) => {
    navigator.clipboard?.writeText(txt).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const activeOrdersCount = orders.filter(
    (o) => !['entregue', 'cancelado'].includes(o.status)
  ).length;

  const progressSteps: Array<{ key: Order['status']; label: string }> = [
    { key: 'recebido', label: 'Recebido' },
    { key: 'a_preparar', label: 'A Preparar' },
    { key: 'pronto', label: 'Pronto' },
    { key: 'a_caminho', label: 'A Caminho' },
  ];

  const getProgressIndex = (status: Order['status']): number => {
    if (status === 'recebido') return 0;
    if (status === 'a_preparar') return 1;
    if (status === 'pronto') return 2;
    if (status === 'a_caminho' || status === 'entregue') return 3;
    return -1;
  };

  const whatsappClean = settings.whatsapp?.replace(/\D/g, '') || '';

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F5F5F0] pb-24">
      {/* Compact 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[#08080A]/90 backdrop-blur-md border-b border-white/10 px-4">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-8">
          <button
            onClick={() => setTab('menu')}
            className="text-base sm:text-lg font-display font-bold text-white whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            <BrandLogo logoUrl={settings.logoUrl} name={settings.restaurantName} size="sm" />
            <span className="truncate max-w-[150px] sm:max-w-none">
              {settings.restaurantName || 'Piri Piri Chicken Tofo'}
            </span>
          </button>

          <nav className="flex items-center gap-5 text-sm font-medium">
            <button
              onClick={() => setTab('menu')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'menu'
                  ? 'border-[#FF5500] text-white'
                  : 'border-transparent text-white/60 hover:text-white'
              }`}
            >
              Menu
            </button>
            <button
              onClick={() => {
                if (!currentUser) {
                  onRequireAuth('cliente');
                } else {
                  setTab('pedidos');
                }
              }}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1.5 ${
                tab === 'pedidos'
                  ? 'border-[#FF5500] text-white'
                  : 'border-transparent text-white/60 hover:text-white'
              }`}
            >
              <span>Pedidos</span>
              {activeOrdersCount > 0 && (
                <span className="font-mono-num text-xs font-bold text-[#F4C462]">
                  ({activeOrdersCount})
                </span>
              )}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {currentUser ? (
              <button
                onClick={onLogout}
                title="Sair"
                className="min-h-[40px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white/80 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-4 h-4 text-[#F4C462]" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            ) : (
              <button
                onClick={() => onRequireAuth('cliente')}
                className="min-h-[40px] px-4 rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-xs font-bold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <User className="w-4 h-4" />
                Entrar
              </button>
            )}
          </div>
        </div>
      </header>

      {tab === 'menu' ? (
        <main className="max-w-7xl mx-auto">
          {/* Beach Hero Banner */}
          <section className="relative h-52 sm:h-72 w-full overflow-hidden border-b border-white/10">
            {settings.coverUrl ? (
              <img
                src={settings.coverUrl}
                alt={settings.restaurantName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <BeachCoverFallback />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#08080A] via-[#08080A]/55 to-transparent" />

            <div className="absolute inset-x-0 bottom-0 p-4 sm:p-8 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white tracking-tight text-balance">
                  {settings.restaurantName || 'Piri Piri Chicken Tofo'}
                </h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-white/75">
                  <span className="flex items-center gap-1 text-[#F4C462]">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    {settings.location || 'Praia do Tofo, Inhambane'}
                  </span>
                  {settings.openingHours && (
                    <>
                      <span aria-hidden="true" className="text-white/30">·</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#0EA5E9] shrink-0" />
                        {settings.openingHours}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {whatsappClean && (
                  <a
                    href={`https://wa.me/${whatsappClean}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="WhatsApp"
                    className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[#0EA5E9]/20 border border-[#0EA5E9]/40 text-[#0EA5E9] hover:bg-[#0EA5E9]/30 flex items-center justify-center gap-1.5 text-xs font-semibold"
                  >
                    <Phone className="w-4 h-4" />
                    <span className="hidden sm:inline">WhatsApp</span>
                  </a>
                )}
                <button
                  onClick={() => setSearchOpen((v) => !v)}
                  aria-label="Pesquisar"
                  className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition-colors ${
                    searchOpen
                      ? 'bg-[#FF5500] border-[#FF5500] text-white'
                      : 'bg-[#121318]/90 border-white/15 text-white hover:border-white/30'
                  }`}
                >
                  <Search className="w-5 h-5" />
                </button>
              </div>
            </div>
          </section>

          {/* Search Input Strip */}
          {searchOpen && (
            <div className="px-4 sm:px-8 pt-4">
              <div className="relative max-w-md">
                <Search className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Procurar prato..."
                  className="w-full min-h-[46px] pl-10 pr-10 rounded-2xl bg-[#121318] border border-white/15 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#FF5500]"
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-white/50 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Category Horizontal Bar */}
          {activeCategories.length > 0 && (
            <section className="px-4 sm:px-8 pt-5 pb-2">
              <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  onClick={() => setSelectedCat('all')}
                  className={`min-h-[44px] px-4 rounded-2xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 border transition-colors ${
                    selectedCat === 'all'
                      ? 'bg-[#FF5500] border-[#FF5500] text-white'
                      : 'bg-[#121318] border-white/10 text-white/75 hover:text-white'
                  }`}
                >
                  <Flame className="w-4 h-4" />
                  Tudo
                </button>

                {activeCategories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCat(cat.id)}
                    className={`min-h-[44px] pl-2 pr-4 rounded-2xl text-sm font-semibold flex items-center gap-2.5 whitespace-nowrap shrink-0 border transition-colors ${
                      selectedCat === cat.id
                        ? 'bg-[#FF5500] border-[#FF5500] text-white'
                        : 'bg-[#121318] border-white/10 text-white/75 hover:text-white'
                    }`}
                  >
                    {cat.photoUrl ? (
                      <img
                        src={cat.photoUrl}
                        alt={cat.name}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-xl object-cover shrink-0"
                      />
                    ) : (
                      <span className="w-7 h-7 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                        <UtensilsCrossed className="w-3.5 h-3.5" />
                      </span>
                    )}
                    {cat.name}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Menu Grid */}
          <section className="px-4 sm:px-8 py-5">
            {visibleProducts.length === 0 ? (
              <div className="rounded-3xl bg-[#121318] border border-white/10 py-16 px-6 text-center">
                <UtensilsCrossed className="w-10 h-10 text-white/20 mx-auto mb-3" />
                <p className="font-display text-lg font-semibold text-white/70">
                  Sem produtos ainda
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                {visibleProducts.map((product) => {
                  const qty = cart[product.id] || 0;
                  const outOfStock = product.stock <= 0;
                  return (
                    <motion.div
                      key={product.id}
                      whileTap={outOfStock ? undefined : { scale: 0.97 }}
                      className={`group rounded-2xl bg-[#121318] border border-white/10 overflow-hidden flex flex-col transition-colors ${
                        outOfStock ? 'opacity-50' : 'hover:border-[#FF5500]/50'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addToCart(product)}
                        className="relative aspect-[4/3] w-full overflow-hidden bg-[#0E0F14] text-left"
                      >
                        <ProductImage src={product.photoUrl} alt={product.name} />
                        {outOfStock && (
                          <div className="absolute inset-0 bg-black/65 flex items-center justify-center">
                            <span className="text-xs font-bold text-white/80">Esgotado</span>
                          </div>
                        )}
                      </button>

                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <h3 className="font-display text-sm sm:text-base font-bold text-white leading-snug line-clamp-2">
                            {product.name}
                          </h3>
                          {product.description && (
                            <p className="text-xs text-white/50 mt-1 line-clamp-1">
                              {product.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="font-mono-num text-sm sm:text-base font-bold text-[#F4C462]">
                            {formatMT(product.price)}
                          </span>

                          {qty === 0 ? (
                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => addToCart(product)}
                              aria-label={`Adicionar ${product.name}`}
                              className="min-h-[42px] min-w-[42px] rounded-xl bg-[#FF5500] hover:bg-[#E04B00] disabled:bg-white/10 text-white flex items-center justify-center active:scale-90 transition-transform"
                            >
                              <Plus className="w-5 h-5" />
                            </button>
                          ) : (
                            <div className="flex items-center gap-1 bg-[#08080A] border border-[#FF5500]/50 rounded-xl p-0.5">
                              <button
                                type="button"
                                onClick={() => updateCartQty(product.id, -1, product.stock)}
                                className="min-h-[38px] min-w-[36px] rounded-lg hover:bg-white/10 text-white flex items-center justify-center"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="font-mono-num text-sm font-bold w-6 text-center text-white">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartQty(product.id, 1, product.stock)}
                                className="min-h-[38px] min-w-[36px] rounded-lg bg-[#FF5500] text-white flex items-center justify-center"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      ) : (
        /* Pedidos & Acompanhamento */
        <main className="max-w-4xl mx-auto px-4 sm:px-8 py-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-white">Meus Pedidos</h2>
            <button
              onClick={() => setTab('menu')}
              className="min-h-[42px] px-4 rounded-xl bg-[#FF5500] text-white text-xs font-bold"
            >
              Novo Pedido
            </button>
          </div>

          {orders.length === 0 ? (
            <div className="rounded-3xl bg-[#121318] border border-white/10 py-14 px-6 text-center">
              <ShoppingBag className="w-10 h-10 text-white/20 mx-auto mb-3" />
              <p className="text-sm text-white/60">Sem pedidos ainda</p>
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => {
                const isWaitingPay = order.status === 'aguardando_pagamento';
                const secsLeft = order.paymentDeadline
                  ? Math.max(0, Math.floor((order.paymentDeadline - nowTick) / 1000))
                  : 0;
                const minsStr = String(Math.floor(secsLeft / 60)).padStart(2, '0');
                const secsStr = String(secsLeft % 60).padStart(2, '0');

                const payInfo = availablePayments.find((p) => p.method === order.paymentMethod);
                const progIdx = getProgressIndex(order.status);

                return (
                  <div
                    key={order.id}
                    className="rounded-2xl bg-[#121318] border border-white/10 p-4 sm:p-5 space-y-4"
                  >
                    {/* Header row */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono-num text-lg font-bold text-[#F4C462]">
                          {order.orderNumber}
                        </span>
                        <span className="text-xs text-white/40">·</span>
                        <span className="text-xs text-white/70 font-mono-num">
                          {formatTime(order.createdAt)}
                        </span>
                        <span className="text-xs text-white/40">·</span>
                        <span className="text-xs text-[#0EA5E9] font-semibold">
                          {order.type === 'entrega' ? 'Entrega' : 'Levantar'}
                        </span>
                      </div>

                      <span className="font-mono-num text-base font-bold text-white">
                        {formatMT(order.total)}
                      </span>
                    </div>

                    {/* Items summary */}
                    <div className="text-sm text-white/80 space-y-1">
                      {order.items.map((item, i) => (
                        <div key={i} className="flex justify-between">
                          <span>
                            {item.qty}x {item.name}
                          </span>
                          <span className="font-mono-num text-white/50">
                            {formatMT(item.price * item.qty)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Payment First Box */}
                    {isWaitingPay && order.paymentStatus === 'pendente' && (
                      <div className="rounded-2xl bg-[#08080A] border border-[#FF5500]/40 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-[#FF5500] flex items-center gap-1.5">
                            <Timer className="w-4 h-4" />
                            Pagar em {minsStr}:{secsStr}
                          </span>
                          <span className="text-xs font-semibold text-[#F4C462]">
                            {order.paymentMethod}
                          </span>
                        </div>

                        {payInfo ? (
                          <div className="flex items-center justify-between gap-3 bg-[#121318] rounded-xl p-3 border border-white/10">
                            <div className="min-w-0">
                              <p className="font-mono-num text-base font-bold text-white">
                                {payInfo.number}
                              </p>
                              <p className="text-xs text-white/60 truncate">{payInfo.name}</p>
                            </div>
                            <button
                              onClick={() => copyText(payInfo.number, order.id)}
                              className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0"
                            >
                              {copiedKey === order.id ? (
                                <>
                                  <Check className="w-4 h-4 text-emerald-400" />
                                  Copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="w-4 h-4" />
                                  Copiar
                                </>
                              )}
                            </button>
                          </div>
                        ) : (
                          <p className="text-xs text-white/50">Número indisponível</p>
                        )}

                        <button
                          onClick={() => handleMarkPaid(order.id)}
                          className="w-full min-h-[48px] rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white font-bold text-sm"
                        >
                          Já Paguei
                        </button>
                      </div>
                    )}

                    {isWaitingPay && order.paymentStatus === 'confirmar' && (
                      <div className="rounded-xl bg-[#F4C462]/10 border border-[#F4C462]/30 px-4 py-3 text-xs font-semibold text-[#F4C462]">
                        A confirmar pagamento no Balcão...
                      </div>
                    )}

                    {/* Status Progress Bar */}
                    {order.status !== 'cancelado' && !isWaitingPay && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-white">
                            {order.status === 'entregue'
                              ? 'Entregue'
                              : progressSteps[Math.max(0, progIdx)]?.label}
                          </span>
                          {order.estimatedTime && (
                            <span className="text-[#0EA5E9] font-semibold flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {order.estimatedTime} min
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                          {progressSteps.map((step, idx) => (
                            <div key={step.key} className="space-y-1">
                              <div
                                className={`h-2 rounded-full transition-colors ${
                                  idx <= progIdx ? 'bg-[#FF5500]' : 'bg-white/10'
                                }`}
                              />
                              <p
                                className={`text-[10px] text-center truncate ${
                                  idx <= progIdx ? 'text-white font-semibold' : 'text-white/35'
                                }`}
                              >
                                {step.label}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {order.status === 'cancelado' && (
                      <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-3.5 py-2.5 text-xs text-red-400">
                        Cancelado {order.cancelReason ? `· ${order.cancelReason}` : ''}
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center gap-2 pt-1">
                      {order.status !== 'cancelado' && (
                        <button
                          onClick={() => setChatOrder(order)}
                          className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#0EA5E9]/15 hover:bg-[#0EA5E9]/25 text-[#0EA5E9] text-xs font-bold flex items-center justify-center gap-2"
                        >
                          <MessageCircle className="w-4 h-4" />
                          Chat Balcão
                        </button>
                      )}
                      <button
                        onClick={() => handleReorder(order)}
                        className="flex-1 min-h-[44px] px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs font-bold flex items-center justify-center gap-2"
                      >
                        <RotateCcw className="w-4 h-4 text-[#F4C462]" />
                        Pedir de Novo
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      )}

      {/* Floating Compact Cart Bar (within 15% cap) */}
      <AnimatePresence>
        {cartCount > 0 && !cartOpen && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            className="fixed bottom-4 left-4 right-4 z-40 max-w-md mx-auto"
          >
            <motion.button
              animate={flyPulse ? { scale: [1, 1.06, 1] } : {}}
              transition={{ duration: 0.25 }}
              onClick={() => setCartOpen(true)}
              className="w-full h-14 px-5 rounded-2xl bg-[#FF5500] hover:bg-[#E04B00] text-white shadow-2xl shadow-[#FF5500]/30 flex items-center justify-between font-bold"
            >
              <span className="flex items-center gap-2.5">
                <ShoppingBag className="w-5 h-5" />
                <span className="font-mono-num">{cartCount}</span>
                <span>Ver Carrinho</span>
              </span>
              <span className="font-mono-num text-base text-[#F4C462]">
                {formatMT(subtotal)}
              </span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center">
          <div className="w-full sm:max-w-lg bg-[#121318] border border-white/10 rounded-t-3xl sm:rounded-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#FF5500]" />
                Carrinho
              </h2>
              <button
                onClick={() => setCartOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white/60 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Items */}
              <div className="space-y-3">
                {cartItems.map((item) => {
                  const prod = products.find((p) => p.id === item.productId);
                  const maxStock = prod?.stock ?? item.qty;
                  return (
                    <div
                      key={item.productId}
                      className="flex items-center justify-between gap-3 bg-[#08080A] rounded-2xl p-3 border border-white/5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white truncate">{item.name}</p>
                        <p className="font-mono-num text-xs text-[#F4C462] mt-0.5">
                          {formatMT(item.price)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => updateCartQty(item.productId, -1, maxStock)}
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="font-mono-num text-sm font-bold w-6 text-center">
                          {item.qty}
                        </span>
                        <button
                          onClick={() => updateCartQty(item.productId, 1, maxStock)}
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-[#FF5500] text-white flex items-center justify-center"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Delivery or Pickup */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOrderType('entrega')}
                    className={`min-h-[46px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 border transition-colors ${
                      orderType === 'entrega'
                        ? 'bg-[#0EA5E9] border-[#0EA5E9] text-white'
                        : 'bg-[#08080A] border-white/10 text-white/60'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                    Entrega
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderType('levar')}
                    className={`min-h-[46px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 border transition-colors ${
                      orderType === 'levar'
                        ? 'bg-[#0EA5E9] border-[#0EA5E9] text-white'
                        : 'bg-[#08080A] border-white/10 text-white/60'
                    }`}
                  >
                    <Store className="w-4 h-4" />
                    Levantar
                  </button>
                </div>

                {orderType === 'entrega' && (
                  <div className="space-y-2.5">
                    {settings.deliveryFees.length > 0 && (
                      <select
                        value={selectedZoneId}
                        onChange={(e) => setSelectedZoneId(e.target.value)}
                        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white focus:outline-none focus:border-[#0EA5E9]"
                      >
                        {settings.deliveryFees.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.zone} — {formatMT(z.price)}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Bairro / Casa / Referência"
                      className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#0EA5E9]"
                    />
                  </div>
                )}
              </div>

              {/* Payment First Selector */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-white/60">Pagamento</p>
                {availablePayments.length === 0 ? (
                  <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
                    Sem contas configuradas
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {availablePayments.map((p) => (
                      <button
                        key={p.method}
                        type="button"
                        onClick={() => setPaymentMethod(p.method)}
                        className={`min-h-[46px] rounded-xl text-xs font-bold border transition-colors ${
                          paymentMethod === p.method
                            ? 'bg-[#F4C462] border-[#F4C462] text-[#08080A]'
                            : 'bg-[#08080A] border-white/10 text-white/75'
                        }`}
                      >
                        {p.method}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {checkoutError && (
                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2.5">
                  {checkoutError}
                </p>
              )}
            </div>

            <div className="p-5 border-t border-white/10 bg-[#161820] space-y-3">
              <div className="space-y-1 text-sm">
                {deliveryFee > 0 && (
                  <div className="flex justify-between text-white/60">
                    <span>Entrega</span>
                    <span className="font-mono-num">{formatMT(deliveryFee)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold text-white">
                  <span>Total</span>
                  <span className="font-mono-num text-[#F4C462]">{formatMT(total)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting || cartItems.length === 0 || !paymentMethod}
                onClick={handleCheckout}
                className="w-full min-h-[52px] rounded-2xl bg-[#FF5500] hover:bg-[#E04B00] disabled:opacity-40 text-white font-bold text-base active:scale-[0.98] transition-transform"
              >
                {submitting ? 'A enviar...' : currentUser ? 'Pagar Agora' : 'Entrar e Pedir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Chat Drawer */}
      {chatOrder && currentUser && (
        <ChatDrawer
          order={chatOrder}
          currentUser={currentUser}
          roleView="cliente"
          onClose={() => setChatOrder(null)}
        />
      )}

      {/* Subtle staff access footer */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-6 border-t border-white/5 flex items-center justify-between text-xs text-white/35">
        <span>{settings.restaurantName || 'Piri Piri Chicken Tofo'}</span>
        {!currentUser && (
          <button
            onClick={() => onRequireAuth('equipa')}
            className="hover:text-white/70 transition-colors py-2"
          >
            Acesso Equipa
          </button>
        )}
      </footer>
    </div>
  );
}
