import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  LogOut,
  Flame,
  Check,
  Clock,
  MessageSquareText,
  MessageCircle,
  PhoneCall,
  UserCircle2,
  Lock,
  Plus,
  Minus,
  Trash2,
  Send,
  X,
  ChefHat,
  Utensils,
  ShoppingBag,
  Truck,
  Bell,
} from 'lucide-react';
import {
  acceptKitchenOrderTransaction,
  collection,
  createNameChangeRequest,
  createOrderTransaction,
  db,
  getFriendlyErrorMessage,
  logAudit,
  markKitchenOrderReady,
  markNameChangeApplied,
  onSnapshot,
  query,
  where,
} from '../lib/backend';
import { LangSwitchButton, useLang } from '../lib/i18n';
import {
  getAudioUnlockedState,
  playChatPing,
  playLoudOrderAlert,
  sendSystemMessageNotification,
  sendSystemOrderNotification,
  unlockAudioEngine,
} from '../lib/sound';
import {
  NameChangeRequest,
  Order,
  OrderItem,
  OrderType,
  Product,
  RestaurantSettings,
  UserProfile,
} from '../types';
import { ChatDrawer } from './ChatDrawer';
import { BroadcastBanner } from './BroadcastBanner';

interface KitchenViewProps {
  settings: RestaurantSettings;
  products?: Product[];
  currentUser: UserProfile;
  onLogout: () => void;
  embeddedInOwner?: boolean;
}

const KITCHEN_DEVICE_ID_KEY = 'ppt_kitchen_device_id';
const KITCHEN_PROFILE_NAME_KEY = 'ppt_kitchen_profile_name';
const SHARED_KITCHEN_EMAIL = 'cozinha12@gmail.com';

function getOrCreateKitchenDeviceId(): string {
  if (typeof window === 'undefined') return 'kdev_ssr';
  try {
    let id = localStorage.getItem(KITCHEN_DEVICE_ID_KEY);
    if (!id) {
      id = `kdev_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      localStorage.setItem(KITCHEN_DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'kdev_local';
  }
}

function readSavedKitchenName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(KITCHEN_PROFILE_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function KitchenView({
  settings,
  products = [],
  currentUser,
  onLogout,
  embeddedInOwner = false,
}: KitchenViewProps) {
  const { t } = useLang();
  const isSharedAccount = currentUser.email?.trim().toLowerCase() === SHARED_KITCHEN_EMAIL;

  const [orders, setOrders] = useState<Order[]>([]);
  const [cashierUsers, setCashierUsers] = useState<UserProfile[]>([]);
  const [teamChatByOrder, setTeamChatByOrder] = useState<
    Record<string, { count: number; lastText: string; lastSender: string; lastFrom: string }>
  >({});
  const [soundReady, setSoundReady] = useState(getAudioUnlockedState());
  const [alertFlash, setAlertFlash] = useState(false);
  const [liveToast, setLiveToast] = useState<{ text: string; orderId?: string; isChat?: boolean } | null>(
    null
  );
  const [actionError, setActionError] = useState('');
  const [nowTick, setNowTick] = useState(Date.now());
  const [reconnectTick, setReconnectTick] = useState(0);
  const [chatOrder, setChatOrder] = useState<Order | null>(null);

  // Cook device profile state (used when on shared cozinha12@gmail.com account)
  const [deviceId] = useState<string>(() => getOrCreateKitchenDeviceId());
  const [savedCookName, setSavedCookName] = useState<string>(() => readSavedKitchenName());
  const [profileOpen, setProfileOpen] = useState<boolean>(
    () => !embeddedInOwner && isSharedAccount && !readSavedKitchenName()
  );
  const [nameDraft, setNameDraft] = useState('');
  const [requestedNewName, setRequestedNewName] = useState('');
  const [requestedReason, setRequestedReason] = useState('');
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [deviceRequests, setDeviceRequests] = useState<NameChangeRequest[]>([]);
  const [profileBanner, setProfileBanner] = useState('');

  // Phone order modal state
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [callerName, setCallerName] = useState('');
  const [phoneOrderType, setPhoneOrderType] = useState<OrderType>('mesa');
  const [phoneTableName, setPhoneTableName] = useState('');
  const [phoneItems, setPhoneItems] = useState<OrderItem[]>([]);
  const [customItemText, setCustomItemText] = useState('');
  const [phoneNote, setPhoneNote] = useState('');
  const [phoneSaving, setPhoneSaving] = useState(false);
  const [phoneError, setPhoneError] = useState('');

  const knownIdsRef = useRef<Set<string>>(new Set());
  const firstRef = useRef(true);
  const knownChatCountsRef = useRef<Record<string, number>>({});
  const firstChatRef = useRef(true);
  const topOrdersRef = useRef<HTMLDivElement>(null);

  const effectiveCookName =
    !embeddedInOwner && isSharedAccount && savedCookName ? savedCookName : currentUser.name;
  const effectiveActorKey = isSharedAccount ? deviceId : currentUser.uid;
  const effectiveActor: UserProfile = useMemo(
    () => ({ ...currentUser, name: effectiveCookName }),
    [currentUser, effectiveCookName]
  );

  // Instant reconnect when phone wakes up or regains internet
  useEffect(() => {
    const bump = () => {
      if (document.visibilityState === 'visible') {
        setReconnectTick((x) => x + 1);
      }
    };
    window.addEventListener('online', bump);
    document.addEventListener('visibilitychange', bump);
    return () => {
      window.removeEventListener('online', bump);
      document.removeEventListener('visibilitychange', bump);
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Listen to cook name change requests (shared account)
  useEffect(() => {
    if (embeddedInOwner || !isSharedAccount) return;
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
          localStorage.setItem(KITCHEN_PROFILE_NAME_KEY, approvedToApply.requestedName);
        } catch {
          // ignore
        }
        setSavedCookName(approvedToApply.requestedName);
        setProfileBanner(`${t('nameChangeApproved')} (${approvedToApply.requestedName})`);
        markNameChangeApplied(approvedToApply.id).catch(() => {});
        setTimeout(() => setProfileBanner(''), 4500);
      }
    });
    return () => unsub();
  }, [deviceId, embeddedInOwner, isSharedAccount, t, reconnectTick]);

  // Listen to live paid orders & internal team chats & cashier users
  useEffect(() => {
    const q = query(collection(db, 'orders'), where('paymentStatus', '==', 'pago'));
    const unsubOrders = onSnapshot(q, (snap) => {
      const all: Order[] = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, 'id'>),
        }))
        .filter((o) => o.status === 'recebido' || o.status === 'a_preparar' || o.status === 'pronto')
        .sort((a, b) => {
          if (a.status === 'recebido' && b.status !== 'recebido') return -1;
          if (b.status === 'recebido' && a.status !== 'recebido') return 1;
          return b.createdAt - a.createdAt;
        });

      if (firstRef.current) {
        all.forEach((o) => knownIdsRef.current.add(o.id));
        firstRef.current = false;
      } else {
        const fresh = all.filter((o) => !knownIdsRef.current.has(o.id));
        all.forEach((o) => knownIdsRef.current.add(o.id));
        if (fresh.length > 0) {
          playLoudOrderAlert();
          setAlertFlash(true);
          setTimeout(() => setAlertFlash(false), 950);
          setLiveToast({
            text: `${t('newOrderAlert')} ${fresh[0].orderNumber}${fresh[0].createdBy ? ` · ${fresh[0].createdBy}` : ''}`,
            orderId: fresh[0].id,
          });
          sendSystemOrderNotification(
            fresh[0].orderNumber,
            fresh[0].items.map((i) => `${i.qty}x ${i.name}`).join(', ')
          );
        }
      }

      setOrders(all);
    });

    const unsubChats = onSnapshot(collection(db, 'chats'), (snap) => {
      const map: Record<string, { count: number; lastText: string; lastSender: string; lastFrom: string }> =
        {};
      let freshMsgInfo: { orderId: string; text: string; sender: string } | null = null;

      snap.docs.forEach((d) => {
        const data = d.data() as {
          orderId?: string;
          teamMessages?: Array<{ text: string; senderName: string; from: string }>;
        };
        const oId = data.orderId || d.id;
        const tMsgs = data.teamMessages || [];
        if (tMsgs.length > 0) {
          const last = tMsgs[tMsgs.length - 1];
          map[oId] = {
            count: tMsgs.length,
            lastText: last.text,
            lastSender: last.senderName,
            lastFrom: last.from,
          };
          const prevCount = knownChatCountsRef.current[oId] || 0;
          if (!firstChatRef.current && tMsgs.length > prevCount && last.from !== 'cozinha') {
            freshMsgInfo = { orderId: oId, text: last.text, sender: last.senderName };
          }
          knownChatCountsRef.current[oId] = tMsgs.length;
        }
      });

      if (firstChatRef.current) {
        firstChatRef.current = false;
      } else if (freshMsgInfo) {
        playChatPing();
        const info = freshMsgInfo as { orderId: string; text: string; sender: string };
        setLiveToast({
          text: `${t('newMsgAlert')} ${info.sender}: ${info.text}`,
          orderId: info.orderId,
          isChat: true,
        });
        sendSystemMessageNotification(info.sender, info.text);
      }

      setTeamChatByOrder(map);
    });

    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      const list = snap.docs
        .map((d) => d.data() as UserProfile)
        .filter((u) => u.active && u.role === 'balcao');
      setCashierUsers(list);
    });

    return () => {
      unsubOrders();
      unsubChats();
      unsubUsers();
    };
  }, [reconnectTick, t]);

  const pendingNameRequest = useMemo(
    () => deviceRequests.find((r) => r.status === 'pendente') || null,
    [deviceRequests]
  );
  const latestRejectedRequest = useMemo(() => {
    const first = deviceRequests[0];
    return first && first.status === 'recusado' ? first : null;
  }, [deviceRequests]);

  const handleSaveInitialCookName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    try {
      localStorage.setItem(KITCHEN_PROFILE_NAME_KEY, trimmed);
    } catch {
      // ignore
    }
    setSavedCookName(trimmed);
    setNameDraft('');
    setProfileBanner(t('saved'));
    setTimeout(() => setProfileBanner(''), 2500);
    setProfileOpen(false);
  };

  const handleSendNameChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextName = requestedNewName.trim();
    if (!nextName || !savedCookName || pendingNameRequest || requestSubmitting) return;
    setRequestSubmitting(true);
    try {
      await createNameChangeRequest({
        deviceId,
        userId: currentUser.uid,
        email: currentUser.email,
        role: 'cozinha',
        currentName: savedCookName,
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

  const handleEnableSound = async () => {
    const ok = await unlockAudioEngine();
    setSoundReady(ok);
  };

  const handleAcceptOrder = async (order: Order) => {
    setActionError('');
    try {
      await acceptKitchenOrderTransaction(order.id, effectiveActor, effectiveActorKey);
    } catch (err: unknown) {
      setActionError(getFriendlyErrorMessage(err));
      setTimeout(() => setActionError(''), 3500);
    }
  };

  const handleReadyOrder = async (order: Order) => {
    setActionError('');
    try {
      await markKitchenOrderReady(order, effectiveActor);
    } catch (err: unknown) {
      setActionError(getFriendlyErrorMessage(err));
      setTimeout(() => setActionError(''), 3500);
    }
  };

  const addProductToPhoneOrder = (p: Product) => {
    setPhoneItems((prev) => {
      const idx = prev.findIndex((x) => x.productId === p.id);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x));
      }
      return [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          price: p.price,
          qty: 1,
          photoUrl: p.photoUrl,
          section: p.section,
        },
      ];
    });
  };

  const addCustomItemToPhoneOrder = () => {
    const trimmed = customItemText.trim();
    if (!trimmed) return;
    setPhoneItems((prev) => [
      ...prev,
      {
        productId: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: trimmed,
        price: 0,
        qty: 1,
        section: 'comida',
      },
    ]);
    setCustomItemText('');
  };

  const updatePhoneItemQty = (index: number, delta: number) => {
    setPhoneItems((prev) =>
      prev
        .map((item, i) => (i === index ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0)
    );
  };

  const handleSubmitPhoneOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const caller = callerName.trim();
    if (!caller || phoneItems.length === 0 || phoneSaving) {
      setPhoneError(!caller ? t('callerPlaceholder') : t('noProducts'));
      return;
    }
    setPhoneSaving(true);
    setPhoneError('');
    try {
      const total = phoneItems.reduce((sum, i) => sum + i.price * i.qty, 0);
      const created = await createOrderTransaction({
        items: phoneItems,
        subtotal: total,
        deliveryFee: 0,
        total,
        paymentMethod: 'Dinheiro',
        paymentStatus: 'pago',
        status: 'recebido',
        type: phoneOrderType,
        customerId: currentUser.uid,
        customerName:
          phoneTableName.trim() ||
          `${t('viaPhone')} · ${caller}`,
        customerPhone: '',
        kitchenNote: phoneNote.trim(),
        createdBy: caller,
        createdByRole: 'balcao',
        receivedBy: caller,
        receivedById: `phone_${caller.toLowerCase()}`,
        isPhoneOrder: true,
        recordedByKitchenName: effectiveCookName,
        deductStockImmediately: false,
      });

      await logAudit(
        'Pedido Telefone (Cozinha)',
        effectiveActor,
        `${created.orderNumber} · Ligou: ${caller} · ${phoneItems.map((i) => `${i.qty}x ${i.name}`).join(', ')}`,
        created.id
      );

      setCallerName('');
      setPhoneTableName('');
      setPhoneItems([]);
      setCustomItemText('');
      setPhoneNote('');
      setPhoneModalOpen(false);
    } catch (err: unknown) {
      setPhoneError(getFriendlyErrorMessage(err));
    } finally {
      setPhoneSaving(false);
    }
  };

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);
  const newCount = orders.filter((o) => o.status === 'recebido').length;
  const knownCashierNames = useMemo(() => {
    const names = new Set<string>();
    cashierUsers.forEach((u) => {
      if (u.name && u.name.trim() && u.name.toLowerCase() !== 'balcão') {
        names.add(u.name.trim());
      }
    });
    orders.forEach((o) => {
      if (o.createdByRole === 'balcao' && o.createdBy && o.createdBy.toLowerCase() !== 'balcão') {
        names.add(o.createdBy.trim());
      }
      if (o.receivedBy && o.receivedBy.toLowerCase() !== 'balcão') {
        names.add(o.receivedBy.trim());
      }
    });
    return Array.from(names).slice(0, 8);
  }, [cashierUsers, orders]);

  return (
    <div
      className={`min-h-screen bg-[#050507] text-[#F5F5F0] relative ${
        alertFlash ? 'animate-screen-shake' : ''
      }`}
    >
      {alertFlash && (
        <div className="fixed inset-0 z-50 pointer-events-none bg-[#FF5500] animate-alert-flash" />
      )}

      {!embeddedInOwner && (
        <header className="sticky top-0 z-30 bg-[#0E0F14]/95 backdrop-blur-md border-b border-white/10 px-2 sm:px-4 py-1.5 sm:py-0 sm:h-16">
          <div className="max-w-[1600px] mx-auto h-full flex items-center justify-between gap-1.5 sm:gap-3">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink">
              <Flame className="w-5 h-5 sm:w-6 sm:h-6 text-[#FF5500] shrink-0" />
              <span className="font-display text-sm sm:text-lg font-extrabold text-white truncate hidden sm:inline">
                {t('kitchen')}
              </span>
              {newCount > 0 && (
                <span className="min-w-[24px] h-6 sm:min-w-[32px] sm:h-9 px-1.5 sm:px-2 rounded-lg sm:rounded-xl bg-red-600 text-white font-mono-num text-xs sm:text-sm font-extrabold flex items-center justify-center shrink-0 animate-pulse">
                  {newCount}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <LangSwitchButton />

              <button
                type="button"
                onClick={() => setPhoneModalOpen(true)}
                title={t('newPhoneOrder')}
                aria-label={t('newPhoneOrder')}
                className="min-h-[34px] min-w-[34px] sm:min-h-[42px] px-2 sm:px-3 rounded-lg sm:rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
              >
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">{t('phoneOrder')}</span>
              </button>

              {isSharedAccount && (
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  title={savedCookName || t('profile')}
                  aria-label={t('profile')}
                  className={`min-h-[34px] min-w-[34px] sm:min-h-[42px] px-2 sm:px-3 rounded-lg sm:rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 border ${
                    !savedCookName
                      ? 'bg-[#F4C462] border-[#F4C462] text-[#08080A] animate-pulse'
                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-white'
                  }`}
                >
                  <UserCircle2 className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline max-w-[96px] truncate">
                    {savedCookName || t('profile')}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleEnableSound}
                title={soundReady ? t('soundOn') : t('enableSound')}
                aria-label={soundReady ? t('soundOn') : t('enableSound')}
                className={`min-h-[34px] min-w-[34px] sm:min-h-[42px] px-2 sm:px-3 rounded-lg sm:rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 ${
                  soundReady
                    ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-400'
                    : 'bg-[#FF5500] text-white animate-pulse'
                }`}
              >
                {soundReady ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                <span className="hidden lg:inline">
                  {soundReady ? t('soundOn') : t('enableSound')}
                </span>
              </button>

              <button
                type="button"
                onClick={onLogout}
                title={t('logout')}
                aria-label={t('logout')}
                className="min-h-[34px] min-w-[34px] sm:min-h-[42px] px-2 sm:px-3 rounded-lg sm:rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white/80 flex items-center justify-center gap-1.5 shrink-0"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden lg:inline">{t('logout')}</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {!embeddedInOwner && (
        <BroadcastBanner
          role="cozinha"
          actorName={effectiveCookName}
          actorId={effectiveActorKey}
        />
      )}

      {embeddedInOwner && (
        <div className="max-w-[1600px] mx-auto px-3 sm:px-4 pt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-bold text-white">
            {t('kitchen')} ({orders.length})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPhoneModalOpen(true)}
              className="min-h-[38px] px-3 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white font-bold text-xs flex items-center gap-1.5"
            >
              <PhoneCall className="w-4 h-4" />
              {t('phoneOrder')}
            </button>
            <button
              onClick={handleEnableSound}
              className={`min-h-[38px] px-3 rounded-xl font-bold text-xs flex items-center gap-1.5 ${
                soundReady
                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-400'
                  : 'bg-[#FF5500] text-white'
              }`}
            >
              {soundReady ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              {soundReady ? t('soundOn') : t('enableSound')}
            </button>
          </div>
        </div>
      )}

      {/* Live Sticky Incoming Order / Chat Toast */}
      {liveToast && (
        <div className="sticky top-[50px] sm:top-16 z-20 max-w-[1600px] mx-auto px-3 pt-2">
          <div className="rounded-2xl bg-[#FF5500] text-white px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-2 border border-white/25">
            <button
              type="button"
              onClick={() => {
                if (liveToast.isChat && liveToast.orderId) {
                  const target = orders.find((o) => o.id === liveToast.orderId);
                  if (target) setChatOrder(target);
                } else {
                  topOrdersRef.current?.scrollIntoView({ behavior: 'smooth' });
                }
                setLiveToast(null);
              }}
              className="flex items-center gap-2 min-w-0 text-left flex-1"
            >
              <Bell className="w-4 h-4 shrink-0 animate-bounce" />
              <span className="text-xs sm:text-sm font-extrabold truncate">{liveToast.text}</span>
            </button>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              className="p-1 rounded-lg bg-black/20 hover:bg-black/30 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {profileBanner && (
        <div className="max-w-[1600px] mx-auto px-3 pt-3">
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2 text-xs font-bold text-emerald-300 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{profileBanner}</span>
          </div>
        </div>
      )}

      {actionError && (
        <div className="max-w-[1600px] mx-auto px-3 pt-3">
          <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2 text-xs font-bold text-red-300">
            {actionError}
          </div>
        </div>
      )}

      {/* Active Cook Identity Strip */}
      <div ref={topOrdersRef} className="max-w-[1600px] mx-auto px-3 sm:px-6 pt-3 flex items-center justify-between gap-2 text-xs text-white/60">
        <span className="flex items-center gap-1.5 font-semibold truncate">
          <ChefHat className="w-4 h-4 text-[#FF5500] shrink-0" />
          <span className="truncate">
            {t('cookLabel')}: <strong className="text-white">{effectiveCookName}</strong>
          </span>
        </span>
        <span className="font-mono-num shrink-0">{orders.length} {t('orders').toLowerCase()}</span>
      </div>

      <main className="max-w-[1600px] mx-auto p-3 sm:p-6">
        {orders.length === 0 ? (
          <div className="rounded-3xl bg-[#0E0F14] border border-white/10 py-20 px-4 text-center space-y-4">
            <Flame className="w-14 h-14 text-white/15 mx-auto" />
            <p className="font-display text-xl sm:text-2xl font-bold text-white/40">
              {t('noKitchenOrders')}
            </p>
            <button
              type="button"
              onClick={() => setPhoneModalOpen(true)}
              className="inline-flex min-h-[46px] px-5 rounded-2xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white font-bold text-sm items-center gap-2"
            >
              <PhoneCall className="w-4 h-4" />
              {t('newPhoneOrder')}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
            {orders.map((order) => {
              const elapsedMs = Math.max(0, nowTick - order.createdAt);
              const elapsedMins = Math.floor(elapsedMs / 60000);
              const elapsedSecs = Math.floor((elapsedMs % 60000) / 1000);
              const timerStr = `${String(elapsedMins).padStart(2, '0')}:${String(elapsedSecs).padStart(2, '0')}`;
              const isOver40 = elapsedMins >= 40 && order.status !== 'pronto';
              const teamChat = teamChatByOrder[order.id];

              return (
                <div
                  key={order.id}
                  className={`rounded-3xl border-2 p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5 transition-colors ${
                    isOver40
                      ? 'bg-[#2A0B0B] border-red-500 animate-kitchen-urgent'
                      : order.status === 'recebido'
                        ? 'bg-[#17120C] border-[#FF5500]'
                        : order.status === 'a_preparar'
                          ? 'bg-[#0C1520] border-[#0EA5E9]'
                          : 'bg-[#0B1B13] border-emerald-500'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-num text-3xl sm:text-4xl font-extrabold text-[#F4C462] tracking-tight">
                          {order.orderNumber}
                        </span>
                        {order.isPhoneOrder && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#0EA5E9]/20 border border-[#0EA5E9]/50 text-[#0EA5E9] text-[10px] font-extrabold uppercase flex items-center gap-1 shrink-0">
                            <PhoneCall className="w-3 h-3" />
                            {t('viaPhone')}
                          </span>
                        )}
                      </div>
                      <span
                        className={`font-mono-num text-lg sm:text-xl font-bold flex items-center gap-1 shrink-0 ${
                          isOver40 ? 'text-red-400' : 'text-white/75'
                        }`}
                      >
                        <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
                        {timerStr}
                      </span>
                    </div>

                    {/* Staff & Order Origin Badges */}
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                      <span className="px-2 py-0.5 rounded-lg bg-white/10 text-white/85 uppercase tracking-wide">
                        {order.type === 'mesa'
                          ? `${t('table')} · ${order.customerName}`
                          : order.type === 'levar'
                            ? t('pickup')
                            : t('delivery')}
                      </span>

                      {order.isPhoneOrder ? (
                        <>
                          <span className="px-2 py-0.5 rounded-lg bg-[#0EA5E9]/15 text-[#0EA5E9]">
                            {t('calledBy')}: {order.createdBy}
                          </span>
                          {order.recordedByKitchenName && (
                            <span className="px-2 py-0.5 rounded-lg bg-white/5 text-white/70">
                              {t('recordedBy')}: {order.recordedByKitchenName}
                            </span>
                          )}
                        </>
                      ) : order.createdByRole !== 'cliente' && order.createdBy ? (
                        <span className="px-2 py-0.5 rounded-lg bg-[#0EA5E9]/15 text-[#0EA5E9]">
                          {t('cashierLabel')}: {order.createdBy}
                        </span>
                      ) : order.receivedBy ? (
                        <span className="px-2 py-0.5 rounded-lg bg-[#0EA5E9]/15 text-[#0EA5E9]">
                          {t('receivedBy')}: {order.receivedBy}
                        </span>
                      ) : null}

                      {order.kitchenAcceptedBy && (
                        <span className="px-2 py-0.5 rounded-lg bg-[#F4C462]/15 text-[#F4C462] flex items-center gap-1">
                          <ChefHat className="w-3.5 h-3.5" />
                          {t('cookAcceptedBy')}: {order.kitchenAcceptedBy}
                        </span>
                      )}
                    </div>

                    {/* Order Items */}
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      {order.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="font-display text-xl sm:text-2xl font-extrabold text-white leading-tight break-words"
                        >
                          <span className="text-[#FF5500] font-mono-num mr-2">{item.qty}x</span>
                          {item.name}
                        </div>
                      ))}
                    </div>

                    {/* Order Note / Additional Details */}
                    {order.kitchenNote && (
                      <div className="rounded-2xl bg-[#F4C462]/15 border-2 border-[#F4C462] p-3 flex items-start gap-2">
                        <MessageSquareText className="w-5 h-5 text-[#F4C462] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#F4C462]">
                            {t('noteForKitchen')}
                          </p>
                          <p className="font-display text-base sm:text-lg font-extrabold text-white leading-snug break-words">
                            {order.kitchenNote}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Latest Team Message Preview directly on Kitchen Ticket */}
                    {teamChat?.lastText && (
                      <button
                        type="button"
                        onClick={() => setChatOrder(order)}
                        className="w-full text-left rounded-xl bg-[#0EA5E9]/15 border border-[#0EA5E9]/40 px-3 py-2 flex items-start gap-2 text-xs hover:bg-[#0EA5E9]/25 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4 text-[#0EA5E9] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold text-[#0EA5E9]">
                            {teamChat.lastSender}
                          </p>
                          <p className="text-white font-semibold line-clamp-2 break-words">
                            {teamChat.lastText}
                          </p>
                        </div>
                      </button>
                    )}
                  </div>

                  {/* Action Controls */}
                  <div className="pt-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setChatOrder(order)}
                        className="min-h-[44px] px-3.5 rounded-xl bg-[#0EA5E9]/15 hover:bg-[#0EA5E9]/25 border border-[#0EA5E9]/35 text-[#0EA5E9] text-xs font-extrabold flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>
                          {t('teamChat')}
                          {teamChat?.count ? ` (${teamChat.count})` : ''}
                        </span>
                      </button>

                      {order.status === 'recebido' && (
                        <button
                          type="button"
                          onClick={() => handleAcceptOrder(order)}
                          className="flex-1 min-h-[54px] rounded-2xl bg-[#FF5500] hover:bg-[#E04B00] text-white font-display text-lg sm:text-xl font-extrabold active:scale-95 transition-transform"
                        >
                          {t('accept')}
                        </button>
                      )}

                      {order.status === 'a_preparar' && (
                        <button
                          type="button"
                          onClick={() => handleReadyOrder(order)}
                          className="flex-1 min-h-[54px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-display text-lg sm:text-xl font-extrabold flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                        >
                          <Check className="w-6 h-6" />
                          {t('ready')}
                        </button>
                      )}

                      {order.status === 'pronto' && (
                        <div className="flex-1 min-h-[44px] px-3 rounded-xl bg-emerald-500/20 border border-emerald-500 text-emerald-300 font-display text-sm font-extrabold flex items-center justify-center gap-1.5">
                          <Check className="w-5 h-5" />
                          <span className="truncate">
                            {order.kitchenReadyBy
                              ? `${t('readyBy')}: ${order.kitchenReadyBy}`
                              : t('ready')}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Kitchen <-> Counter Order Chat Drawer */}
      {chatOrder && (
        <ChatDrawer
          key={chatOrder.id}
          order={chatOrder}
          currentUser={effectiveActor}
          roleView="cozinha"
          initialChannel="equipa"
          onClose={() => setChatOrder(null)}
        />
      )}

      {/* Log Phone Order Modal (when cashier has no internet and calls kitchen) */}
      {phoneModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSubmitPhoneOrder}
            className="w-full sm:max-w-lg bg-[#121318] border border-white/15 rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#0EA5E9]/20 border border-[#0EA5E9]/40 flex items-center justify-center shrink-0">
                  <PhoneCall className="w-5 h-5 text-[#0EA5E9]" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-white truncate">
                    {t('newPhoneOrder')}
                  </h3>
                  <p className="text-[11px] text-white/50 truncate">
                    {t('recordedBy')}: {effectiveCookName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPhoneModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Who called? */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#F4C462] block">
                {t('callerCashier')}
              </label>
              {knownCashierNames.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {knownCashierNames.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCallerName(n)}
                      className={`h-8 px-3 rounded-lg text-xs font-bold border transition-colors ${
                        callerName === n
                          ? 'bg-[#0EA5E9] border-[#0EA5E9] text-white'
                          : 'bg-[#08080A] border-white/10 text-white/75'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              )}
              <input
                type="text"
                required
                value={callerName}
                onChange={(e) => setCallerName(e.target.value)}
                placeholder={t('callerPlaceholder')}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#08080A] border border-white/15 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#0EA5E9]"
              />
            </div>

            {/* Order Type + Table */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'mesa' as OrderType, label: t('table'), Icon: Utensils },
                { key: 'levar' as OrderType, label: t('pickup'), Icon: ShoppingBag },
                { key: 'entrega' as OrderType, label: t('delivery'), Icon: Truck },
              ].map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPhoneOrderType(key)}
                  className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1 border ${
                    phoneOrderType === key
                      ? 'bg-[#FF5500] border-[#FF5500] text-white'
                      : 'bg-[#08080A] border-white/10 text-white/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>

            <input
              type="text"
              value={phoneTableName}
              onChange={(e) => setPhoneTableName(e.target.value)}
              placeholder={t('tableOrName')}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white placeholder:text-white/35"
            />

            {/* Quick pick products */}
            {activeProducts.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-white/60">{t('products')}:</p>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {activeProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToPhoneOrder(p)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#08080A] hover:bg-[#FF5500]/20 border border-white/10 text-xs font-bold text-white"
                    >
                      + {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Free-text custom item input */}
            <div className="flex gap-2">
              <input
                type="text"
                value={customItemText}
                onChange={(e) => setCustomItemText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomItemToPhoneOrder();
                  }
                }}
                placeholder={t('customItemPlaceholder')}
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#08080A] border border-white/10 text-xs text-white placeholder:text-white/35"
              />
              <button
                type="button"
                onClick={addCustomItemToPhoneOrder}
                className="min-h-[42px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-1 shrink-0"
              >
                <Plus className="w-4 h-4" />
                {t('add')}
              </button>
            </div>

            {/* Selected Items */}
            {phoneItems.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {phoneItems.map((item, idx) => (
                  <div
                    key={`${item.productId}_${idx}`}
                    className="flex items-center justify-between gap-2 bg-[#08080A] rounded-xl px-3 py-2 text-xs"
                  >
                    <span className="text-white font-semibold truncate flex-1">{item.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updatePhoneItemQty(idx, -1)}
                        className="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono-num font-bold w-5 text-center">{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => updatePhoneItemQty(idx, 1)}
                        className="w-7 h-7 rounded-lg bg-[#FF5500] flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updatePhoneItemQty(idx, -item.qty)}
                        className="w-7 h-7 rounded-lg bg-red-500/10 text-red-400 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Kitchen note */}
            <textarea
              rows={2}
              value={phoneNote}
              onChange={(e) => setPhoneNote(e.target.value)}
              placeholder={t('kitchenNotePlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-xs text-white placeholder:text-white/35 resize-none"
            />

            {phoneError && (
              <p className="text-xs font-semibold text-red-400 bg-red-500/10 rounded-xl px-3 py-2">
                {phoneError}
              </p>
            )}

            <button
              type="submit"
              disabled={phoneSaving || phoneItems.length === 0 || !callerName.trim()}
              className="w-full min-h-[50px] rounded-2xl bg-[#FF5500] hover:bg-[#E04B00] disabled:opacity-40 text-white font-display font-extrabold text-sm flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              {phoneSaving ? t('sending') : t('recordOrder')}
            </button>
          </form>
        </div>
      )}

      {/* Cook Profile Modal (device-locked for shared cozinha12@gmail.com account) */}
      {profileOpen && !embeddedInOwner && isSharedAccount && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-[#121318] border border-white/15 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#FF5500]/15 border border-[#FF5500]/40 flex items-center justify-center">
                  <ChefHat className="w-5 h-5 text-[#FF5500]" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    {t('kitchenProfile')}
                  </h3>
                  <p className="text-[11px] text-white/50 truncate">{currentUser.email}</p>
                </div>
              </div>
              {savedCookName && (
                <button
                  type="button"
                  onClick={() => setProfileOpen(false)}
                  className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {!savedCookName ? (
              <form onSubmit={handleSaveInitialCookName} className="space-y-3">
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
                <div className="rounded-2xl bg-[#08080A] border border-white/10 p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-white/50">
                    <span>{t('nameLockedHint')}</span>
                    <Lock className="w-3.5 h-3.5 text-[#F4C462]" />
                  </div>
                  <p className="font-display text-lg font-extrabold text-white">{savedCookName}</p>
                  <p className="text-[11px] text-white/45">{t('nameLockedDesc')}</p>
                </div>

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
                  <form onSubmit={handleSendNameChangeRequest} className="space-y-3">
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
                      className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/15 text-sm text-white"
                    />
                    <input
                      type="text"
                      value={requestedReason}
                      onChange={(e) => setRequestedReason(e.target.value)}
                      placeholder={t('reasonPlaceholder')}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-xs text-white"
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
    </div>
  );
}
