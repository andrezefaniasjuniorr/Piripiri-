import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Coffee,
  Layers,
  AlertTriangle,
  Bell,
  BellRing,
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
  getFriendlyErrorMessage,
} from '../lib/backend';
import {
  getNotificationPermissionState,
  playChatPing,
  sendSystemMessageNotification,
  sendSystemStatusNotification,
  unlockAudioEngine,
} from '../lib/sound';
import {
  getCutLabel,
  getFoodSlotLabel,
  getStatusLabel,
  LangSwitchButton,
  useLang,
} from '../lib/i18n';
import {
  getFoodSlotOrder,
  getProductSection,
  getReservedChickenInCart,
  isComboAvailable,
  isCutAvailable,
  isFoodSlotAvailable,
} from '../lib/chickenRules';
import {
  ChickenCut,
  ChickenStock,
  Order,
  OrderItem,
  OrderType,
  PaymentMethod,
  Product,
  ProductSection,
  RestaurantSettings,
  UserProfile,
} from '../types';
import { BeachCoverFallback, BrandLogo, ProductImage } from './BrandVisuals';
import { ChatDrawer } from './ChatDrawer';
import { BroadcastBanner } from './BroadcastBanner';

interface CustomerViewProps {
  settings: RestaurantSettings;
  chickenStock: ChickenStock;
  products: Product[];
  currentUser: UserProfile | null;
  onRequireAuth: (mode?: 'cliente' | 'equipa') => void;
  onLogout: () => void;
}

function getCartKey(productId: string, cut?: ChickenCut): string {
  return cut ? `${productId}__${cut}` : productId;
}

export function CustomerView({
  settings,
  chickenStock,
  products,
  currentUser,
  onRequireAuth,
  onLogout,
}: CustomerViewProps) {
  const { t, lang } = useLang();
  const [tab, setTab] = useState<'menu' | 'pedidos'>('menu');
  const [alertsEnabled, setAlertsEnabled] = useState(
    () => getNotificationPermissionState() === 'granted'
  );
  const firstOrderLoadRef = useRef(true);
  const prevStatusRef = useRef<Map<string, Order['status']>>(new Map());
  const orderNumByIdRef = useRef<Map<string, string>>(new Map());
  const firstChatLoadRef = useRef(true);
  const prevChatCountRef = useRef<Map<string, number>>(new Map());
  const [selectedSection, setSelectedSection] = useState<ProductSection>('comida');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Selected cut per food card (1_peca defaults 'peito', meio defaults 'misto')
  const [selectedCutByProd, setSelectedCutByProd] = useState<Record<string, ChickenCut>>({});
  const [cutWarning, setCutWarning] = useState<{
    productId: string;
    message: string;
    suggestMixed?: boolean;
  } | null>(null);

  const [cart, setCart] = useState<Record<string, OrderItem>>({});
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
  const [chatByOrder, setChatByOrder] = useState<
    Record<string, { count: number; lastText: string; lastFrom: string }>
  >({});
  const [chatOrder, setChatOrder] = useState<Order | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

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

  const handleEnableAlerts = async () => {
    const ok = await unlockAudioEngine();
    setAlertsEnabled(ok || getNotificationPermissionState() === 'granted');
  };

  useEffect(() => {
    if (!currentUser) {
      setOrders([]);
      setChatByOrder({});
      firstOrderLoadRef.current = true;
      prevStatusRef.current.clear();
      orderNumByIdRef.current.clear();
      firstChatLoadRef.current = true;
      prevChatCountRef.current.clear();
      return;
    }
    const q = query(collection(db, 'orders'), where('customerId', '==', currentUser.uid));
    const unsubOrders = onSnapshot(q, (snap) => {
      const list: Order[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Order, 'id'>),
      }));
      list.sort((a, b) => b.createdAt - a.createdAt);

      const numMap = new Map<string, string>();
      list.forEach((o) => numMap.set(o.id, o.orderNumber));
      orderNumByIdRef.current = numMap;

      if (firstOrderLoadRef.current) {
        list.forEach((o) => prevStatusRef.current.set(o.id, o.status));
        firstOrderLoadRef.current = false;
      } else {
        list.forEach((o) => {
          const prevStatus = prevStatusRef.current.get(o.id);
          if (
            prevStatus &&
            prevStatus !== o.status &&
            ['a_preparar', 'pronto', 'a_caminho', 'entregue', 'cancelado'].includes(o.status)
          ) {
            playChatPing();
            sendSystemStatusNotification(o.orderNumber, getStatusLabel(o.status, t));
          }
          prevStatusRef.current.set(o.id, o.status);
        });
      }
      setOrders(list);
    });

    const chatsQ = query(collection(db, 'chats'), where('customerId', '==', currentUser.uid));
    const unsubChats = onSnapshot(chatsQ, (snap) => {
      const map: Record<string, { count: number; lastText: string; lastFrom: string }> = {};
      const incomingReplies: Array<{ sender: string; text: string; orderNumber?: string }> = [];
      snap.docs.forEach((d) => {
        const data = d.data() as {
          orderId?: string;
          messages?: Array<{ text: string; from: string }>;
        };
        const oid = data.orderId || d.id;
        const msgs = data.messages || [];
        const prevCount = prevChatCountRef.current.get(oid) || 0;

        if (!firstChatLoadRef.current && msgs.length > prevCount) {
          const last = msgs[msgs.length - 1];
          if (last.from !== 'cliente') {
            incomingReplies.push({
              sender: last.from === 'dono' ? t('owner') : t('counter'),
              text: last.text,
              orderNumber: orderNumByIdRef.current.get(oid),
            });
          }
        }
        prevChatCountRef.current.set(oid, msgs.length);

        if (msgs.length > 0) {
          const last = msgs[msgs.length - 1];
          map[oid] = {
            count: msgs.length,
            lastText: last.text,
            lastFrom: last.from,
          };
        }
      });
      firstChatLoadRef.current = false;
      if (incomingReplies.length > 0) {
        playChatPing();
        const r = incomingReplies[0];
        sendSystemMessageNotification(r.sender, r.text, r.orderNumber);
      }
      setChatByOrder(map);
    });

    return () => {
      unsubOrders();
      unsubChats();
    };
  }, [currentUser, t]);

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
          cancelReason: '5 min',
          cancelledBy: 'Sistema',
          cancelledAt: Date.now(),
        }).catch(() => {});
      }
    });
  }, [orders, nowTick]);

  // Active combos count determines if COMBOS tab is shown
  const activeCombos = useMemo(
    () => products.filter((p) => p.active && getProductSection(p) === 'combo'),
    [products]
  );

  useEffect(() => {
    if (selectedSection === 'combo' && activeCombos.length === 0) {
      setSelectedSection('comida');
    }
  }, [selectedSection, activeCombos.length]);

  const visibleProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = products.filter((p) => {
      if (!p.active) return false;
      const sec = getProductSection(p);
      if (!q && sec !== selectedSection) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          (p.description && p.description.toLowerCase().includes(q))
        );
      }
      return true;
    });

    if (selectedSection === 'comida') {
      list.sort((a, b) => getFoodSlotOrder(a.foodSlot) - getFoodSlotOrder(b.foodSlot));
    }
    return list;
  }, [products, selectedSection, searchTerm]);

  const cartItems = useMemo(() => Object.values(cart).filter((i) => i.qty > 0), [cart]);
  const reservedChicken = useMemo(() => getReservedChickenInCart(cartItems), [cartItems]);
  const cartCount = useMemo(() => cartItems.reduce((s, i) => s + i.qty, 0), [cartItems]);
  const subtotal = useMemo(() => cartItems.reduce((s, i) => s + i.price * i.qty, 0), [cartItems]);

  const selectedZone = useMemo(
    () => settings.deliveryFees.find((z) => z.id === selectedZoneId),
    [settings.deliveryFees, selectedZoneId]
  );

  const deliveryFee = orderType === 'entrega' ? selectedZone?.price || 0 : 0;
  const total = subtotal + deliveryFee;

  const getDefaultCutForProduct = (p: Product): ChickenCut | undefined => {
    if (getProductSection(p) !== 'comida') return undefined;
    if (p.foodSlot === '1_peca') {
      return selectedCutByProd[p.id] || (chickenStock.peitosLeft > 0 ? 'peito' : 'coxa');
    }
    if (p.foodSlot === 'meio') {
      if (selectedCutByProd[p.id]) return selectedCutByProd[p.id];
      if (chickenStock.peitosLeft >= 1 && chickenStock.coxasLeft >= 1) return 'misto';
      if (chickenStock.peitosLeft >= 2) return '2peito';
      return '2coxa';
    }
    if (p.foodSlot === 'completo') return 'completo';
    return undefined;
  };

  const handleSelectCut = (p: Product, cut: ChickenCut) => {
    setSelectedCutByProd((prev) => ({ ...prev, [p.id]: cut }));
    const check = isCutAvailable(cut, chickenStock, reservedChicken);
    if (!check.ok) {
      if (check.reason === 'only_1_breast') {
        setCutWarning({
          productId: p.id,
          message: t('only1Breast'),
          suggestMixed: check.suggestMixed,
        });
      } else if (check.reason === 'only_1_thigh') {
        setCutWarning({
          productId: p.id,
          message: t('only1Thigh'),
          suggestMixed: check.suggestMixed,
        });
      } else {
        setCutWarning({
          productId: p.id,
          message: t('soldOut'),
          suggestMixed: false,
        });
      }
    } else if (cutWarning?.productId === p.id) {
      setCutWarning(null);
    }
  };

  const addProductToCart = (p: Product, explicitCut?: ChickenCut) => {
    const sec = getProductSection(p);
    if (!p.active || p.tempSoldOut) return;

    if (sec === 'comida' && p.foodSlot) {
      const cut = explicitCut || getDefaultCutForProduct(p);
      if (!cut) return;
      const check = isCutAvailable(cut, chickenStock, reservedChicken);
      if (!check.ok) {
        setCutWarning({
          productId: p.id,
          message:
            check.reason === 'only_1_breast'
              ? t('only1Breast')
              : check.reason === 'only_1_thigh'
                ? t('only1Thigh')
                : t('soldOut'),
          suggestMixed: check.suggestMixed,
        });
        return;
      }
      setCutWarning(null);
      const key = getCartKey(p.id, cut);
      const displayTitle = `${getFoodSlotLabel(p.foodSlot, t)} (${getCutLabel(cut, t)})`;

      setCart((prev) => {
        const cur = prev[key];
        return {
          ...prev,
          [key]: {
            productId: p.id,
            name: displayTitle,
            price: p.price,
            qty: (cur?.qty || 0) + 1,
            photoUrl: p.photoUrl,
            chickenCut: cut,
            section: 'comida',
          },
        };
      });
    } else if (sec === 'comida') {
      // Extra non-chicken food item (e.g. Hambúrguer, Batatas)
      const key = getCartKey(p.id);
      const curQty = cart[key]?.qty || 0;
      if (p.stock <= 0 || curQty >= p.stock) return;
      setCart((prev) => ({
        ...prev,
        [key]: {
          productId: p.id,
          name: p.name,
          price: p.price,
          qty: curQty + 1,
          photoUrl: p.photoUrl,
          section: 'comida',
        },
      }));
    } else if (sec === 'combo') {
      if (!isComboAvailable(p, products, chickenStock)) return;
      const key = getCartKey(p.id);
      setCart((prev) => {
        const cur = prev[key];
        return {
          ...prev,
          [key]: {
            productId: p.id,
            name: p.name,
            price: p.price,
            qty: (cur?.qty || 0) + 1,
            photoUrl: p.photoUrl,
            section: 'combo',
            comboItems: p.comboItems || [],
          },
        };
      });
    } else {
      // Drink
      const key = getCartKey(p.id);
      const curQty = cart[key]?.qty || 0;
      if (p.stock <= 0 || curQty >= p.stock) return;
      setCart((prev) => ({
        ...prev,
        [key]: {
          productId: p.id,
          name: p.name,
          price: p.price,
          qty: curQty + 1,
          photoUrl: p.photoUrl,
          section: 'bebida',
        },
      }));
    }

    setFlyPulse(true);
    setTimeout(() => setFlyPulse(false), 320);
  };

  const updateCartKeyQty = (key: string, delta: number) => {
    setCart((prev) => {
      const item = prev[key];
      if (!item) return prev;
      if (delta > 0) {
        if (item.chickenCut) {
          const check = isCutAvailable(item.chickenCut, chickenStock, reservedChicken);
          if (!check.ok) return prev;
        } else if (item.section === 'bebida' || item.section === 'comida') {
          const prod = products.find((x) => x.id === item.productId);
          if (!prod || item.qty >= prod.stock) return prev;
        }
      }
      const nextQty = item.qty + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      }
      return { ...prev, [key]: { ...item, qty: nextQty } };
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
      setCheckoutError(t('chooseZone'));
      return;
    }
    if (orderType === 'entrega' && !address.trim()) {
      setCheckoutError(t('enterAddress'));
      return;
    }
    if (!paymentMethod) {
      setCheckoutError(t('noPaymentsCfg'));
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
      setCheckoutError(getFriendlyErrorMessage(err, 'Erro ao enviar pedido.'));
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
    const nextCart: Record<string, OrderItem> = {};
    order.items.forEach((item) => {
      const p = products.find((x) => x.id === item.productId && x.active && !x.tempSoldOut);
      if (p) {
        const key = getCartKey(p.id, item.chickenCut);
        nextCart[key] = { ...item };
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
    { key: 'recebido', label: t('received') },
    { key: 'a_preparar', label: t('preparing') },
    { key: 'pronto', label: t('ready') },
    { key: 'a_caminho', label: t('onTheWay') },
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
      {/* Compact 3-Zone Top Bar — fits cleanly on 320px+ screens */}
      <header className="sticky top-0 z-30 bg-[#08080A]/90 backdrop-blur-md border-b border-white/10 px-2 sm:px-4 py-1.5 sm:py-0 sm:h-14">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-1.5 sm:gap-4">
          <button
            onClick={() => setTab('menu')}
            aria-label={settings.restaurantName || 'Peri Peri Chicken Tofo'}
            className="text-sm sm:text-base font-display font-bold text-white whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <BrandLogo logoUrl={settings.logoUrl} name={settings.restaurantName} size="sm" />
            <span className="hidden sm:inline truncate max-w-[200px] md:max-w-none">
              {settings.restaurantName || 'Peri Peri Chicken Tofo'}
            </span>
          </button>

          <nav className="flex items-center gap-2 sm:gap-4 text-[11px] sm:text-sm font-bold shrink-0">
            <button
              onClick={() => setTab('menu')}
              className={`whitespace-nowrap shrink-0 py-1 px-1 border-b-2 transition-colors ${
                tab === 'menu'
                  ? 'border-[#FF5500] text-white'
                  : 'border-transparent text-white/60 hover:text-white'
              }`}
            >
              {t('menu')}
            </button>
            <button
              onClick={() => {
                if (!currentUser) {
                  onRequireAuth('cliente');
                } else {
                  setTab('pedidos');
                }
              }}
              className={`whitespace-nowrap shrink-0 py-1 px-1 border-b-2 transition-colors flex items-center gap-0.5 sm:gap-1 ${
                tab === 'pedidos'
                  ? 'border-[#FF5500] text-white'
                  : 'border-transparent text-white/60 hover:text-white'
              }`}
            >
              <span>{t('orders')}</span>
              {activeOrdersCount > 0 && (
                <span className="font-mono-num text-[11px] sm:text-xs font-bold text-[#F4C462]">
                  ({activeOrdersCount})
                </span>
              )}
            </button>
          </nav>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {currentUser && (
              <button
                type="button"
                onClick={handleEnableAlerts}
                title={lang === 'en' ? 'Alerts' : 'Alertas'}
                aria-label={lang === 'en' ? 'Alerts' : 'Alertas'}
                className={`min-h-[34px] min-w-[34px] sm:min-h-[38px] px-2 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                  alertsEnabled
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-[#FF5500] text-white animate-pulse'
                }`}
              >
                {alertsEnabled ? (
                  <BellRing className="w-4 h-4 shrink-0" />
                ) : (
                  <Bell className="w-4 h-4 shrink-0" />
                )}
              </button>
            )}
            <LangSwitchButton />
            {currentUser ? (
              <button
                onClick={onLogout}
                title={t('logout')}
                aria-label={t('logout')}
                className="min-h-[34px] min-w-[34px] sm:min-h-[38px] px-2 sm:px-2.5 rounded-lg sm:rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white/80 flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-4 h-4 text-[#F4C462]" />
                <span className="hidden sm:inline">{t('logout')}</span>
              </button>
            ) : (
              <button
                onClick={() => onRequireAuth('cliente')}
                title={t('login')}
                aria-label={t('login')}
                className="min-h-[34px] min-w-[34px] sm:min-h-[38px] px-2 sm:px-3 rounded-lg sm:rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-xs font-bold text-white flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <User className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">{t('login')}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <BroadcastBanner
        role="cliente"
        actorName={currentUser?.name || ''}
        actorId={currentUser?.uid || 'guest'}
      />

      {tab === 'menu' ? (
        <main className="max-w-7xl mx-auto">
          {/* Beach Hero Banner */}
          <section className="relative h-48 sm:h-68 w-full overflow-hidden border-b border-white/10">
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
                  {settings.restaurantName || 'Peri Peri Chicken Tofo'}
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
                  aria-label="Search"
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

          {searchOpen && (
            <div className="px-4 sm:px-8 pt-4">
              <div className="relative max-w-md">
                <Search className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={t('searchPlaceholder')}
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

          {/* ONLY 3 Categories: COMIDA | BEBIDA | COMBOS (only if active combo exists) */}
          <section className="px-3 sm:px-8 pt-4 sm:pt-5 pb-2">
            <div className="flex items-center gap-1.5 sm:gap-2.5 overflow-x-auto no-scrollbar pb-1">
              <button
                onClick={() => setSelectedSection('comida')}
                className={`min-h-[42px] sm:min-h-[46px] px-3.5 sm:px-5 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 border transition-colors ${
                  selectedSection === 'comida'
                    ? 'bg-[#FF5500] border-[#FF5500] text-white'
                    : 'bg-[#121318] border-white/10 text-white/75 hover:text-white'
                }`}
              >
                <Flame className="w-4 h-4 shrink-0" />
                {t('food')}
              </button>

              <button
                onClick={() => setSelectedSection('bebida')}
                className={`min-h-[42px] sm:min-h-[46px] px-3.5 sm:px-5 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 border transition-colors ${
                  selectedSection === 'bebida'
                    ? 'bg-[#0EA5E9] border-[#0EA5E9] text-white'
                    : 'bg-[#121318] border-white/10 text-white/75 hover:text-white'
                }`}
              >
                <Coffee className="w-4 h-4 shrink-0" />
                {t('drinks')}
              </button>

              {activeCombos.length > 0 && (
                <button
                  onClick={() => setSelectedSection('combo')}
                  className={`min-h-[42px] sm:min-h-[46px] px-3.5 sm:px-5 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 border transition-colors ${
                    selectedSection === 'combo'
                      ? 'bg-[#F4C462] border-[#F4C462] text-[#08080A]'
                      : 'bg-[#121318] border-white/10 text-white/75 hover:text-white'
                  }`}
                >
                  <Layers className="w-4 h-4 shrink-0" />
                  {t('combos')}
                </button>
              )}
            </div>
          </section>

          {/* Menu Cards */}
          <section className="px-4 sm:px-8 py-5">
            {visibleProducts.length === 0 ? (
              <div className="rounded-3xl bg-[#121318] border border-white/10 py-16 px-6 text-center">
                <UtensilsCrossed className="w-10 h-10 text-white/20 mx-auto mb-3" />
                <p className="font-display text-lg font-semibold text-white/70">{t('noProducts')}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {visibleProducts.map((product) => {
                  const sec = getProductSection(product);
                  const isFood = sec === 'comida';
                  const isCombo = sec === 'combo';
                  const isAvailable = isFood
                    ? isFoodSlotAvailable(product.foodSlot, chickenStock, product)
                    : isCombo
                      ? isComboAvailable(product, products, chickenStock)
                      : !product.tempSoldOut && product.stock > 0;

                  const currentCut = isFood ? getDefaultCutForProduct(product) : undefined;
                  const breastAvail = Math.max(0, chickenStock.peitosLeft - reservedChicken.peitos);
                  const thighAvail = Math.max(0, chickenStock.coxasLeft - reservedChicken.coxas);

                  return (
                    <motion.div
                      key={product.id}
                      className={`rounded-2xl bg-[#121318] border border-white/10 overflow-hidden flex flex-col transition-colors ${
                        !isAvailable ? 'opacity-65' : 'hover:border-[#FF5500]/50'
                      }`}
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0E0F14]">
                        <ProductImage src={product.photoUrl} alt={product.name} />
                        <span
                          className={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase tracking-wide shadow ${
                            isAvailable
                              ? 'bg-emerald-600 text-white'
                              : 'bg-red-600 text-white'
                          }`}
                        >
                          {isAvailable ? t('available') : t('soldOut')}
                        </span>
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-display text-base sm:text-lg font-bold text-white leading-snug">
                              {isFood && product.foodSlot
                                ? getFoodSlotLabel(product.foodSlot, t)
                                : product.name}
                            </h3>
                            <span className="font-mono-num text-base font-extrabold text-[#F4C462] shrink-0">
                              {formatMT(product.price)}
                            </span>
                          </div>
                          {product.description && (
                            <p className="text-xs text-white/55 line-clamp-1">
                              {product.description}
                            </p>
                          )}
                        </div>

                        {/* Cut Picker for 1 Peça & Meio Frango */}
                        {isFood && product.foodSlot === '1_peca' && (
                          <div className="grid grid-cols-2 gap-2">
                            {(['peito', 'coxa'] as ChickenCut[]).map((cut) => {
                              const check = isCutAvailable(cut, chickenStock, reservedChicken);
                              const active = currentCut === cut;
                              return (
                                <button
                                  key={cut}
                                  type="button"
                                  disabled={!check.ok || !isAvailable}
                                  onClick={() => handleSelectCut(product, cut)}
                                  className={`min-h-[40px] px-2.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1 transition-colors ${
                                    !check.ok
                                      ? 'bg-red-950/30 border-red-500/40 text-red-400 cursor-not-allowed'
                                      : active
                                        ? 'bg-[#FF5500] border-[#FF5500] text-white'
                                        : 'bg-[#08080A] border-white/15 text-white/80'
                                  }`}
                                >
                                  <span>{getCutLabel(cut, t)}</span>
                                  {!check.ok && <span className="text-[10px]">· {t('soldOut')}</span>}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {isFood && product.foodSlot === 'meio' && (
                          <div className="grid grid-cols-3 gap-1.5">
                            {(['2peito', '2coxa', 'misto'] as ChickenCut[]).map((cut) => {
                              const check = isCutAvailable(cut, chickenStock, reservedChicken);
                              const active = currentCut === cut;
                              return (
                                <button
                                  key={cut}
                                  type="button"
                                  disabled={!isAvailable}
                                  onClick={() => handleSelectCut(product, cut)}
                                  className={`min-h-[40px] px-1.5 rounded-xl text-[11px] font-bold border text-center leading-tight transition-colors ${
                                    !check.ok
                                      ? 'bg-red-950/30 border-red-500/40 text-red-400'
                                      : active
                                        ? 'bg-[#FF5500] border-[#FF5500] text-white'
                                        : 'bg-[#08080A] border-white/15 text-white/80'
                                  }`}
                                >
                                  {getCutLabel(cut, t)}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {isFood && product.foodSlot === 'completo' && (
                          <div className="text-xs font-semibold text-white/65">
                            {t('fullCut')}
                          </div>
                        )}

                        {/* Warning & Suggestion when e.g. only 1 Peito remains */}
                        {cutWarning?.productId === product.id && (
                          <div className="rounded-xl bg-red-500/15 border border-red-500/40 p-2.5 space-y-2">
                            <p className="text-xs font-bold text-red-300 flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              {cutWarning.message}
                            </p>
                            {cutWarning.suggestMixed && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCutByProd((prev) => ({
                                    ...prev,
                                    [product.id]: 'misto',
                                  }));
                                  setCutWarning(null);
                                  addProductToCart(product, 'misto');
                                }}
                                className="w-full min-h-[36px] rounded-lg bg-[#F4C462] text-[#08080A] text-xs font-extrabold"
                              >
                                {t('useMixed')}
                              </button>
                            )}
                          </div>
                        )}

                        {/* Small piece availability line under chicken food options */}
                        {isFood && Boolean(product.foodSlot) && (
                          <p className="text-[11px] font-mono-num text-white/55">
                            {t('breast')}: {breastAvail} {t('availShort')} · {t('thigh')}:{' '}
                            {thighAvail} {t('availShort')}
                          </p>
                        )}

                        <button
                          type="button"
                          disabled={!isAvailable}
                          onClick={() => addProductToCart(product)}
                          className="w-full min-h-[46px] rounded-xl bg-[#FF5500] hover:bg-[#E04B00] disabled:bg-white/10 disabled:text-white/35 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
                        >
                          <Plus className="w-4 h-4" />
                          {isAvailable ? t('order') : t('soldOut')}
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      ) : (
        /* Orders & Tracking */
        <main className="max-w-4xl mx-auto px-4 sm:px-8 py-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-white">{t('myOrders')}</h2>
            <button
              onClick={() => setTab('menu')}
              className="min-h-[42px] px-4 rounded-xl bg-[#FF5500] text-white text-xs font-bold"
            >
              {t('newOrder')}
            </button>
          </div>

          {orders.length === 0 ? (
            <div className="rounded-3xl bg-[#121318] border border-white/10 py-14 px-6 text-center">
              <ShoppingBag className="w-10 h-10 text-white/20 mx-auto mb-3" />
              <p className="text-sm text-white/60">{t('noOrders')}</p>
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
                          {order.type === 'entrega' ? t('delivery') : t('pickup')}
                        </span>
                      </div>

                      <span className="font-mono-num text-base font-bold text-white">
                        {formatMT(order.total)}
                      </span>
                    </div>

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

                    {isWaitingPay && order.paymentStatus === 'pendente' && (
                      <div className="rounded-2xl bg-[#08080A] border border-[#FF5500]/40 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-[#FF5500] flex items-center gap-1.5">
                            <Timer className="w-4 h-4" />
                            {t('payIn')} {minsStr}:{secsStr}
                          </span>
                          <span className="text-xs font-semibold text-[#F4C462]">
                            {order.paymentMethod}
                          </span>
                        </div>

                        {payInfo && (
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
                                  {t('copied')}
                                </>
                              ) : (
                                <>
                                  <Copy className="w-4 h-4" />
                                  {t('copy')}
                                </>
                              )}
                            </button>
                          </div>
                        )}

                        <button
                          onClick={() => handleMarkPaid(order.id)}
                          className="w-full min-h-[48px] rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white font-bold text-sm"
                        >
                          {t('paidBtn')}
                        </button>
                      </div>
                    )}

                    {isWaitingPay && order.paymentStatus === 'confirmar' && (
                      <div className="rounded-xl bg-[#F4C462]/10 border border-[#F4C462]/30 px-4 py-3 text-xs font-semibold text-[#F4C462]">
                        {t('confirmingPay')}
                      </div>
                    )}

                    {order.status !== 'cancelado' && !isWaitingPay && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-white">
                            {getStatusLabel(order.status, t)}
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
                        {t('cancelled')} {order.cancelReason ? `· ${order.cancelReason}` : ''}
                      </div>
                    )}

                    {chatByOrder[order.id]?.lastText && (
                      <div className="rounded-xl bg-[#0EA5E9]/10 border border-[#0EA5E9]/25 px-3 py-1.5 flex items-center gap-2 text-xs text-white/80">
                        <MessageCircle className="w-3.5 h-3.5 text-[#0EA5E9] shrink-0" />
                        <span className="truncate">{chatByOrder[order.id].lastText}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      {order.status !== 'cancelado' && (
                        <button
                          onClick={() => setChatOrder(order)}
                          className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#0EA5E9]/15 hover:bg-[#0EA5E9]/25 text-[#0EA5E9] text-xs font-bold flex items-center justify-center gap-2"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            {t('chatCounter')}
                            {chatByOrder[order.id]?.count
                              ? ` (${chatByOrder[order.id].count})`
                              : ''}
                          </span>
                        </button>
                      )}
                      <button
                        onClick={() => handleReorder(order)}
                        className="flex-1 min-h-[44px] px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs font-bold flex items-center justify-center gap-2"
                      >
                        <RotateCcw className="w-4 h-4 text-[#F4C462]" />
                        {t('orderAgain')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      )}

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
                <span>{t('viewCart')}</span>
              </span>
              <span className="font-mono-num text-base text-[#F4C462]">
                {formatMT(subtotal)}
              </span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center">
          <div className="w-full sm:max-w-lg bg-[#121318] border border-white/10 rounded-t-3xl sm:rounded-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#FF5500]" />
                {t('cart')}
              </h2>
              <button
                onClick={() => setCartOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white/60 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="space-y-3">
                {Object.entries(cart).map(([key, item]) => (
                  <div
                    key={key}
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
                        onClick={() => updateCartKeyQty(key, -1)}
                        className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-mono-num text-sm font-bold w-6 text-center">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => updateCartKeyQty(key, 1)}
                        className="min-h-[40px] min-w-[40px] rounded-xl bg-[#FF5500] text-white flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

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
                    {t('delivery')}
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
                    {t('pickup')}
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
                      placeholder={t('addressPlaceholder')}
                      className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#0EA5E9]"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-white/60">{t('payment')}</p>
                {availablePayments.length === 0 ? (
                  <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
                    {t('noPaymentsCfg')}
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
                    <span>{t('delivery')}</span>
                    <span className="font-mono-num">{formatMT(deliveryFee)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold text-white">
                  <span>{t('total')}</span>
                  <span className="font-mono-num text-[#F4C462]">{formatMT(total)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting || cartItems.length === 0 || !paymentMethod}
                onClick={handleCheckout}
                className="w-full min-h-[52px] rounded-2xl bg-[#FF5500] hover:bg-[#E04B00] disabled:opacity-40 text-white font-bold text-base active:scale-[0.98] transition-transform"
              >
                {submitting ? t('sending') : currentUser ? t('payNow') : t('loginAndOrder')}
              </button>
            </div>
          </div>
        </div>
      )}

      {chatOrder && currentUser && (
        <ChatDrawer
          key={chatOrder.id}
          order={chatOrder}
          currentUser={currentUser}
          roleView="cliente"
          initialChannel="cliente"
          onClose={() => setChatOrder(null)}
        />
      )}

      <footer className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-6 border-t border-white/5 flex items-center justify-between text-xs text-white/35">
        <span>{settings.restaurantName || 'Peri Peri Chicken Tofo'}</span>
        {!currentUser && (
          <button
            onClick={() => onRequireAuth('equipa')}
            className="hover:text-white/70 transition-colors py-2"
          >
            {t('staffAccess')}
          </button>
        )}
      </footer>
    </div>
  );
}
