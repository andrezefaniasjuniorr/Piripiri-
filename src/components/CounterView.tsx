import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Plus,
  Minus,
  Trash2,
  Send,
  MessageCircle,
  Clock,
  Check,
  Ban,
  LogOut,
  Utensils,
  ShoppingBag,
  Truck,
  AlertTriangle,
  Flame,
  Coffee,
  Layers,
  Power,
  UserCircle2,
  Lock,
  MessageSquareText,
  X,
} from 'lucide-react';
import {
  collection,
  db,
  onSnapshot,
  query,
  orderBy,
  limit,
  updateDoc,
  doc,
  createOrderTransaction,
  confirmClientPaymentTransaction,
  logAudit,
  formatMT,
  formatTime,
  where,
  createNameChangeRequest,
  markNameChangeApplied,
} from '../lib/backend';
import {
  getCutLabel,
  getFoodSlotLabel,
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
  getAudioUnlockedState,
  playLoudOrderAlert,
  sendSystemOrderNotification,
  unlockAudioEngine,
} from '../lib/sound';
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
  NameChangeRequest,
} from '../types';
import { BrandLogo, ProductImage } from './BrandVisuals';
import { ChatDrawer } from './ChatDrawer';

interface CounterViewProps {
  settings: RestaurantSettings;
  chickenStock: ChickenStock;
  products: Product[];
  currentUser: UserProfile;
  onLogout: () => void;
  embeddedInOwner?: boolean;
}

const COUNTER_DEVICE_ID_KEY = 'ppt_counter_device_id';
const COUNTER_PROFILE_NAME_KEY = 'ppt_counter_profile_name';

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'dev_ssr';
  try {
    let id = localStorage.getItem(COUNTER_DEVICE_ID_KEY);
    if (!id) {
      id = `dev_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      localStorage.setItem(COUNTER_DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'dev_local';
  }
}

function readSavedCounterName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(COUNTER_PROFILE_NAME_KEY) || '';
  } catch {
    return '';
  }
}

function getCartKey(productId: string, cut?: ChickenCut): string {
  return cut ? `${productId}__${cut}` : productId;
}

export function CounterView({
  settings,
  chickenStock,
  products,
  currentUser,
  onLogout,
  embeddedInOwner = false,
}: CounterViewProps) {
  const { t } = useLang();
  const [selectedSection, setSelectedSection] = useState<ProductSection>('comida');
  const [selectedCutByProd, setSelectedCutByProd] = useState<Record<string, ChickenCut>>({});
  const [cutWarning, setCutWarning] = useState<{
    productId: string;
    message: string;
    suggestMixed?: boolean;
  } | null>(null);

  const [posCart, setPosCart] = useState<Record<string, OrderItem>>({});
  const [orderType, setOrderType] = useState<OrderType>('mesa');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Dinheiro');
  const [tableOrName, setTableOrName] = useState('');
  const [kitchenNote, setKitchenNote] = useState('');
  const [sending, setSending] = useState(false);
  const [posError, setPosError] = useState('');

  // Device-locked cashier profile state
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [savedCashierName, setSavedCashierName] = useState<string>(() => readSavedCounterName());
  const [profileOpen, setProfileOpen] = useState<boolean>(
    () => !embeddedInOwner && !readSavedCounterName()
  );
  const [nameDraft, setNameDraft] = useState('');
  const [requestedNewName, setRequestedNewName] = useState('');
  const [requestedReason, setRequestedReason] = useState('');
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [deviceRequests, setDeviceRequests] = useState<NameChangeRequest[]>([]);
  const [profileBanner, setProfileBanner] = useState<string>('');

  const [orders, setOrders] = useState<Order[]>([]);
  const [chatByOrder, setChatByOrder] = useState<
    Record<string, { count: number; lastText: string; lastFrom: string }>
  >({});
  const [soundReady, setSoundReady] = useState(getAudioUnlockedState());
  const [alertFlash, setAlertFlash] = useState(false);
  const [selectedTimeByOrder, setSelectedTimeByOrder] = useState<Record<string, number>>({});
  const [chatOrder, setChatOrder] = useState<Order | null>(null);
  const [cancelModalOrder, setCancelModalOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const firstSnapshotRef = useRef(true);

  const effectiveCashierName = !embeddedInOwner && savedCashierName ? savedCashierName : currentUser.name;
  const effectiveActor: UserProfile = useMemo(
    () => ({ ...currentUser, name: effectiveCashierName }),
    [currentUser, effectiveCashierName]
  );

  // Listen to name change requests for this device
  useEffect(() => {
    if (embeddedInOwner) return;
    const q = query(collection(db, 'nameChangeRequests'), where('deviceId', '==', deviceId));
    const unsub = onSnapshot(q, (snap) => {
      const list: NameChangeRequest[] = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<NameChangeRequest, 'id'>),
        }))
        .sort((a, b) => b.createdAt - a.createdAt);

      setDeviceRequests(list);

      const approvedToApply = list.find((r) => r.status === 'aprovado' && !r.applied);
      if (approvedToApply) {
        try {
          localStorage.setItem(COUNTER_PROFILE_NAME_KEY, approvedToApply.requestedName);
        } catch {
          // ignore
        }
        setSavedCashierName(approvedToApply.requestedName);
        setProfileBanner(`${t('nameChangeApproved')} (${approvedToApply.requestedName})`);
        markNameChangeApplied(approvedToApply.id).catch(() => {});
        setTimeout(() => setProfileBanner(''), 4500);
      }
    });
    return () => unsub();
  }, [deviceId, embeddedInOwner, t]);

  const pendingNameRequest = useMemo(
    () => deviceRequests.find((r) => r.status === 'pendente') || null,
    [deviceRequests]
  );
  const latestRejectedRequest = useMemo(() => {
    const first = deviceRequests[0];
    return first && first.status === 'recusado' ? first : null;
  }, [deviceRequests]);

  const handleSaveInitialProfileName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    try {
      localStorage.setItem(COUNTER_PROFILE_NAME_KEY, trimmed);
    } catch {
      // ignore
    }
    setSavedCashierName(trimmed);
    setNameDraft('');
    setProfileBanner(t('saved'));
    setTimeout(() => setProfileBanner(''), 2500);
    setProfileOpen(false);
  };

  const handleSendNameChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextName = requestedNewName.trim();
    if (!nextName || !savedCashierName || pendingNameRequest || requestSubmitting) return;
    setRequestSubmitting(true);
    try {
      await createNameChangeRequest({
        deviceId,
        userId: currentUser.uid,
        email: currentUser.email,
        currentName: savedCashierName,
        requestedName: nextName,
        reason: requestedReason,
      });
      setRequestedNewName('');
      setRequestedReason('');
      setProfileBanner(t('pendingApproval'));
      setTimeout(() => setProfileBanner(''), 3500);
    } finally {
      setRequestSubmitting(false);
    }
  };

  useEffect(() => {
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(80));
    const unsub = onSnapshot(q, (snap) => {
      const list: Order[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Order, 'id'>),
      }));

      if (firstSnapshotRef.current) {
        list.forEach((o) => knownOrderIdsRef.current.add(o.id));
        firstSnapshotRef.current = false;
      } else {
        const newlyArrived = list.filter(
          (o) => !knownOrderIdsRef.current.has(o.id) && o.createdByRole === 'cliente'
        );
        const paymentConfirmedByClient = snap.docChanges().some((chg) => {
          if (chg.type !== 'modified') return false;
          const d = chg.doc.data() as Omit<Order, 'id'>;
          return d.paymentStatus === 'confirmar';
        });

        list.forEach((o) => knownOrderIdsRef.current.add(o.id));

        if (newlyArrived.length > 0 || paymentConfirmedByClient) {
          playLoudOrderAlert();
          setAlertFlash(true);
          setTimeout(() => setAlertFlash(false), 950);
          if (newlyArrived[0]) {
            sendSystemOrderNotification(
              newlyArrived[0].orderNumber,
              `${newlyArrived[0].customerName} · ${formatMT(newlyArrived[0].total)}`
            );
          }
        }
      }

      setOrders(list);
    });

    const unsubChats = onSnapshot(collection(db, 'chats'), (snap) => {
      const map: Record<string, { count: number; lastText: string; lastFrom: string }> = {};
      snap.docs.forEach((d) => {
        const data = d.data() as {
          orderId?: string;
          messages?: Array<{ text: string; from: string }>;
        };
        const msgs = data.messages || [];
        if (msgs.length > 0) {
          const last = msgs[msgs.length - 1];
          map[data.orderId || d.id] = {
            count: msgs.length,
            lastText: last.text,
            lastFrom: last.from,
          };
        }
      });
      setChatByOrder(map);
    });

    return () => {
      unsub();
      unsubChats();
    };
  }, []);

  const handleEnableSound = async () => {
    const ok = await unlockAudioEngine();
    setSoundReady(ok);
  };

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
    const list = products.filter(
      (p) => p.active && getProductSection(p) === selectedSection
    );
    if (selectedSection === 'comida') {
      list.sort((a, b) => getFoodSlotOrder(a.foodSlot) - getFoodSlotOrder(b.foodSlot));
    }
    return list;
  }, [products, selectedSection]);

  const cartList = useMemo(() => Object.values(posCart).filter((i) => i.qty > 0), [posCart]);
  const reservedChicken = useMemo(() => getReservedChickenInCart(cartList), [cartList]);
  const posTotal = useMemo(
    () => cartList.reduce((sum, i) => sum + i.price * i.qty, 0),
    [cartList]
  );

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

  const addProductOneClick = (p: Product, explicitCut?: ChickenCut) => {
    if (!p.active || p.tempSoldOut) return;
    const sec = getProductSection(p);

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

      setPosCart((prev) => ({
        ...prev,
        [key]: {
          productId: p.id,
          name: displayTitle,
          price: p.price,
          qty: (prev[key]?.qty || 0) + 1,
          photoUrl: p.photoUrl,
          chickenCut: cut,
          section: 'comida',
        },
      }));
    } else if (sec === 'comida') {
      // Extra non-chicken food item (e.g. Hambúrguer, Batatas)
      const key = getCartKey(p.id);
      const curQty = posCart[key]?.qty || 0;
      if (p.stock <= 0 || curQty >= p.stock) return;
      setPosCart((prev) => ({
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
      setPosCart((prev) => ({
        ...prev,
        [key]: {
          productId: p.id,
          name: p.name,
          price: p.price,
          qty: (prev[key]?.qty || 0) + 1,
          photoUrl: p.photoUrl,
          section: 'combo',
          comboItems: p.comboItems || [],
        },
      }));
    } else {
      const key = getCartKey(p.id);
      const curQty = posCart[key]?.qty || 0;
      if (p.stock <= 0 || curQty >= p.stock) return;
      setPosCart((prev) => ({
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
  };

  // Balcao can ONLY mark item as temporarily sold out (cannot change stock/price)
  const handleToggleTempSoldOut = async (p: Product) => {
    const next = !p.tempSoldOut;
    await updateDoc(doc(db, 'products', p.id), { tempSoldOut: next });
    await logAudit(
      next ? 'Marcar Esgotado' : 'Reativar Item',
      effectiveActor,
      p.name,
      p.id
    );
  };

  const handleCreatePosOrder = async () => {
    if (cartList.length === 0 || sending) return;
    setPosError('');
    setSending(true);
    try {
      const created = await createOrderTransaction({
        items: cartList,
        subtotal: posTotal,
        deliveryFee: 0,
        total: posTotal,
        paymentMethod,
        paymentStatus: 'pago',
        status: 'recebido',
        type: orderType,
        customerId: currentUser.uid,
        customerName:
          tableOrName.trim() ||
          (orderType === 'mesa' ? t('table') : orderType === 'levar' ? t('counter') : t('delivery')),
        customerPhone: '',
        kitchenNote: kitchenNote.trim(),
        createdBy: effectiveCashierName,
        createdByRole: currentUser.role,
        deductStockImmediately: true,
      });

      await logAudit(
        'Pedido Balcão',
        effectiveActor,
        `${created.orderNumber} · ${formatMT(posTotal)} (${paymentMethod})${kitchenNote.trim() ? ` · ${kitchenNote.trim()}` : ''}`,
        created.id
      );

      setPosCart({});
      setTableOrName('');
      setKitchenNote('');
    } catch (err: unknown) {
      setPosError((err as Error).message || 'Erro');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmPayment = async (order: Order) => {
    const mins = selectedTimeByOrder[order.id] || 30;
    await confirmClientPaymentTransaction(order.id, mins, effectiveActor);
  };

  const handleRequestCancel = async () => {
    if (!cancelModalOrder || !cancelReason.trim()) return;
    await updateDoc(doc(db, 'orders', cancelModalOrder.id), {
      cancelRequested: true,
      cancelRequestBy: effectiveCashierName,
      cancelRequestReason: cancelReason.trim(),
      cancelRequestedAt: Date.now(),
    });
    await logAudit(
      'Pedir Cancelamento',
      effectiveActor,
      `${cancelModalOrder.orderNumber} · ${cancelReason.trim()}`,
      cancelModalOrder.id
    );
    setCancelModalOrder(null);
    setCancelReason('');
  };

  const activeDigitalAccount = useMemo(() => {
    if (paymentMethod === 'M-Pesa' && settings.mpesaNumber) {
      return { num: settings.mpesaNumber, name: settings.mpesaName || settings.restaurantName };
    }
    if (paymentMethod === 'e-Mola' && settings.emolaNumber) {
      return { num: settings.emolaNumber, name: settings.emolaName || settings.restaurantName };
    }
    if (paymentMethod === 'mKesh' && settings.mkeshNumber) {
      return { num: settings.mkeshNumber, name: settings.mkeshName || settings.restaurantName };
    }
    return null;
  }, [paymentMethod, settings]);

  const pendingBadgeCount = orders.filter(
    (o) =>
      o.status === 'aguardando_pagamento' ||
      o.status === 'recebido' ||
      o.status === 'pronto'
  ).length;

  const activeQueue = orders.filter((o) => o.status !== 'cancelado' && o.status !== 'entregue');

  return (
    <div
      className={`min-h-screen bg-[#08080A] text-[#F5F5F0] relative ${
        alertFlash ? 'animate-screen-shake' : ''
      }`}
    >
      {alertFlash && (
        <div className="fixed inset-0 z-50 pointer-events-none bg-[#FF5500] animate-alert-flash" />
      )}

      {!embeddedInOwner && (
        <header className="sticky top-0 z-30 h-14 bg-[#121318]/95 backdrop-blur-md border-b border-white/10 px-4">
          <div className="max-w-[1600px] mx-auto h-full flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo logoUrl={settings.logoUrl} name={settings.restaurantName} size="sm" />
              <span className="font-display font-bold text-white truncate">
                {t('counter')} · {settings.restaurantName}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <LangSwitchButton />
              {pendingBadgeCount > 0 && (
                <span className="min-w-[32px] h-9 px-2 rounded-xl bg-red-600 text-white font-mono-num text-sm font-bold flex items-center justify-center">
                  {pendingBadgeCount}
                </span>
              )}

              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors ${
                  !savedCashierName
                    ? 'bg-[#F4C462] border-[#F4C462] text-[#08080A] animate-pulse'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-white'
                }`}
              >
                <UserCircle2 className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline max-w-[110px] truncate">
                  {savedCashierName || t('profile')}
                </span>
              </button>

              <button
                onClick={handleEnableSound}
                className={`min-h-[40px] px-3 rounded-xl font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  soundReady
                    ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-400'
                    : 'bg-[#FF5500] text-white animate-pulse'
                }`}
              >
                {soundReady ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                <span className="hidden sm:inline">{soundReady ? t('soundOn') : t('enableSound')}</span>
              </button>

              <button
                onClick={onLogout}
                className="min-h-[40px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white/80 flex items-center gap-1.5"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">{t('logout')}</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {embeddedInOwner && (
        <div className="max-w-[1600px] mx-auto px-4 pt-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-white">{t('counter')}</span>
            {pendingBadgeCount > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-red-600 text-white font-mono-num text-xs font-bold">
                {pendingBadgeCount}
              </span>
            )}
          </div>
          <button
            onClick={handleEnableSound}
            className={`min-h-[40px] px-3.5 rounded-xl font-bold text-xs flex items-center gap-2 ${
              soundReady
                ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-400'
                : 'bg-[#FF5500] text-white'
            }`}
          >
            {soundReady ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {soundReady ? t('soundOn') : t('enableSound')}
          </button>
        </div>
      )}

      {/* Profile Notification Toast */}
      {profileBanner && (
        <div className="max-w-[1600px] mx-auto px-4 pt-3">
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2 text-xs font-bold text-emerald-300 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{profileBanner}</span>
          </div>
        </div>
      )}

      {/* Live Chicken Piece Strip */}
      <div className="max-w-[1600px] mx-auto px-4 pt-3">
        <div className="rounded-xl bg-[#121318] border border-white/10 px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-4 font-mono-num">
            <span className={chickenStock.peitosLeft <= 5 ? 'text-red-400 font-bold' : 'text-white'}>
              {t('breast')}: {Math.max(0, chickenStock.peitosLeft - reservedChicken.peitos)}
            </span>
            <span className={chickenStock.coxasLeft <= 5 ? 'text-red-400 font-bold' : 'text-white'}>
              {t('thigh')}: {Math.max(0, chickenStock.coxasLeft - reservedChicken.coxas)}
            </span>
          </div>
          <span className="text-white/45 font-mono-num">
            {t('soldPieces')}: {chickenStock.soldPieces}
          </span>
        </div>
      </div>

      {/* Main Split */}
      <div className="max-w-[1600px] mx-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4">
          {/* 3-Category Bar */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              onClick={() => setSelectedSection('comida')}
              className={`min-h-[46px] px-5 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 ${
                selectedSection === 'comida'
                  ? 'bg-[#FF5500] text-white'
                  : 'bg-[#121318] border border-white/10 text-white/70'
              }`}
            >
              <Flame className="w-4 h-4" />
              {t('food')}
            </button>
            <button
              onClick={() => setSelectedSection('bebida')}
              className={`min-h-[46px] px-5 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 ${
                selectedSection === 'bebida'
                  ? 'bg-[#0EA5E9] text-white'
                  : 'bg-[#121318] border border-white/10 text-white/70'
              }`}
            >
              <Coffee className="w-4 h-4" />
              {t('drinks')}
            </button>
            {activeCombos.length > 0 && (
              <button
                onClick={() => setSelectedSection('combo')}
                className={`min-h-[46px] px-5 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 ${
                  selectedSection === 'combo'
                    ? 'bg-[#F4C462] text-[#08080A]'
                    : 'bg-[#121318] border border-white/10 text-white/70'
                }`}
              >
                <Layers className="w-4 h-4" />
                {t('combos')}
              </button>
            )}
          </div>

          {visibleProducts.length === 0 ? (
            <div className="rounded-2xl bg-[#121318] border border-white/10 p-12 text-center text-white/50 text-sm">
              {t('noProducts')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {visibleProducts.map((p) => {
                const sec = getProductSection(p);
                const isFood = sec === 'comida';
                const isCombo = sec === 'combo';
                const isAvail = isFood
                  ? isFoodSlotAvailable(p.foodSlot, chickenStock, p)
                  : isCombo
                    ? isComboAvailable(p, products, chickenStock)
                    : !p.tempSoldOut && p.stock > 0;
                const currentCut = isFood ? getDefaultCutForProduct(p) : undefined;

                return (
                  <div
                    key={p.id}
                    className={`rounded-2xl bg-[#121318] border overflow-hidden flex flex-col ${
                      !isAvail ? 'opacity-55 border-red-500/30' : 'border-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!isAvail}
                      onClick={() => addProductOneClick(p)}
                      className="text-left active:scale-[0.98] transition-transform"
                    >
                      <div className="aspect-[16/10] w-full bg-[#0B0C10] relative">
                        <ProductImage src={p.photoUrl} alt={p.name} />
                        <span
                          className={`absolute top-2 right-2 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                            isAvail ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                          }`}
                        >
                          {isAvail ? t('available') : t('soldOut')}
                        </span>
                      </div>
                      <div className="p-3 flex items-center justify-between gap-2">
                        <p className="font-display text-sm font-bold text-white truncate">
                          {isFood && p.foodSlot ? getFoodSlotLabel(p.foodSlot, t) : p.name}
                        </p>
                        <p className="font-mono-num text-sm font-bold text-[#F4C462] shrink-0">
                          {formatMT(p.price)}
                        </p>
                      </div>
                    </button>

                    {/* Cut buttons for 1 Peça / Meio Frango */}
                    {isFood && p.foodSlot === '1_peca' && (
                      <div className="px-3 pb-2 grid grid-cols-2 gap-1.5">
                        {(['peito', 'coxa'] as ChickenCut[]).map((cut) => {
                          const ok = isCutAvailable(cut, chickenStock, reservedChicken).ok;
                          return (
                            <button
                              key={cut}
                              type="button"
                              disabled={!ok}
                              onClick={() => {
                                setSelectedCutByProd((prev) => ({ ...prev, [p.id]: cut }));
                                addProductOneClick(p, cut);
                              }}
                              className={`min-h-[38px] rounded-lg text-xs font-bold border ${
                                !ok
                                  ? 'bg-red-950/30 border-red-500/40 text-red-400'
                                  : currentCut === cut
                                    ? 'bg-[#FF5500] border-[#FF5500] text-white'
                                    : 'bg-[#08080A] border-white/10 text-white/80'
                              }`}
                            >
                              + {getCutLabel(cut, t)}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {isFood && p.foodSlot === 'meio' && (
                      <div className="px-3 pb-2 grid grid-cols-3 gap-1">
                        {(['2peito', '2coxa', 'misto'] as ChickenCut[]).map((cut) => {
                          const check = isCutAvailable(cut, chickenStock, reservedChicken);
                          return (
                            <button
                              key={cut}
                              type="button"
                              onClick={() => {
                                setSelectedCutByProd((prev) => ({ ...prev, [p.id]: cut }));
                                addProductOneClick(p, cut);
                              }}
                              className={`min-h-[38px] px-1 rounded-lg text-[10px] font-bold border leading-tight ${
                                !check.ok
                                  ? 'bg-red-950/30 border-red-500/40 text-red-400'
                                  : currentCut === cut
                                    ? 'bg-[#FF5500] border-[#FF5500] text-white'
                                    : 'bg-[#08080A] border-white/10 text-white/80'
                              }`}
                            >
                              + {getCutLabel(cut, t)}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {cutWarning?.productId === p.id && (
                      <div className="mx-3 mb-2 rounded-lg bg-red-500/15 border border-red-500/40 p-2 space-y-1.5">
                        <p className="text-[11px] font-bold text-red-300 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {cutWarning.message}
                        </p>
                        {cutWarning.suggestMixed && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCutByProd((prev) => ({ ...prev, [p.id]: 'misto' }));
                              setCutWarning(null);
                              addProductOneClick(p, 'misto');
                            }}
                            className="w-full min-h-[32px] rounded-md bg-[#F4C462] text-[#08080A] text-[11px] font-extrabold"
                          >
                            {t('useMixed')}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Temporary Sold Out Toggle (ONLY thing Balcao can change on items) */}
                    <div className="px-3 pb-3 pt-1 mt-auto border-t border-white/5 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => handleToggleTempSoldOut(p)}
                        className={`w-full min-h-[36px] rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 ${
                          p.tempSoldOut
                            ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/40'
                            : 'bg-white/5 text-white/60 hover:text-red-400'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {p.tempSoldOut ? t('unmarkSoldOut') : t('markSoldOut')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* POS Order Builder */}
          <div className="rounded-2xl bg-[#121318] border border-white/10 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-display font-bold text-white">{t('newOrder')}</span>
              {cartList.length > 0 && (
                <button
                  onClick={() => setPosCart({})}
                  className="min-h-[36px] px-3 rounded-lg text-xs text-white/50 hover:text-red-400 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('clear')}
                </button>
              )}
            </div>

            {cartList.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {Object.entries(posCart).map(([key, item]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 bg-[#08080A] rounded-xl px-3 py-2"
                  >
                    <span className="text-sm font-medium text-white truncate flex-1">
                      {item.name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() =>
                          setPosCart((prev) => {
                            const next = prev[key].qty - 1;
                            if (next <= 0) {
                              const c = { ...prev };
                              delete c[key];
                              return c;
                            }
                            return { ...prev, [key]: { ...prev[key], qty: next } };
                          })
                        }
                        className="min-w-[34px] min-h-[34px] rounded-lg bg-white/5 flex items-center justify-center"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-mono-num font-bold text-sm w-6 text-center">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => {
                          const p = products.find((x) => x.id === item.productId);
                          if (p) addProductOneClick(p, item.chickenCut);
                        }}
                        className="min-w-[34px] min-h-[34px] rounded-lg bg-[#FF5500] text-white flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'mesa' as OrderType, label: t('table'), Icon: Utensils },
                { key: 'levar' as OrderType, label: t('pickup'), Icon: ShoppingBag },
                { key: 'entrega' as OrderType, label: t('delivery'), Icon: Truck },
              ].map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setOrderType(key)}
                  className={`min-h-[46px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border ${
                    orderType === key
                      ? 'bg-[#0EA5E9] border-[#0EA5E9] text-white'
                      : 'bg-[#08080A] border-white/10 text-white/65'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-4 gap-2">
              {(['Dinheiro', 'M-Pesa', 'e-Mola', 'mKesh'] as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                    paymentMethod === m
                      ? 'bg-[#F4C462] border-[#F4C462] text-[#08080A]'
                      : 'bg-[#08080A] border-white/10 text-white/70'
                  }`}
                >
                  {m === 'Dinheiro' ? t('cash') : m}
                </button>
              ))}
            </div>

            {/* Show Dono's configured M-Pesa/e-Mola/mKesh number when selected */}
            {activeDigitalAccount && (
              <div className="rounded-xl bg-[#08080A] border border-[#F4C462]/40 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="text-white/70">{paymentMethod}</span>
                <span className="font-mono-num font-bold text-[#F4C462]">
                  {activeDigitalAccount.num} · {activeDigitalAccount.name}
                </span>
              </div>
            )}

            <input
              type="text"
              value={tableOrName}
              onChange={(e) => setTableOrName(e.target.value)}
              placeholder={t('tableOrName')}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF5500]"
            />

            {/* Message / Note for Kitchen */}
            <div className="rounded-xl bg-[#08080A] border border-[#F4C462]/25 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#F4C462] flex items-center gap-1.5">
                  <MessageSquareText className="w-4 h-4 shrink-0" />
                  {t('kitchenNote')}
                </label>
                {kitchenNote && (
                  <button
                    type="button"
                    onClick={() => setKitchenNote('')}
                    className="text-[11px] text-white/45 hover:text-white"
                  >
                    {t('clear')}
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                value={kitchenNote}
                onChange={(e) => setKitchenNote(e.target.value)}
                placeholder={t('kitchenNotePlaceholder')}
                className="w-full px-3 py-2 rounded-lg bg-[#121318] border border-white/10 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#F4C462] resize-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {[t('noSpicy'), t('extraSpicy'), t('wellDone'), t('cutIn4'), t('packToGo')].map(
                  (chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setKitchenNote((prev) =>
                          prev.includes(chip) ? prev : prev ? `${prev}, ${chip}` : chip
                        )
                      }
                      className="h-7 px-2.5 rounded-lg bg-white/5 hover:bg-[#F4C462]/20 border border-white/10 text-[11px] font-semibold text-white/80 hover:text-[#F4C462] transition-colors"
                    >
                      + {chip}
                    </button>
                  )
                )}
              </div>
            </div>

            {posError && (
              <p className="text-xs text-red-400 bg-red-500/10 rounded-xl px-3 py-2">{posError}</p>
            )}

            <button
              type="button"
              disabled={cartList.length === 0 || sending}
              onClick={handleCreatePosOrder}
              className="w-full min-h-[54px] rounded-2xl bg-[#FF5500] hover:bg-[#E04B00] disabled:opacity-40 text-white font-display font-extrabold text-base flex items-center justify-between px-5 active:scale-[0.98] transition-transform"
            >
              <span className="flex items-center gap-2">
                <Send className="w-5 h-5" />
                {sending ? t('sending') : t('send')}
              </span>
              <span className="font-mono-num text-[#F4C462]">{formatMT(posTotal)}</span>
            </button>
          </div>
        </div>

        {/* Live Orders */}
        <div className="lg:col-span-5 space-y-3">
          <h2 className="font-display text-base font-bold text-white">
            {t('activeOrders')} ({activeQueue.length})
          </h2>

          {activeQueue.length === 0 ? (
            <div className="rounded-2xl bg-[#121318] border border-white/10 p-10 text-center text-white/45 text-sm">
              {t('noOrders')}
            </div>
          ) : (
            <div className="space-y-3">
              {activeQueue.map((order) => {
                const isWaitingPay = order.status === 'aguardando_pagamento';
                const chosenTime = selectedTimeByOrder[order.id] || order.estimatedTime || 30;

                return (
                  <div
                    key={order.id}
                    className={`rounded-2xl p-4 border space-y-3 ${
                      isWaitingPay
                        ? 'bg-[#17120D] border-[#FF5500]'
                        : order.status === 'pronto'
                          ? 'bg-[#0E1914] border-emerald-500/60'
                          : 'bg-[#121318] border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-num text-lg font-extrabold text-[#F4C462]">
                          {order.orderNumber}
                        </span>
                        <span className="text-sm font-bold text-white truncate">
                          {order.customerName}
                        </span>
                      </div>
                      <span className="font-mono-num text-sm font-bold text-white shrink-0">
                        {formatMT(order.total)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-white/60">
                      <span className="font-mono-num">{formatTime(order.createdAt)}</span>
                      <span>·</span>
                      <span>
                        {order.type === 'mesa'
                          ? t('table')
                          : order.type === 'levar'
                            ? t('pickup')
                            : t('delivery')}
                      </span>
                      <span>·</span>
                      <span>{order.paymentMethod === 'Dinheiro' ? t('cash') : order.paymentMethod}</span>
                      {order.createdByRole !== 'cliente' && order.createdBy && (
                        <>
                          <span>·</span>
                          <span className="text-[#0EA5E9] font-semibold">
                            {t('cashierLabel')}: {order.createdBy}
                          </span>
                        </>
                      )}
                    </div>

                    {order.address && (
                      <p className="text-xs text-white/75 bg-[#08080A] rounded-lg px-3 py-1.5">
                        {order.address}
                      </p>
                    )}

                    <div className="space-y-1 text-sm text-white/90">
                      {order.items.map((item, idx) => (
                        <div key={idx} className="font-medium">
                          {item.qty}x {item.name}
                        </div>
                      ))}
                    </div>

                    {order.kitchenNote && (
                      <div className="rounded-xl bg-[#F4C462]/10 border border-[#F4C462]/40 px-3 py-2 flex items-start gap-2 text-xs text-[#F4C462]">
                        <MessageSquareText className="w-4 h-4 shrink-0 mt-0.5" />
                        <span className="font-semibold">{order.kitchenNote}</span>
                      </div>
                    )}

                    {isWaitingPay && (
                      <div className="rounded-xl bg-[#08080A] border border-[#FF5500]/40 p-3 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#FF5500]">
                            {order.paymentStatus === 'confirmar'
                              ? t('clientPaidAlert')
                              : t('waitingPayment')}
                          </span>
                          <span className="flex items-center gap-1 text-white/60">
                            <Clock className="w-3.5 h-3.5" />
                            {t('timeLabel')}:
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5">
                          {[20, 30, 45].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() =>
                                setSelectedTimeByOrder((prev) => ({ ...prev, [order.id]: m }))
                              }
                              className={`min-h-[38px] rounded-lg text-xs font-bold border ${
                                chosenTime === m
                                  ? 'bg-[#0EA5E9] border-[#0EA5E9] text-white'
                                  : 'bg-[#121318] border-white/10 text-white/70'
                              }`}
                            >
                              {m}m
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleConfirmPayment(order)}
                          className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-4 h-4" />
                          {t('confirmPaid')}
                        </button>
                      </div>
                    )}

                    {chatByOrder[order.id]?.lastText && (
                      <div className="rounded-xl bg-[#0EA5E9]/10 border border-[#0EA5E9]/25 px-3 py-1.5 flex items-center gap-2 text-xs text-white/80">
                        <MessageCircle className="w-3.5 h-3.5 text-[#0EA5E9] shrink-0" />
                        <span className="truncate">{chatByOrder[order.id].lastText}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setChatOrder(order)}
                        className="min-h-[42px] px-3.5 rounded-xl bg-[#0EA5E9]/15 hover:bg-[#0EA5E9]/25 text-[#0EA5E9] text-xs font-bold flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>
                          {t('chat')}
                          {chatByOrder[order.id]?.count
                            ? ` (${chatByOrder[order.id].count})`
                            : ''}
                        </span>
                      </button>

                      {order.status === 'pronto' && order.type === 'entrega' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc(doc(db, 'orders', order.id), { status: 'a_caminho' })
                          }
                          className="min-h-[42px] px-3.5 rounded-xl bg-[#0EA5E9] text-white text-xs font-bold"
                        >
                          {t('onTheWay')}
                        </button>
                      )}

                      {(order.status === 'pronto' || order.status === 'a_caminho') && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc(doc(db, 'orders', order.id), { status: 'entregue' })
                          }
                          className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                        >
                          {t('delivered')}
                        </button>
                      )}

                      {!order.cancelRequested && (
                        <button
                          type="button"
                          onClick={() => setCancelModalOrder(order)}
                          className="min-h-[42px] px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-bold flex items-center gap-1 ml-auto"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          {t('cancel')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {chatOrder && (
        <ChatDrawer
          key={chatOrder.id}
          order={chatOrder}
          currentUser={effectiveActor}
          roleView="balcao"
          onClose={() => setChatOrder(null)}
        />
      )}

      {/* Cashier Profile Modal (device-locked name + owner approval flow) */}
      {profileOpen && !embeddedInOwner && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-[#121318] border border-white/15 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#0EA5E9]/15 border border-[#0EA5E9]/40 flex items-center justify-center">
                  <UserCircle2 className="w-5 h-5 text-[#0EA5E9]" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    {t('counterProfile')}
                  </h3>
                  <p className="text-[11px] text-white/50 truncate">{currentUser.email}</p>
                </div>
              </div>
              {savedCashierName && (
                <button
                  type="button"
                  onClick={() => setProfileOpen(false)}
                  className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {!savedCashierName ? (
              <form onSubmit={handleSaveInitialProfileName} className="space-y-3">
                <p className="text-xs text-white/70">{t('enterYourName')}</p>
                <input
                  type="text"
                  required
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  placeholder={t('yourName')}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#08080A] border border-white/15 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF5500]"
                />
                <p className="text-[11px] text-[#F4C462] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  {t('nameLockedDesc')}
                </p>
                <button
                  type="submit"
                  className="w-full min-h-[48px] rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white font-bold text-sm"
                >
                  {t('saveProfileName')}
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                {/* Locked Name Display */}
                <div className="rounded-2xl bg-[#08080A] border border-white/10 p-4 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-white/50">
                    <span>{t('nameLockedHint')}</span>
                    <Lock className="w-3.5 h-3.5 text-[#F4C462]" />
                  </div>
                  <p className="font-display text-lg font-extrabold text-white">
                    {savedCashierName}
                  </p>
                  <p className="text-[11px] text-white/45">{t('nameLockedDesc')}</p>
                </div>

                {/* Request Name Change Flow */}
                {pendingNameRequest ? (
                  <div className="rounded-2xl bg-[#F4C462]/10 border border-[#F4C462]/40 p-4 space-y-1.5 text-xs">
                    <p className="font-bold text-[#F4C462] flex items-center gap-1.5">
                      <Clock className="w-4 h-4 shrink-0" />
                      {t('pendingApproval')}
                    </p>
                    <p className="text-white/85 font-semibold">
                      {pendingNameRequest.currentName} → {pendingNameRequest.requestedName}
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSendNameChangeRequest} className="space-y-3 pt-1">
                    {latestRejectedRequest && (
                      <p className="text-xs font-semibold text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
                        {t('nameChangeRejected')}: {latestRejectedRequest.requestedName}
                      </p>
                    )}
                    <h4 className="text-xs font-bold text-white/80">{t('requestNameChange')}</h4>
                    <input
                      type="text"
                      required
                      value={requestedNewName}
                      onChange={(e) => setRequestedNewName(e.target.value)}
                      placeholder={t('newNamePlaceholder')}
                      className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/15 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#0EA5E9]"
                    />
                    <input
                      type="text"
                      value={requestedReason}
                      onChange={(e) => setRequestedReason(e.target.value)}
                      placeholder={t('reasonPlaceholder')}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#0EA5E9]"
                    />
                    <button
                      type="submit"
                      disabled={!requestedNewName.trim() || requestSubmitting}
                      className="w-full min-h-[46px] rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2"
                    >
                      <Send className="w-4 h-4" />
                      {requestSubmitting ? t('sending') : t('sendRequest')}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {cancelModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#121318] border border-white/10 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white">
              {t('requestCancel')} {cancelModalOrder.orderNumber}
            </h3>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder={t('reasonPlaceholder')}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white focus:outline-none focus:border-[#FF5500]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setCancelModalOrder(null);
                  setCancelReason('');
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-white/5 text-white text-sm font-semibold"
              >
                {t('back')}
              </button>
              <button
                type="button"
                disabled={!cancelReason.trim()}
                onClick={handleRequestCancel}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 disabled:opacity-40 text-white text-sm font-bold"
              >
                {t('sendToOwner')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
