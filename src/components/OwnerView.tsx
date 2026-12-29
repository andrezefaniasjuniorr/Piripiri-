import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  RotateCcw,
  UserCheck,
  MessageSquareText,
  Megaphone,
  PhoneCall,
  ChefHat,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  addDoc,
  adjustChickenParts,
  approveOrderCancellation,
  collection,
  createStaffAccount,
  db,
  deleteDoc,
  doc,
  formatMT,
  formatTime,
  getFriendlyErrorMessage,
  limit,
  logAudit,
  onSnapshot,
  orderBy,
  query,
  sendBroadcastMessage,
  setDoc,
  setMorningChickens,
  updateDoc,
  approveNameChangeRequest,
  rejectNameChangeRequest,
} from '../lib/backend';
import { getFoodSlotLabel, LangSwitchButton, useLang } from '../lib/i18n';
import { getFoodSlotOrder, getProductSection } from '../lib/chickenRules';
import { compressAndUploadImage } from '../lib/media';
import {
  getNotificationPermissionState,
  playChatPing,
  playLoudOrderAlert,
  sendSystemBackgroundNotification,
  sendSystemMessageNotification,
  sendSystemOrderNotification,
  unlockAudioEngine,
} from '../lib/sound';
import {
  AuditLog,
  BroadcastMessage,
  BroadcastTarget,
  Category,
  ChickenCut,
  ChickenStock,
  ComboItem,
  DailyClose,
  DeliveryZone,
  FoodSlot,
  Order,
  PaymentMethod,
  Product,
  ProductSection,
  RestaurantSettings,
  UserProfile,
  NameChangeRequest,
} from '../types';
import { BrandLogo, ProductImage } from './BrandVisuals';
import { CounterView } from './CounterView';
import { KitchenView } from './KitchenView';
import { ChatDrawer } from './ChatDrawer';
import { ResetDataModal } from './ResetDataModal';

interface OwnerViewProps {
  settings: RestaurantSettings;
  chickenStock: ChickenStock;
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
  chickenStock,
  products,
  currentUser,
  onLogout,
}: OwnerViewProps) {
  const { t, lang } = useLang();
  const [tab, setTab] = useState<OwnerTab>('produtos');
  const tabRef = useRef<OwnerTab>('produtos');
  const [soundReady, setSoundReady] = useState(() => getNotificationPermissionState() === 'granted');
  const firstOrderRef = useRef(true);
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const knownCancelIdsRef = useRef<Set<string>>(new Set());
  const firstNameReqRef = useRef(true);
  const knownNameReqIdsRef = useRef<Set<string>>(new Set());
  const firstChatRef = useRef(true);
  const knownChatCountsRef = useRef<Map<string, { c: number; t: number }>>(new Map());
  const orderNumByIdRef = useRef<Map<string, string>>(new Map());

  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [dailyCloses, setDailyCloses] = useState<DailyClose[]>([]);
  const [nameRequests, setNameRequests] = useState<NameChangeRequest[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastMessage[]>([]);
  const [broadcastModalOpen, setBroadcastModalOpen] = useState(false);
  const [broadcastTarget, setBroadcastTarget] = useState<BroadcastTarget>('equipa');
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastSending, setBroadcastSending] = useState(false);
  const [reconnectTick, setReconnectTick] = useState(0);
  const [chatByOrder, setChatByOrder] = useState<
    Record<
      string,
      {
        clientCount: number;
        clientLastText: string;
        teamCount: number;
        teamLastText: string;
        teamLastSender: string;
      }
    >
  >({});
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [chatOrder, setChatOrder] = useState<Order | null>(null);
  const [chatInitialChannel, setChatInitialChannel] = useState<'cliente' | 'equipa'>('equipa');

  // Chicken morning stock form
  const [morningChickensInput, setMorningChickensInput] = useState(
    String(chickenStock.chickensToday || 20)
  );
  const [peitosDraft, setPeitosDraft] = useState(String(chickenStock.peitosLeft || 0));
  const [coxasDraft, setCoxasDraft] = useState(String(chickenStock.coxasLeft || 0));
  const [chickenSaved, setChickenSaved] = useState(false);

  // Product / Food slot / Drink / Combo modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodSection, setProdSection] = useState<ProductSection>('comida');
  const [prodFoodSlot, setProdFoodSlot] = useState<FoodSlot | undefined>('1_peca');
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodStock, setProdStock] = useState('50');
  const [prodPhotoUrl, setProdPhotoUrl] = useState('');
  const [prodComboItems, setProdComboItems] = useState<ComboItem[]>([]);
  const [comboIncludeCut, setComboIncludeCut] = useState<ChickenCut | ''>('completo');
  const [prodUploading, setProdUploading] = useState(false);
  const [prodSaving, setProdSaving] = useState(false);

  // Drink stock quick edit buffer
  const [stockDrafts, setStockDrafts] = useState<Record<string, number>>({});
  const [stockSavedMsg, setStockSavedMsg] = useState(false);

  // Staff creation
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPass, setStaffPass] = useState('');
  const [staffRole, setStaffRole] = useState<'balcao' | 'cozinha'>('balcao');
  const [staffError, setStaffError] = useState('');
  const [staffLoading, setStaffLoading] = useState(false);

  // Settings form
  const [cfg, setCfg] = useState<RestaurantSettings>(settings);
  const [newZoneName, setNewZoneName] = useState('');
  const [newZonePrice, setNewZonePrice] = useState('');
  const [cfgUploading, setCfgUploading] = useState<'logo' | 'cover' | null>(null);
  const [cfgSaved, setCfgSaved] = useState(false);

  // Owner direct cancel modal
  const [cancelOrderTarget, setCancelOrderTarget] = useState<Order | null>(null);
  const [cancelReasonText, setCancelReasonText] = useState('');

  useEffect(() => {
    setCfg(settings);
  }, [settings]);

  useEffect(() => {
    setPeitosDraft(String(chickenStock.peitosLeft));
    setCoxasDraft(String(chickenStock.coxasLeft));
  }, [chickenStock.peitosLeft, chickenStock.coxasLeft]);

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  const handleEnableAlerts = async () => {
    const ok = await unlockAudioEngine();
    setSoundReady(ok || getNotificationPermissionState() === 'granted');
  };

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
    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(250)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }));
        const numMap = new Map<string, string>();
        list.forEach((o) => numMap.set(o.id, o.orderNumber));
        orderNumByIdRef.current = numMap;

        if (firstOrderRef.current) {
          list.forEach((o) => {
            knownOrderIdsRef.current.add(o.id);
            if (o.cancelRequested) {
              knownCancelIdsRef.current.add(o.id);
            }
          });
          firstOrderRef.current = false;
        } else {
          const freshOrders = list.filter((o) => !knownOrderIdsRef.current.has(o.id));
          freshOrders.forEach((o) => knownOrderIdsRef.current.add(o.id));
          if (freshOrders.length > 0 && tabRef.current !== 'balcao' && tabRef.current !== 'cozinha') {
            playLoudOrderAlert();
            const o = freshOrders[0];
            sendSystemOrderNotification(o.orderNumber, `${o.customerName || o.createdBy || ''} · ${formatMT(o.total)}`);
          }

          const freshCancels = list.filter(
            (o) => Boolean(o.cancelRequested) && !knownCancelIdsRef.current.has(o.id)
          );
          freshCancels.forEach((o) => knownCancelIdsRef.current.add(o.id));
          if (freshCancels.length > 0) {
            playLoudOrderAlert();
            const o = freshCancels[0];
            sendSystemBackgroundNotification({
              title: `Pedido de Anulação · ${o.orderNumber}`,
              body: o.cancelRequestReason || o.cancelRequestBy || '',
              tag: `cancel-${o.id}-${Date.now()}`,
              urgent: true,
            });
          }
        }
        setOrders(list);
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
        setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) })));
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

    const unsubNameReqs = onSnapshot(
      query(collection(db, 'nameChangeRequests'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NameChangeRequest, 'id'>) }));
        if (firstNameReqRef.current) {
          list.forEach((r) => knownNameReqIdsRef.current.add(r.id));
          firstNameReqRef.current = false;
        } else {
          const freshReqs = list.filter((r) => r.status === 'pendente' && !knownNameReqIdsRef.current.has(r.id));
          freshReqs.forEach((r) => knownNameReqIdsRef.current.add(r.id));
          if (freshReqs.length > 0) {
            playChatPing();
            const r = freshReqs[0];
            sendSystemBackgroundNotification({
              title: 'Pedido de Troca de Nome',
              body: `${r.currentName} → ${r.requestedName}`,
              tag: `namereq-${r.id}`,
              urgent: false,
            });
          }
        }
        setNameRequests(list);
      }
    );

    const unsubBroadcasts = onSnapshot(
      query(collection(db, 'broadcasts'), orderBy('createdAt', 'desc'), limit(20)),
      (snap) => {
        setBroadcasts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BroadcastMessage, 'id'>) }))
        );
      }
    );

    const unsubChats = onSnapshot(collection(db, 'chats'), (snap) => {
      const map: Record<
        string,
        {
          clientCount: number;
          clientLastText: string;
          teamCount: number;
          teamLastText: string;
          teamLastSender: string;
        }
      > = {};
      let freshChatAlert: { sender: string; text: string; orderNumber?: string } | null = null;
      snap.docs.forEach((d) => {
        const data = d.data() as {
          orderId?: string;
          messages?: Array<{ text: string; from: string }>;
          teamMessages?: Array<{ text: string; from: string; senderName?: string; senderId?: string }>;
        };
        const oid = data.orderId || d.id;
        const cMsgs = data.messages || [];
        const tMsgs = data.teamMessages || [];
        const prev = knownChatCountsRef.current.get(oid) || { c: 0, t: 0 };

        if (!firstChatRef.current && tabRef.current !== 'balcao' && tabRef.current !== 'cozinha') {
          if (cMsgs.length > prev.c) {
            const last = cMsgs[cMsgs.length - 1];
            if (last.from === 'cliente') {
              freshChatAlert = {
                sender: 'Cliente',
                text: last.text,
                orderNumber: orderNumByIdRef.current.get(oid),
              };
            }
          }
          if (tMsgs.length > prev.t) {
            const last = tMsgs[tMsgs.length - 1];
            if (last.senderId !== currentUser.uid) {
              freshChatAlert = {
                sender: last.senderName || last.from,
                text: last.text,
                orderNumber: orderNumByIdRef.current.get(oid),
              };
            }
          }
        }
        knownChatCountsRef.current.set(oid, { c: cMsgs.length, t: tMsgs.length });

        if (cMsgs.length > 0 || tMsgs.length > 0) {
          map[oid] = {
            clientCount: cMsgs.length,
            clientLastText: cMsgs.length > 0 ? cMsgs[cMsgs.length - 1].text : '',
            teamCount: tMsgs.length,
            teamLastText: tMsgs.length > 0 ? tMsgs[tMsgs.length - 1].text : '',
            teamLastSender: tMsgs.length > 0 ? tMsgs[tMsgs.length - 1].senderName || '' : '',
          };
        }
      });
      firstChatRef.current = false;
      if (freshChatAlert) {
        playChatPing();
        const alertInfo: { sender: string; text: string; orderNumber?: string } = freshChatAlert;
        sendSystemMessageNotification(alertInfo.sender, alertInfo.text, alertInfo.orderNumber);
      }
      setChatByOrder(map);
    });

    return () => {
      unsubOrders();
      unsubUsers();
      unsubLogs();
      unsubCloses();
      unsubNameReqs();
      unsubBroadcasts();
      unsubChats();
    };
  }, [reconnectTick]);

  const foodProducts = useMemo(
    () =>
      products
        .filter((p) => getProductSection(p) === 'comida')
        .sort((a, b) => getFoodSlotOrder(a.foodSlot) - getFoodSlotOrder(b.foodSlot)),
    [products]
  );

  const extraFoodProducts = useMemo(
    () => foodProducts.filter((p) => !p.foodSlot),
    [foodProducts]
  );

  const drinkProducts = useMemo(
    () => products.filter((p) => getProductSection(p) === 'bebida'),
    [products]
  );

  const stockedProducts = useMemo(
    () => [...extraFoodProducts, ...drinkProducts],
    [extraFoodProducts, drinkProducts]
  );

  const comboProducts = useMemo(
    () => products.filter((p) => getProductSection(p) === 'combo'),
    [products]
  );

  const lowDrinkCount = useMemo(
    () => stockedProducts.filter((p) => p.stock < 5).length,
    [stockedProducts]
  );

  const chickenLowAlertCount =
    (chickenStock.peitosLeft > 0 && chickenStock.peitosLeft <= 5 ? 1 : 0) +
    (chickenStock.coxasLeft > 0 && chickenStock.coxasLeft <= 5 ? 1 : 0);

  const cancelRequestCount = useMemo(
    () => orders.filter((o) => o.cancelRequested && o.status !== 'cancelado').length,
    [orders]
  );

  const pendingNameRequests = useMemo(
    () => nameRequests.filter((r) => r.status === 'pendente'),
    [nameRequests]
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

    let counterRevenue = 0;
    let counterCount = 0;
    let onlineRevenue = 0;
    let onlineCount = 0;
    const productCounts: Record<string, { name: string; qty: number; revenue: number }> = {};
    let totalRevenue = 0;

    validOrders.forEach((o) => {
      totalRevenue += o.total;
      if (byMethod[o.paymentMethod] !== undefined) {
        byMethod[o.paymentMethod] += o.total;
      }
      if (o.createdByRole === 'cliente') {
        onlineRevenue += o.total;
        onlineCount += 1;
      } else {
        counterRevenue += o.total;
        counterCount += 1;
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
      counterRevenue,
      counterCount,
      onlineRevenue,
      onlineCount,
      byMethod,
      topProducts,
      allCancelled: orders.filter((o) => o.status === 'cancelado'),
    };
  }, [orders]);

  // Open product modal helpers
  const openFoodSlotModal = (slot: FoodSlot) => {
    const existing = foodProducts.find((p) => p.foodSlot === slot);
    if (existing) {
      openEditProduct(existing);
      return;
    }
    setEditingProdId(null);
    setProdSection('comida');
    setProdFoodSlot(slot);
    setProdName(getFoodSlotLabel(slot, t));
    setProdPrice('');
    setProdDesc('');
    setProdStock('999');
    setProdPhotoUrl('');
    setProdComboItems([]);
    setProdModalOpen(true);
  };

  const openNewFoodItemModal = () => {
    setEditingProdId(null);
    setProdSection('comida');
    setProdFoodSlot(undefined);
    setProdName('');
    setProdPrice('');
    setProdDesc('');
    setProdStock('50');
    setProdPhotoUrl('');
    setProdComboItems([]);
    setProdModalOpen(true);
  };

  const openNewDrinkModal = () => {
    setEditingProdId(null);
    setProdSection('bebida');
    setProdFoodSlot(undefined);
    setProdName('');
    setProdPrice('');
    setProdDesc('');
    setProdStock('50');
    setProdPhotoUrl('');
    setProdComboItems([]);
    setProdModalOpen(true);
  };

  const openNewComboModal = () => {
    setEditingProdId(null);
    setProdSection('combo');
    setProdFoodSlot(undefined);
    setProdName('');
    setProdPrice('');
    setProdDesc('');
    setProdStock('50');
    setProdPhotoUrl('');
    setProdComboItems([]);
    setComboIncludeCut('completo');
    setProdModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    const sec = getProductSection(p);
    setEditingProdId(p.id);
    setProdSection(sec);
    setProdFoodSlot(p.foodSlot);
    setProdName(p.name);
    setProdPrice(String(p.price));
    setProdDesc(p.description || '');
    setProdStock(String(p.stock));
    setProdPhotoUrl(p.photoUrl || '');
    setProdComboItems(p.comboItems || []);
    const chickenSub = (p.comboItems || []).find((x) => x.chickenCut);
    setComboIncludeCut(chickenSub?.chickenCut || '');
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
      let finalComboItems: ComboItem[] = [];
      if (prodSection === 'combo') {
        finalComboItems = prodComboItems.filter((x) => !x.chickenCut);
        if (comboIncludeCut) {
          finalComboItems.unshift({
            productId: 'chicken_cut',
            name: comboIncludeCut,
            qty: 1,
            chickenCut: comboIncludeCut,
          });
        }
      }

      const stockNum = Number(prodStock) || 0;
      const isChickenSlot = prodSection === 'comida' && Boolean(prodFoodSlot);
      const payload = {
        name: prodName.trim(),
        price: Number(prodPrice) || 0,
        categoryId: prodSection,
        section: prodSection,
        ...(isChickenSlot ? { foodSlot: prodFoodSlot } : {}),
        photoUrl: prodPhotoUrl,
        description: prodDesc.trim(),
        stock: isChickenSlot ? 999 : stockNum,
        ...(!editingProdId && !isChickenSlot && prodSection !== 'combo'
          ? { initialStock: stockNum }
          : {}),
        isCombo: prodSection === 'combo',
        comboItems: prodSection === 'combo' ? finalComboItems : [],
      };

      if (editingProdId) {
        await updateDoc(doc(db, 'products', editingProdId), payload);
        await logAudit('Editar Produto', currentUser, prodName.trim(), editingProdId);
      } else {
        const ref = await addDoc(collection(db, 'products'), {
          ...payload,
          active: true,
          tempSoldOut: false,
          createdAt: Date.now(),
        });
        await logAudit('Criar Produto', currentUser, prodName.trim(), ref.id);
      }
      setProdModalOpen(false);
    } finally {
      setProdSaving(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    await deleteDoc(doc(db, 'products', p.id));
    await logAudit('Apagar Produto', currentUser, p.name, p.id);
  };

  const toggleProductActive = async (p: Product) => {
    await updateDoc(doc(db, 'products', p.id), {
      active: !p.active,
      tempSoldOut: false,
    });
    await logAudit(p.active ? 'Desativar Produto' : 'Ativar Produto', currentUser, p.name, p.id);
  };

  const handleApplyMorningChickens = async (e: React.FormEvent) => {
    e.preventDefault();
    const count = Math.max(0, Number(morningChickensInput) || 0);
    await setMorningChickens(count, currentUser);
    setChickenSaved(true);
    setTimeout(() => setChickenSaved(false), 1800);
  };

  const handleApplyManualParts = async () => {
    await adjustChickenParts(Number(peitosDraft) || 0, Number(coxasDraft) || 0, currentUser);
    setChickenSaved(true);
    setTimeout(() => setChickenSaved(false), 1800);
  };

  const handleSaveDrinkStockAll = async () => {
    const updates = Object.entries(stockDrafts).map(([id, val]) => {
      const next = Math.max(0, Number(val));
      return updateDoc(doc(db, 'products', id), {
        stock: next,
        initialStock: next,
        tempSoldOut: false,
      });
    });
    await Promise.all(updates);
    if (updates.length > 0) {
      await logAudit('Atualizar Stock Bebidas', currentUser, `${updates.length} bebidas`);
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
      setStaffError(getFriendlyErrorMessage(err, 'Erro ao criar conta.'));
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
      stockSnapshot: [
        { id: 'peito', name: 'Peito', stock: chickenStock.peitosLeft },
        { id: 'coxa', name: 'Coxa', stock: chickenStock.coxasLeft },
        ...drinkProducts.map((p) => ({ id: p.id, name: p.name, stock: p.stock })),
      ],
      closedBy: currentUser.name,
      createdAt: Date.now(),
    };
    const ref = await addDoc(collection(db, 'dailyCloses'), closeData);
    await logAudit(
      'Fecho do Dia',
      currentUser,
      `${dateLabel} · ${formatMT(todayStats.totalRevenue)}`,
      ref.id
    );
  };

  const navItems: Array<{ key: OwnerTab; label: string; Icon: React.ElementType; badge?: number }> = [
    { key: 'produtos', label: t('products'), Icon: Package },
    { key: 'stock', label: t('stock'), Icon: Layers, badge: lowDrinkCount + chickenLowAlertCount },
    { key: 'pedidos', label: t('orders'), Icon: ShoppingBag, badge: cancelRequestCount },
    { key: 'relatorios', label: t('reports'), Icon: BarChart3 },
    { key: 'equipa', label: t('team'), Icon: Users, badge: pendingNameRequests.length },
    { key: 'config', label: t('config'), Icon: Settings },
    { key: 'balcao', label: t('counter'), Icon: Store },
    { key: 'cozinha', label: t('kitchen'), Icon: Flame },
  ];

  const totalPiecesLeft = chickenStock.peitosLeft + chickenStock.coxasLeft;

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastText.trim() || broadcastSending) return;
    setBroadcastSending(true);
    try {
      await sendBroadcastMessage(broadcastTarget, broadcastText, currentUser);
      setBroadcastText('');
      setBroadcastModalOpen(false);
    } finally {
      setBroadcastSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F5F5F0]">
      <header className="sticky top-0 z-30 bg-[#121318]/95 backdrop-blur-md border-b border-white/10 px-2 sm:px-4 py-1.5 sm:py-0 sm:h-14">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-1.5 sm:gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink">
            <BrandLogo logoUrl={settings.logoUrl} name={settings.restaurantName} size="sm" />
            <span className="font-display font-bold text-sm sm:text-base text-white truncate hidden sm:inline">
              {t('owner')} · {settings.restaurantName}
            </span>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleEnableAlerts}
              title={lang === 'en' ? 'Alerts' : 'Alertas'}
              aria-label={lang === 'en' ? 'Alerts' : 'Alertas'}
              className={`min-h-[34px] min-w-[34px] sm:min-h-[38px] px-2 sm:px-2.5 rounded-lg sm:rounded-xl text-xs font-bold flex items-center justify-center gap-1 shrink-0 transition-colors ${
                soundReady
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-[#FF5500] text-white animate-pulse'
              }`}
            >
              {soundReady ? <Volume2 className="w-4 h-4 shrink-0" /> : <VolumeX className="w-4 h-4 shrink-0" />}
            </button>
            <button
              type="button"
              onClick={() => setBroadcastModalOpen(true)}
              title={t('broadcastTitle')}
              aria-label={t('broadcastTitle')}
              className="min-h-[34px] min-w-[34px] sm:min-h-[38px] px-2 sm:px-3 rounded-lg sm:rounded-xl bg-[#F4C462] hover:bg-[#E5B552] text-[#08080A] text-xs font-extrabold flex items-center justify-center gap-1.5 shrink-0"
            >
              <Megaphone className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">{t('broadcastTitle')}</span>
            </button>
            <LangSwitchButton />
            <button
              onClick={onLogout}
              title={t('logout')}
              aria-label={t('logout')}
              className="min-h-[34px] min-w-[34px] sm:min-h-[38px] px-2 sm:px-3 rounded-lg sm:rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white/80 flex items-center justify-center gap-1.5 shrink-0"
            >
              <LogOut className="w-4 h-4 text-[#F4C462]" />
              <span className="hidden sm:inline">{t('logout')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Responsive Nav: 4x2 grid on phones so ALL 8 icons are visible without scrolling, single bar on desktop */}
      <div className="bg-[#0D0E12] border-b border-white/10 px-2 sm:px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-4 sm:flex items-center gap-1 sm:gap-1.5 py-2">
          {navItems.map(({ key, label, Icon, badge }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`relative min-h-[46px] sm:min-h-[42px] px-1.5 sm:px-3.5 rounded-xl text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 whitespace-nowrap transition-colors ${
                tab === key
                  ? 'bg-[#FF5500] text-white'
                  : 'bg-[#121318] text-white/70 hover:text-white border border-white/5'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{label}</span>
              {badge !== undefined && badge > 0 && (
                <span className="sm:static absolute top-0.5 right-1 px-1 sm:px-1.5 py-0.5 rounded-md bg-red-600 text-white font-mono-num text-[9px] sm:text-[11px] leading-tight">
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {tab === 'balcao' && (
        <CounterView
          settings={settings}
          chickenStock={chickenStock}
          products={products}
          currentUser={currentUser}
          onLogout={onLogout}
          embeddedInOwner
        />
      )}

      {tab === 'cozinha' && (
        <KitchenView
          settings={settings}
          products={products}
          currentUser={currentUser}
          onLogout={onLogout}
          embeddedInOwner
        />
      )}

      {tab !== 'balcao' && tab !== 'cozinha' && (
        <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
          {/* LIVE ALERTS BANNER */}
          {pendingNameRequests.length > 0 && tab !== 'equipa' && (
            <button
              type="button"
              onClick={() => setTab('equipa')}
              className="w-full rounded-2xl bg-[#0EA5E9]/15 border border-[#0EA5E9]/50 px-4 py-3 flex items-center justify-between gap-3 text-xs font-bold text-[#0EA5E9] hover:bg-[#0EA5E9]/20 transition-colors"
            >
              <span className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 shrink-0" />
                {t('nameRequests')} ({pendingNameRequests.length})
              </span>
              <span className="text-white/80 underline">{t('approve')}</span>
            </button>
          )}

          {(chickenStock.peitosLeft <= 5 || chickenStock.coxasLeft <= 5) &&
            chickenStock.chickensToday > 0 && (
              <div className="rounded-2xl bg-red-950/40 border border-red-500/60 px-4 py-3 flex flex-wrap items-center gap-4 text-xs font-bold text-red-300">
                {chickenStock.peitosLeft <= 5 && (
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-red-400" />
                    {t('lowBreastAlert')} {chickenStock.peitosLeft}
                  </span>
                )}
                {chickenStock.coxasLeft <= 5 && (
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-red-400" />
                    {t('lowThighAlert')} {chickenStock.coxasLeft}
                  </span>
                )}
              </div>
            )}

          {/* 1. PRODUTOS (COMIDA 3 SLOTS + BEBIDAS + COMBOS) */}
          {tab === 'produtos' && (
            <div className="space-y-6">
              {/* Food: 3 Fixed Chicken Slots + Custom Food Items (e.g. Hambúrguer) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Flame className="w-4 h-4 text-[#FF5500]" />
                    {t('food')} ({t('chickenItems')})
                  </h2>
                  <button
                    type="button"
                    onClick={openNewFoodItemModal}
                    className="min-h-[42px] px-4 rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    {t('addFoodItem')}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {(['1_peca', 'meio', 'completo'] as FoodSlot[]).map((slot) => {
                    const existing = foodProducts.find((p) => p.foodSlot === slot);
                    return (
                      <div
                        key={slot}
                        className={`rounded-2xl bg-[#121318] border p-4 flex flex-col justify-between gap-3 ${
                          existing && !existing.active
                            ? 'opacity-55 border-white/5'
                            : 'border-white/10'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#08080A] shrink-0">
                            <ProductImage
                              src={existing?.photoUrl}
                              alt={getFoodSlotLabel(slot, t)}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-display text-sm font-bold text-white">
                              {getFoodSlotLabel(slot, t)}
                            </p>
                            {existing ? (
                              <p className="font-mono-num text-sm font-bold text-[#F4C462] mt-0.5">
                                {formatMT(existing.price)}
                              </p>
                            ) : (
                              <p className="text-xs text-white/40 mt-0.5">Não configurado</p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => openFoodSlotModal(slot)}
                            className="flex-1 min-h-[40px] rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                          >
                            {existing ? <Edit3 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                            {existing ? 'Editar' : 'Configurar'}
                          </button>
                          {existing && (
                            <button
                              onClick={() => toggleProductActive(existing)}
                              className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center ${
                                existing.active
                                  ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/40'
                                  : 'bg-white/5 text-white/40 border border-white/10'
                              }`}
                            >
                              <Power className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Extra Food Items (Hambúrguer, Batatas, etc.) */}
                {extraFoodProducts.length > 0 && (
                  <div className="space-y-2.5 pt-2">
                    <p className="text-xs font-bold text-white/65">
                      {t('otherFood')} ({extraFoodProducts.length})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {extraFoodProducts.map((p) => (
                        <div
                          key={p.id}
                          className={`rounded-2xl bg-[#121318] border p-3.5 flex items-center gap-3 ${
                            p.active ? 'border-white/10' : 'border-white/5 opacity-55'
                          }`}
                        >
                          <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#08080A] shrink-0">
                            <ProductImage src={p.photoUrl} alt={p.name} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-display text-sm font-bold text-white truncate">
                              {p.name}
                            </p>
                            <p className="font-mono-num text-sm font-bold text-[#F4C462]">
                              {formatMT(p.price)}
                            </p>
                            <p
                              className={`font-mono-num text-xs ${
                                p.stock < 5 ? 'text-red-400 font-bold' : 'text-white/55'
                              }`}
                            >
                              {p.initialStock ? `${p.initialStock} -> ` : ''}
                              {p.stock}
                            </p>
                          </div>
                          <div className="flex flex-col gap-1.5 shrink-0">
                            <button
                              onClick={() => openEditProduct(p)}
                              className="p-2 rounded-lg bg-white/5 text-white/70 hover:text-white"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => toggleProductActive(p)}
                              className={`p-2 rounded-lg ${
                                p.active ? 'bg-emerald-600/20 text-emerald-400' : 'bg-white/5 text-white/40'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteProduct(p)}
                              className="p-2 rounded-lg bg-red-500/10 text-red-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Drinks */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Coffee className="w-4 h-4 text-[#0EA5E9]" />
                    {t('drinks')} ({drinkProducts.length})
                  </h2>
                  <button
                    onClick={openNewDrinkModal}
                    className="min-h-[42px] px-4 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    {t('drinks')}
                  </button>
                </div>

                {drinkProducts.length === 0 ? (
                  <p className="text-xs text-white/40">{t('noProducts')}</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {drinkProducts.map((p) => (
                      <div
                        key={p.id}
                        className={`rounded-2xl bg-[#121318] border p-3.5 flex items-center gap-3 ${
                          p.active ? 'border-white/10' : 'border-white/5 opacity-55'
                        }`}
                      >
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#08080A] shrink-0">
                          <ProductImage src={p.photoUrl} alt={p.name} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-display text-sm font-bold text-white truncate">
                            {p.name}
                          </p>
                          <p className="font-mono-num text-sm font-bold text-[#F4C462]">
                            {formatMT(p.price)}
                          </p>
                          <p
                            className={`font-mono-num text-xs ${
                              p.stock < 5 ? 'text-red-400 font-bold' : 'text-white/55'
                            }`}
                          >
                            {p.initialStock ? `${p.initialStock} -> ` : ''}
                            {p.stock}
                          </p>
                        </div>
                        <div className="flex flex-col gap-1.5 shrink-0">
                          <button
                            onClick={() => openEditProduct(p)}
                            className="p-2 rounded-lg bg-white/5 text-white/70 hover:text-white"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => toggleProductActive(p)}
                            className={`p-2 rounded-lg ${
                              p.active ? 'bg-emerald-600/20 text-emerald-400' : 'bg-white/5 text-white/40'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(p)}
                            className="p-2 rounded-lg bg-red-500/10 text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Combos */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#F4C462]" />
                    {t('combos')} ({comboProducts.length})
                  </h2>
                  <button
                    onClick={openNewComboModal}
                    className="min-h-[42px] px-4 rounded-xl bg-[#F4C462] hover:bg-[#E5B552] text-[#08080A] text-xs font-bold flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Combo
                  </button>
                </div>

                {comboProducts.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {comboProducts.map((p) => (
                      <div
                        key={p.id}
                        className={`rounded-2xl bg-[#121318] border p-3.5 flex items-center gap-3 ${
                          p.active ? 'border-white/10' : 'border-white/5 opacity-55'
                        }`}
                      >
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#08080A] shrink-0">
                          <ProductImage src={p.photoUrl} alt={p.name} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-display text-sm font-bold text-white truncate">
                            {p.name}
                          </p>
                          <p className="font-mono-num text-sm font-bold text-[#F4C462]">
                            {formatMT(p.price)}
                          </p>
                        </div>
                        <div className="flex flex-col gap-1.5 shrink-0">
                          <button
                            onClick={() => openEditProduct(p)}
                            className="p-2 rounded-lg bg-white/5 text-white/70 hover:text-white"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => toggleProductActive(p)}
                            className={`p-2 rounded-lg ${
                              p.active ? 'bg-emerald-600/20 text-emerald-400' : 'bg-white/5 text-white/40'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(p)}
                            className="p-2 rounded-lg bg-red-500/10 text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. STOCK DE FRANGO INTELIGENTE + BEBIDAS */}
          {tab === 'stock' && (
            <div className="space-y-6">
              {/* Smart Chicken Stock Card */}
              <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <Flame className="w-5 h-5 text-[#FF5500]" />
                    {t('chickensToday')}
                  </h2>
                  {chickenSaved && (
                    <span className="text-xs font-bold text-emerald-400">{t('saved')}</span>
                  )}
                </div>

                <form onSubmit={handleApplyMorningChickens} className="flex flex-wrap items-center gap-3">
                  <input
                    type="number"
                    min={0}
                    value={morningChickensInput}
                    onChange={(e) => setMorningChickensInput(e.target.value)}
                    placeholder="20"
                    className="w-28 min-h-[48px] px-3.5 rounded-xl bg-[#08080A] border border-white/15 font-mono-num text-lg font-extrabold text-[#F4C462] text-center focus:outline-none focus:border-[#FF5500]"
                  />
                  <button
                    type="submit"
                    className="min-h-[48px] px-5 rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white text-sm font-bold"
                  >
                    {t('apply')}
                  </button>
                  <span className="text-xs text-white/55">
                    1 Frango = 4 Pedaços (2 Peitos + 2 Coxas)
                  </span>
                </form>

                {/* Real-time Chicken Telemetry */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="rounded-xl bg-[#08080A] border border-white/5 p-3">
                    <p className="text-[11px] text-white/50">{t('chickensToday')}</p>
                    <p className="font-mono-num text-xl font-extrabold text-white mt-0.5">
                      {chickenStock.chickensToday}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#08080A] border border-white/5 p-3">
                    <p className="text-[11px] text-white/50">{t('soldPieces')}</p>
                    <p className="font-mono-num text-xl font-extrabold text-[#FF5500] mt-0.5">
                      {chickenStock.soldPieces}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#08080A] border border-white/5 p-3">
                    <p className="text-[11px] text-white/50">{t('remaining')}</p>
                    <p className="font-mono-num text-xl font-extrabold text-[#F4C462] mt-0.5">
                      {totalPiecesLeft}
                    </p>
                  </div>
                  <div
                    className={`rounded-xl bg-[#08080A] border p-3 ${
                      chickenStock.peitosLeft <= 5 ? 'border-red-500/60' : 'border-white/5'
                    }`}
                  >
                    <p className="text-[11px] text-white/50">{t('breast')}</p>
                    <p
                      className={`font-mono-num text-xl font-extrabold mt-0.5 ${
                        chickenStock.peitosLeft <= 5 ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {chickenStock.peitosLeft}
                    </p>
                  </div>
                  <div
                    className={`rounded-xl bg-[#08080A] border p-3 ${
                      chickenStock.coxasLeft <= 5 ? 'border-red-500/60' : 'border-white/5'
                    }`}
                  >
                    <p className="text-[11px] text-white/50">{t('thigh')}</p>
                    <p
                      className={`font-mono-num text-xl font-extrabold mt-0.5 ${
                        chickenStock.coxasLeft <= 5 ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {chickenStock.coxasLeft}
                    </p>
                  </div>
                </div>

                {/* Manual Peito / Coxa adjustment */}
                <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-3">
                  <span className="text-xs font-semibold text-white/60">{t('adjustCuts')}:</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-white/70">{t('breast')}</span>
                    <input
                      type="number"
                      min={0}
                      value={peitosDraft}
                      onChange={(e) => setPeitosDraft(e.target.value)}
                      className="w-20 min-h-[40px] px-2 rounded-xl bg-[#08080A] border border-white/15 font-mono-num text-sm text-center text-white"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-white/70">{t('thigh')}</span>
                    <input
                      type="number"
                      min={0}
                      value={coxasDraft}
                      onChange={(e) => setCoxasDraft(e.target.value)}
                      className="w-20 min-h-[40px] px-2 rounded-xl bg-[#08080A] border border-white/15 font-mono-num text-sm text-center text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyManualParts}
                    className="min-h-[40px] px-4 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-bold"
                  >
                    {t('save')}
                  </button>
                </div>
              </div>

              {/* Drinks & Other Food Stock */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-bold text-white">
                    {extraFoodProducts.length > 0
                      ? `${t('otherFood')} & ${t('drinks')}`
                      : t('drinks')}
                  </h2>
                  <button
                    onClick={handleSaveDrinkStockAll}
                    className="min-h-[44px] px-5 rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white text-xs font-bold flex items-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    {stockSavedMsg ? t('saved') : t('save')}
                  </button>
                </div>

                {stockedProducts.length === 0 ? (
                  <div className="rounded-2xl bg-[#121318] border border-white/10 p-10 text-center text-sm text-white/50">
                    {t('noProducts')}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {stockedProducts.map((p) => {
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
                              <p className="font-mono-num text-xs text-white/55">
                                {p.initialStock ? `${p.initialStock} -> ` : ''}
                                {p.stock}
                              </p>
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
            </div>
          )}

          {/* 3. PEDIDOS & APROVAÇÃO CANCELAMENTO */}
          {tab === 'pedidos' && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold text-white">
                {t('orders')} ({orders.length})
              </h2>

              {orders.length === 0 ? (
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-12 text-center text-sm text-white/50">
                  {t('noOrders')}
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
                        <span>
                          {order.createdByRole === 'cliente' ? t('online') : t('counter')}
                        </span>
                        <span>·</span>
                        <span>{order.paymentMethod}</span>
                        <span>·</span>
                        <span className="uppercase font-semibold text-[#0EA5E9]">
                          {order.status.replace('_', ' ')}
                        </span>
                      </div>

                      {/* Full Staff Attribution Badges */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        {order.isPhoneOrder && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#0EA5E9]/20 border border-[#0EA5E9]/40 text-[#0EA5E9] flex items-center gap-1">
                            <PhoneCall className="w-3 h-3" />
                            {t('calledBy')}: {order.createdBy}
                            {order.recordedByKitchenName ? ` · ${t('recordedBy')}: ${order.recordedByKitchenName}` : ''}
                          </span>
                        )}
                        {!order.isPhoneOrder && order.createdByRole !== 'cliente' && order.createdBy && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#0EA5E9]/15 text-[#0EA5E9]">
                            {t('cashierLabel')}: {order.createdBy}
                          </span>
                        )}
                        {order.createdByRole === 'cliente' && order.receivedBy && (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                            {t('receivedBy')}: {order.receivedBy}
                          </span>
                        )}
                        {order.kitchenAcceptedBy && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#F4C462]/15 text-[#F4C462] flex items-center gap-1">
                            <ChefHat className="w-3 h-3" />
                            {t('cookAcceptedBy')}: {order.kitchenAcceptedBy}
                          </span>
                        )}
                        {order.kitchenReadyBy && (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300">
                            {t('readyBy')}: {order.kitchenReadyBy}
                          </span>
                        )}
                        {order.deliveredBy && (
                          <span className="px-2 py-0.5 rounded-lg bg-white/10 text-white/80">
                            {t('deliveredBy')}: {order.deliveredBy}
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-white/80 space-y-0.5">
                        {order.items.map((i, idx) => (
                          <div key={idx}>
                            {i.qty}x {i.name}
                          </div>
                        ))}
                      </div>

                      {order.kitchenNote && (
                        <div className="rounded-xl bg-[#F4C462]/10 border border-[#F4C462]/35 px-3 py-1.5 flex items-start gap-2 text-xs text-[#F4C462]">
                          <MessageSquareText className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span className="font-semibold">{order.kitchenNote}</span>
                        </div>
                      )}

                      {order.cancelRequested && order.status !== 'cancelado' && (
                        <div className="rounded-xl bg-[#08080A] border border-red-500/40 p-3 space-y-2.5">
                          <p className="text-xs text-red-300 font-semibold">
                            {order.cancelRequestBy}: {order.cancelRequestReason}
                          </p>
                          <div className="flex gap-2">
                            <button
                              onClick={() =>
                                approveOrderCancellation(
                                  order,
                                  order.cancelRequestReason || 'Aprovado',
                                  currentUser
                                )
                              }
                              className="flex-1 min-h-[40px] rounded-xl bg-red-600 text-white text-xs font-bold"
                            >
                              Aprovar Cancelar
                            </button>
                            <button
                              onClick={() =>
                                updateDoc(doc(db, 'orders', order.id), { cancelRequested: false })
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
                          {order.cancelledBy} · {order.cancelReason}
                        </p>
                      )}

                      {chatByOrder[order.id]?.teamLastText && (
                        <button
                          type="button"
                          onClick={() => {
                            setChatInitialChannel('equipa');
                            setChatOrder(order);
                          }}
                          className="w-full text-left rounded-xl bg-[#FF5500]/12 border border-[#FF5500]/35 px-3 py-1.5 flex items-center gap-2 text-xs text-white/90"
                        >
                          <Users className="w-3.5 h-3.5 text-[#FF5500] shrink-0" />
                          <span className="font-bold text-[#F4C462] shrink-0">
                            {chatByOrder[order.id].teamLastSender}:
                          </span>
                          <span className="truncate">{chatByOrder[order.id].teamLastText}</span>
                        </button>
                      )}

                      {chatByOrder[order.id]?.clientLastText && (
                        <button
                          type="button"
                          onClick={() => {
                            setChatInitialChannel('cliente');
                            setChatOrder(order);
                          }}
                          className="w-full text-left rounded-xl bg-[#0EA5E9]/10 border border-[#0EA5E9]/25 px-3 py-1.5 flex items-center gap-2 text-xs text-white/80"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-[#0EA5E9] shrink-0" />
                          <span className="truncate">{chatByOrder[order.id].clientLastText}</span>
                        </button>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {order.status !== 'cancelado' && (
                          <>
                            <button
                              onClick={() => {
                                setChatInitialChannel('equipa');
                                setChatOrder(order);
                              }}
                              className="min-h-[40px] px-3 rounded-xl bg-[#FF5500]/15 text-[#FF5500] text-xs font-bold flex items-center gap-1.5"
                            >
                              <Users className="w-4 h-4" />
                              <span>
                                {t('team')}
                                {chatByOrder[order.id]?.teamCount
                                  ? ` (${chatByOrder[order.id].teamCount})`
                                  : ''}
                              </span>
                            </button>
                            {order.createdByRole === 'cliente' && (
                              <button
                                onClick={() => {
                                  setChatInitialChannel('cliente');
                                  setChatOrder(order);
                                }}
                                className="min-h-[40px] px-3 rounded-xl bg-[#0EA5E9]/15 text-[#0EA5E9] text-xs font-bold flex items-center gap-1.5"
                              >
                                <MessageCircle className="w-4 h-4" />
                                <span>
                                  {t('client')}
                                  {chatByOrder[order.id]?.clientCount
                                    ? ` (${chatByOrder[order.id].clientCount})`
                                    : ''}
                                </span>
                              </button>
                            )}
                            <button
                              onClick={() => setCancelOrderTarget(order)}
                              className="min-h-[40px] px-3 rounded-xl bg-red-500/10 text-red-400 text-xs font-bold ml-auto"
                            >
                              {t('cancel')}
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
                <h2 className="font-display text-lg font-bold text-white">{t('reports')}</h2>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setResetModalOpen(true)}
                    className="min-h-[46px] px-4 rounded-xl bg-red-600/15 hover:bg-red-600/25 border border-red-500/45 text-red-300 text-xs font-extrabold flex items-center gap-2 transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                    {t('resetData')}
                  </button>
                  <button
                    onClick={handleCloseDay}
                    className="min-h-[46px] px-5 rounded-xl bg-[#F4C462] hover:bg-[#E5B552] text-[#08080A] text-xs font-extrabold flex items-center gap-2"
                  >
                    <CalendarCheck className="w-4 h-4" />
                    {t('closeDay')}
                  </button>
                </div>
              </div>

              {/* Sales Summary + Balcão vs Online */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-[11px] text-white/50">{t('total')}</p>
                  <p className="font-mono-num text-lg font-extrabold text-[#F4C462] mt-1">
                    {formatMT(todayStats.totalRevenue)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-[11px] text-white/50">{t('orders')}</p>
                  <p className="font-mono-num text-lg font-extrabold text-white mt-1">
                    {todayStats.totalOrders}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-[11px] text-white/50">{t('counter')}</p>
                  <p className="font-mono-num text-base font-bold text-[#FF5500] mt-1">
                    {formatMT(todayStats.counterRevenue)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-[11px] text-white/50">{t('online')}</p>
                  <p className="font-mono-num text-base font-bold text-[#0EA5E9] mt-1">
                    {formatMT(todayStats.onlineRevenue)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-[11px] text-white/50">{t('cash')}</p>
                  <p className="font-mono-num text-base font-bold text-emerald-400 mt-1">
                    {formatMT(todayStats.byMethod.Dinheiro)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-[11px] text-white/50">M-Pesa</p>
                  <p className="font-mono-num text-base font-bold text-[#FF5500] mt-1">
                    {formatMT(todayStats.byMethod['M-Pesa'])}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-[11px] text-white/50">e-Mola</p>
                  <p className="font-mono-num text-base font-bold text-[#0EA5E9] mt-1">
                    {formatMT(todayStats.byMethod['e-Mola'])}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-4">
                  <p className="text-[11px] text-white/50">mKesh</p>
                  <p className="font-mono-num text-base font-bold text-white mt-1">
                    {formatMT(todayStats.byMethod.mKesh)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold text-white">Mais Vendidos Hoje</h3>
                  {todayStats.topProducts.length === 0 ? (
                    <p className="text-xs text-white/40">{t('noOrders')}</p>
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

                <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold text-red-400">
                    {t('cancelled')} ({todayStats.allCancelled.length})
                  </h3>
                  {todayStats.allCancelled.length === 0 ? (
                    <p className="text-xs text-white/40">—</p>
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
                          <p className="text-white/80">{o.cancelledBy || '—'}</p>
                          <p className="text-red-400">{o.cancelReason || '—'}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">Fechos do Dia</h3>
                {dailyCloses.length === 0 ? (
                  <p className="text-xs text-white/40">—</p>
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
                          <span className="text-white/50">{dc.closedBy}</span>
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
            <div className="space-y-6">
              {/* Name Change Approval Requests Card */}
              <div className="rounded-2xl bg-[#121318] border border-[#0EA5E9]/35 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <UserCheck className="w-5 h-5 text-[#0EA5E9]" />
                    {t('nameRequests')}
                    {pendingNameRequests.length > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-red-600 text-white font-mono-num text-xs font-bold">
                        {pendingNameRequests.length}
                      </span>
                    )}
                  </h3>
                </div>

                {nameRequests.length === 0 ? (
                  <p className="text-xs text-white/45">{t('noNameRequests')}</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {nameRequests.slice(0, 12).map((req) => (
                      <div
                        key={req.id}
                        className={`rounded-2xl p-4 border space-y-3 ${
                          req.status === 'pendente'
                            ? 'bg-[#0C1622] border-[#0EA5E9]/50'
                            : 'bg-[#08080A] border-white/10 opacity-75'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-white">
                              {req.currentName}{' '}
                              <span className="text-[#FF5500] mx-1">→</span>{' '}
                              <span className="text-[#F4C462]">{req.requestedName}</span>
                            </p>
                            <p className="text-[11px] text-white/50 truncate mt-0.5">
                              {req.role === 'cozinha' ? t('kitchen') : t('counter')} · {req.email} ·{' '}
                              {formatTime(req.createdAt)}
                            </p>
                            {req.reason && (
                              <p className="text-xs text-white/75 mt-1.5">“{req.reason}”</p>
                            )}
                          </div>
                          {req.status !== 'pendente' && (
                            <span
                              className={`text-[11px] font-bold shrink-0 ${
                                req.status === 'aprovado' ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {req.status === 'aprovado' ? t('approve') : t('reject')}
                            </span>
                          )}
                        </div>

                        {req.status === 'pendente' && (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                approveNameChangeRequest(
                                  req.id,
                                  req.requestedName,
                                  req.currentName,
                                  currentUser
                                )
                              }
                              className="flex-1 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                            >
                              <Check className="w-4 h-4" />
                              {t('approve')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                rejectNameChangeRequest(
                                  req.id,
                                  req.requestedName,
                                  req.currentName,
                                  currentUser
                                )
                              }
                              className="flex-1 min-h-[42px] rounded-xl bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-red-300 text-xs font-bold flex items-center justify-center gap-1.5"
                            >
                              <X className="w-4 h-4" />
                              {t('reject')}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Owner Broadcasts History */}
              <div className="rounded-2xl bg-[#121318] border border-[#F4C462]/30 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Megaphone className="w-5 h-5 text-[#F4C462]" />
                    {t('recentBroadcasts')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setBroadcastModalOpen(true)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#F4C462] hover:bg-[#E5B552] text-[#08080A] text-xs font-extrabold flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {t('sendToAll')}
                  </button>
                </div>
                {broadcasts.length === 0 ? (
                  <p className="text-xs text-white/45">{t('noBroadcasts')}</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {broadcasts.map((b) => (
                      <div
                        key={b.id}
                        className="rounded-xl bg-[#08080A] border border-white/10 p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold uppercase text-[#F4C462] text-[10px]">
                            {b.target === 'todos'
                              ? t('targetEveryone')
                              : b.target === 'balcao'
                                ? t('targetCounter')
                                : b.target === 'cozinha'
                                  ? t('targetKitchen')
                                  : t('targetTeam')}
                          </span>
                          <span className="font-mono-num text-white/40">
                            {formatTime(b.createdAt)}
                          </span>
                        </div>
                        <p className="text-white font-semibold">{b.text}</p>
                        {b.acknowledgedBy && b.acknowledgedBy.length > 0 && (
                          <p className="text-[11px] text-emerald-400">
                            ✓ {b.acknowledgedBy.join(', ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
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
                      {t('counter')}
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
                      {t('kitchen')}
                    </button>
                  </div>

                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="Nome"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                  <input
                    type="email"
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="Email"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={staffPass}
                    onChange={(e) => setStaffPass(e.target.value)}
                    placeholder="Senha (mín. 6)"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />

                  {staffError && <p className="text-xs text-red-400">{staffError}</p>}

                  <button
                    type="submit"
                    disabled={staffLoading}
                    className="w-full min-h-[48px] rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white font-bold text-sm"
                  >
                    {staffLoading ? '...' : t('register')}
                  </button>
                </form>
              </div>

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
                  <h3 className="font-display text-base font-bold text-white">Registo</h3>
                  {auditLogs.length === 0 ? (
                    <p className="text-xs text-white/40">—</p>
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
            </div>
          )}

          {/* 6. CONFIGURAÇÕES */}
          {tab === 'config' && (
            <form onSubmit={handleSaveSettings} className="space-y-6 max-w-4xl">
              <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-4">
                <h3 className="font-display text-base font-bold text-white">Restaurante</h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-white/60 block mb-1.5">Logo</label>
                    <div className="flex items-center gap-3">
                      <BrandLogo logoUrl={cfg.logoUrl} name={cfg.restaurantName} size="lg" />
                      <label className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-2 cursor-pointer">
                        <Upload className="w-4 h-4" />
                        {cfgUploading === 'logo' ? '...' : 'Logo'}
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
                    <label className="text-xs text-white/60 block mb-1.5">Foto Praia</label>
                    <div className="flex items-center gap-3">
                      <div className="w-24 h-16 rounded-xl overflow-hidden bg-[#08080A] border border-white/10 shrink-0">
                        {cfg.coverUrl ? (
                          <img src={cfg.coverUrl} alt="Capa" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-white/25 text-xs">
                            —
                          </div>
                        )}
                      </div>
                      <label className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-2 cursor-pointer">
                        <Upload className="w-4 h-4" />
                        {cfgUploading === 'cover' ? '...' : 'Capa'}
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
                    placeholder="Nome"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={cfg.location}
                    onChange={(e) => setCfg({ ...cfg, location: e.target.value })}
                    placeholder="Praia do Tofo, Inhambane"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={cfg.whatsapp}
                    onChange={(e) => setCfg({ ...cfg, whatsapp: e.target.value })}
                    placeholder="WhatsApp (25884...)"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white font-mono-num"
                  />
                  <input
                    type="text"
                    value={cfg.openingHours}
                    onChange={(e) => setCfg({ ...cfg, openingHours: e.target.value })}
                    placeholder="Horário (10h - 22h)"
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-4">
                <h3 className="font-display text-base font-bold text-white">{t('payment')}</h3>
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

              <div className="rounded-2xl bg-[#121318] border border-white/10 p-5 space-y-4">
                <h3 className="font-display text-base font-bold text-white">{t('delivery')}</h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newZoneName}
                    onChange={(e) => setNewZoneName(e.target.value)}
                    placeholder="Zona (Tofo, Inhambane)"
                    className="flex-1 min-w-[160px] min-h-[44px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
                  />
                  <input
                    type="number"
                    value={newZonePrice}
                    onChange={(e) => setNewZonePrice(e.target.value)}
                    placeholder="MT"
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
                {cfgSaved ? t('saved') : t('save')}
              </button>
            </form>
          )}
        </main>
      )}

      {/* Modal: Configurar Prato Frango / Nova Bebida / Novo Combo */}
      {prodModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-md bg-[#121318] border border-white/10 rounded-2xl p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                {prodSection === 'comida'
                  ? prodFoodSlot
                    ? getFoodSlotLabel(prodFoodSlot, t)
                    : t('addFoodItem')
                  : prodSection === 'bebida'
                    ? t('drinks')
                    : t('combos')}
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
                {prodUploading ? '...' : 'Foto Real'}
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
              placeholder={
                prodSection === 'comida' && !prodFoodSlot
                  ? t('foodNamePlaceholder')
                  : 'Nome'
              }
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
              {(prodSection === 'bebida' || (prodSection === 'comida' && !prodFoodSlot)) && (
                <input
                  type="number"
                  required
                  min={0}
                  value={prodStock}
                  onChange={(e) => setProdStock(e.target.value)}
                  placeholder="Stock"
                  className="min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white font-mono-num"
                />
              )}
            </div>

            <input
              type="text"
              value={prodDesc}
              onChange={(e) => setProdDesc(e.target.value)}
              placeholder="Descrição curta"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white"
            />

            {prodSection === 'combo' && (
              <div className="rounded-xl bg-[#08080A] border border-white/10 p-3 space-y-3">
                <div>
                  <label className="text-[11px] text-white/60 block mb-1">Frango no Combo:</label>
                  <select
                    value={comboIncludeCut}
                    onChange={(e) => setComboIncludeCut(e.target.value as ChickenCut | '')}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#121318] border border-white/10 text-xs text-white"
                  >
                    <option value="">Sem frango</option>
                    <option value="completo">Frango Completo (2 Peitos + 2 Coxas)</option>
                    <option value="misto">Meio Frango (1 Peito + 1 Coxa)</option>
                    <option value="peito">1 Peça (Peito)</option>
                    <option value="coxa">1 Peça (Coxa)</option>
                  </select>
                </div>
                {drinkProducts.length > 0 && (
                  <div className="space-y-1.5 max-h-28 overflow-y-auto">
                    <p className="text-[11px] text-white/60">Bebidas no Combo:</p>
                    {drinkProducts.map((d) => {
                      const checked = prodComboItems.some((c) => c.productId === d.id);
                      return (
                        <label key={d.id} className="flex items-center gap-2 text-xs text-white">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setProdComboItems((prev) => [
                                  ...prev,
                                  { productId: d.id, name: d.name, qty: 1 },
                                ]);
                              } else {
                                setProdComboItems((prev) =>
                                  prev.filter((c) => c.productId !== d.id)
                                );
                              }
                            }}
                          />
                          {d.name}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={prodUploading || prodSaving}
              className="w-full min-h-[48px] rounded-xl bg-[#FF5500] hover:bg-[#E04B00] text-white font-bold text-sm"
            >
              {prodSaving ? '...' : t('save')}
            </button>
          </form>
        </div>
      )}

      {cancelOrderTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#121318] border border-white/10 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white">
              {t('cancel')} {cancelOrderTarget.orderNumber}
            </h3>
            <input
              type="text"
              value={cancelReasonText}
              onChange={(e) => setCancelReasonText(e.target.value)}
              placeholder={t('reasonPlaceholder')}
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
                {t('back')}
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
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {chatOrder && (
        <ChatDrawer
          key={`${chatOrder.id}_${chatInitialChannel}`}
          order={chatOrder}
          currentUser={currentUser}
          roleView="dono"
          initialChannel={chatInitialChannel}
          onClose={() => setChatOrder(null)}
        />
      )}

      {/* Owner Broadcast Modal */}
      {broadcastModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSendBroadcast}
            className="w-full sm:max-w-md bg-[#121318] border border-[#F4C462]/40 rounded-t-3xl sm:rounded-3xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#F4C462] text-[#08080A] flex items-center justify-center">
                  <Megaphone className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  {t('broadcastTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBroadcastModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: 'equipa', label: t('targetTeam') },
                  { key: 'balcao', label: t('targetCounter') },
                  { key: 'cozinha', label: t('targetKitchen') },
                  { key: 'todos', label: t('targetEveryone') },
                ] as Array<{ key: BroadcastTarget; label: string }>
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setBroadcastTarget(opt.key)}
                  className={`min-h-[42px] px-2.5 rounded-xl text-xs font-bold border transition-colors ${
                    broadcastTarget === opt.key
                      ? 'bg-[#FF5500] border-[#FF5500] text-white'
                      : 'bg-[#08080A] border-white/10 text-white/70'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              required
              autoFocus
              value={broadcastText}
              onChange={(e) => setBroadcastText(e.target.value)}
              placeholder={t('broadcastPlaceholder')}
              className="w-full px-3.5 py-3 rounded-xl bg-[#08080A] border border-white/15 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#F4C462] resize-none"
            />

            <button
              type="submit"
              disabled={!broadcastText.trim() || broadcastSending}
              className="w-full min-h-[48px] rounded-2xl bg-[#F4C462] hover:bg-[#E5B552] disabled:opacity-40 text-[#08080A] font-display font-extrabold text-sm flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              {broadcastSending ? t('sending') : t('sendToAll')}
            </button>
          </form>
        </div>
      )}

      <ResetDataModal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        currentUser={currentUser}
        statsPreview={{
          ordersCount: orders.length,
          revenueMT: formatMT(todayStats.totalRevenue),
          closesCount: dailyCloses.length,
          soldPieces: chickenStock.soldPieces,
        }}
      />
    </div>
  );
}
