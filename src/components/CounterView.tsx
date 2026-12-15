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
} from '../lib/backend';
import {
  getAudioUnlockedState,
  playLoudOrderAlert,
  sendSystemOrderNotification,
  unlockAudioEngine,
} from '../lib/sound';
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
import { BrandLogo, ProductImage } from './BrandVisuals';
import { ChatDrawer } from './ChatDrawer';

interface CounterViewProps {
  settings: RestaurantSettings;
  categories: Category[];
  products: Product[];
  currentUser: UserProfile;
  onLogout: () => void;
  embeddedInOwner?: boolean;
}

export function CounterView({
  settings,
  categories,
  products,
  currentUser,
  onLogout,
  embeddedInOwner = false,
}: CounterViewProps) {
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [posItems, setPosItems] = useState<Record<string, number>>({});
  const [orderType, setOrderType] = useState<OrderType>('mesa');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Dinheiro');
  const [tableOrName, setTableOrName] = useState('');
  const [sending, setSending] = useState(false);
  const [posError, setPosError] = useState('');

  // Live orders
  const [orders, setOrders] = useState<Order[]>([]);
  const [soundReady, setSoundReady] = useState(getAudioUnlockedState());
  const [alertFlash, setAlertFlash] = useState(false);
  const [selectedTimeByOrder, setSelectedTimeByOrder] = useState<Record<string, number>>({});
  const [chatOrder, setChatOrder] = useState<Order | null>(null);
  const [cancelModalOrder, setCancelModalOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const firstSnapshotRef = useRef(true);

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
    return () => unsub();
  }, []);

  const handleEnableSound = async () => {
    const ok = await unlockAudioEngine();
    setSoundReady(ok);
  };

  const activeCategories = useMemo(
    () => categories.filter((c) => c.active).sort((a, b) => a.order - b.order),
    [categories]
  );

  const visibleProducts = useMemo(() => {
    return products.filter((p) => {
      if (!p.active) return false;
      if (selectedCat !== 'all' && p.categoryId !== selectedCat) return false;
      return true;
    });
  }, [products, selectedCat]);

  const cartList: OrderItem[] = useMemo(() => {
    const list: OrderItem[] = [];
    for (const [id, qty] of Object.entries(posItems)) {
      if (qty <= 0) continue;
      const p = products.find((x) => x.id === id);
      if (p) {
        list.push({
          productId: p.id,
          name: p.name,
          price: p.price,
          qty,
          photoUrl: p.photoUrl,
        });
      }
    }
    return list;
  }, [posItems, products]);

  const posTotal = useMemo(
    () => cartList.reduce((sum, i) => sum + i.price * i.qty, 0),
    [cartList]
  );

  const addProductOneClick = (p: Product) => {
    if (p.stock <= 0) return;
    setPosItems((prev) => {
      const cur = prev[p.id] || 0;
      if (cur >= p.stock) return prev;
      return { ...prev, [p.id]: cur + 1 };
    });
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
          (orderType === 'mesa' ? 'Mesa' : orderType === 'levar' ? 'Balcão' : 'Entrega'),
        customerPhone: '',
        createdBy: currentUser.name,
        createdByRole: currentUser.role,
        deductStockImmediately: true,
      });

      await logAudit(
        'Pedido Balcão',
        currentUser,
        `${created.orderNumber} · ${formatMT(posTotal)} (${paymentMethod})`,
        created.id
      );

      setPosItems({});
      setTableOrName('');
    } catch (err: unknown) {
      setPosError((err as Error).message || 'Erro ao enviar');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmPayment = async (order: Order) => {
    const mins = selectedTimeByOrder[order.id] || 30;
    await confirmClientPaymentTransaction(order.id, mins, currentUser);
  };

  const handleRequestCancel = async () => {
    if (!cancelModalOrder || !cancelReason.trim()) return;
    await updateDoc(doc(db, 'orders', cancelModalOrder.id), {
      cancelRequested: true,
      cancelRequestBy: currentUser.name,
      cancelRequestReason: cancelReason.trim(),
      cancelRequestedAt: Date.now(),
    });
    await logAudit(
      'Pedir Cancelamento',
      currentUser,
      `${cancelModalOrder.orderNumber} · ${cancelReason.trim()}`,
      cancelModalOrder.id
    );
    setCancelModalOrder(null);
    setCancelReason('');
  };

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
      {/* Visual flash overlay */}
      {alertFlash && (
        <div className="fixed inset-0 z-50 pointer-events-none bg-[#FF5500] animate-alert-flash" />
      )}

      {/* Top Bar */}
      {!embeddedInOwner && (
        <header className="sticky top-0 z-30 h-14 bg-[#121318]/95 backdrop-blur-md border-b border-white/10 px-4">
          <div className="max-w-[1600px] mx-auto h-full flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo logoUrl={settings.logoUrl} name={settings.restaurantName} size="sm" />
              <span className="font-display font-bold text-white truncate">
                Balcão · {settings.restaurantName}
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {pendingBadgeCount > 0 && (
                <span className="min-w-[34px] h-9 px-2.5 rounded-xl bg-red-600 text-white font-mono-num text-sm font-bold flex items-center justify-center">
                  {pendingBadgeCount}
                </span>
              )}

              <button
                onClick={handleEnableSound}
                className={`min-h-[42px] px-3.5 rounded-xl font-bold text-xs flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  soundReady
                    ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-400'
                    : 'bg-[#FF5500] text-white animate-pulse'
                }`}
              >
                {soundReady ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                {soundReady ? 'Som Ativo' : 'Ativar Som'}
              </button>

              <button
                onClick={onLogout}
                className="min-h-[42px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white/80 flex items-center gap-1.5"
              >
                <LogOut className="w-4 h-4" />
                Sair
              </button>
            </div>
          </div>
        </header>
      )}

      {embeddedInOwner && (
        <div className="max-w-[1600px] mx-auto px-4 pt-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-white">Balcão</span>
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
            {soundReady ? 'Som Ativo' : 'Ativar Som'}
          </button>
        </div>
      )}

      {/* Main Split: POS Left + Live Orders Right */}
      <div className="max-w-[1600px] mx-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: POS Product Grid + Ticket Builder */}
        <div className="lg:col-span-7 space-y-4">
          {/* Categories */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              onClick={() => setSelectedCat('all')}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-bold whitespace-nowrap shrink-0 transition-colors ${
                selectedCat === 'all'
                  ? 'bg-[#FF5500] text-white'
                  : 'bg-[#121318] border border-white/10 text-white/70'
              }`}
            >
              Tudo
            </button>
            {activeCategories.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedCat(c.id)}
                className={`min-h-[44px] px-4 rounded-xl text-sm font-bold whitespace-nowrap shrink-0 transition-colors ${
                  selectedCat === c.id
                    ? 'bg-[#FF5500] text-white'
                    : 'bg-[#121318] border border-white/10 text-white/70'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          {/* Touch Product Buttons */}
          {visibleProducts.length === 0 ? (
            <div className="rounded-2xl bg-[#121318] border border-white/10 p-12 text-center text-white/50 text-sm">
              Sem produtos ainda
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {visibleProducts.map((p) => {
                const count = posItems[p.id] || 0;
                const lowStock = p.stock < 5;
                const out = p.stock <= 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={out}
                    onClick={() => addProductOneClick(p)}
                    className={`relative rounded-2xl bg-[#121318] border text-left overflow-hidden flex flex-col active:scale-95 transition-transform ${
                      out
                        ? 'opacity-40 border-white/5'
                        : count > 0
                          ? 'border-[#FF5500]'
                          : 'border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="aspect-[4/3] w-full bg-[#0B0C10] relative">
                      <ProductImage src={p.photoUrl} alt={p.name} />
                      {count > 0 && (
                        <span className="absolute top-2 right-2 min-w-[28px] h-7 px-2 rounded-lg bg-[#FF5500] text-white font-mono-num text-sm font-extrabold flex items-center justify-center shadow">
                          {count}
                        </span>
                      )}
                      {lowStock && (
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-red-600 text-white font-mono-num text-[11px] font-bold flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          {p.stock}
                        </span>
                      )}
                    </div>
                    <div className="p-3 space-y-1">
                      <p className="font-display text-sm font-bold text-white leading-tight line-clamp-2">
                        {p.name}
                      </p>
                      <p className="font-mono-num text-sm font-bold text-[#F4C462]">
                        {formatMT(p.price)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* POS Checkout Box */}
          <div className="rounded-2xl bg-[#121318] border border-white/10 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-display font-bold text-white">Novo Pedido</span>
              {cartList.length > 0 && (
                <button
                  onClick={() => setPosItems({})}
                  className="min-h-[36px] px-3 rounded-lg text-xs text-white/50 hover:text-red-400 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Limpar
                </button>
              )}
            </div>

            {cartList.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {cartList.map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-2 bg-[#08080A] rounded-xl px-3 py-2"
                  >
                    <span className="text-sm font-medium text-white truncate flex-1">
                      {item.name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() =>
                          setPosItems((prev) => {
                            const next = (prev[item.productId] || 0) - 1;
                            if (next <= 0) {
                              const c = { ...prev };
                              delete c[item.productId];
                              return c;
                            }
                            return { ...prev, [item.productId]: next };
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
                        onClick={() =>
                          setPosItems((prev) => ({
                            ...prev,
                            [item.productId]: (prev[item.productId] || 0) + 1,
                          }))
                        }
                        className="min-w-[34px] min-h-[34px] rounded-lg bg-[#FF5500] text-white flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Type: Mesa / Levar / Entrega */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'mesa' as OrderType, label: 'Mesa', Icon: Utensils },
                { key: 'levar' as OrderType, label: 'Levar', Icon: ShoppingBag },
                { key: 'entrega' as OrderType, label: 'Entrega', Icon: Truck },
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

            {/* Payment: Dinheiro / M-Pesa / e-Mola / mKesh */}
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
                  {m}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={tableOrName}
              onChange={(e) => setTableOrName(e.target.value)}
              placeholder={orderType === 'mesa' ? 'Nº Mesa (opcional)' : 'Nome Cliente (opcional)'}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF5500]"
            />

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
                {sending ? 'A enviar...' : 'ENVIAR'}
              </span>
              <span className="font-mono-num text-[#F4C462]">{formatMT(posTotal)}</span>
            </button>
          </div>
        </div>

        {/* Right: Real-time Orders Feed */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white">
              Pedidos Ativos ({activeQueue.length})
            </h2>
          </div>

          {activeQueue.length === 0 ? (
            <div className="rounded-2xl bg-[#121318] border border-white/10 p-10 text-center text-white/45 text-sm">
              Sem pedidos ativos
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
                      <span className="capitalize">{order.type}</span>
                      <span>·</span>
                      <span>{order.paymentMethod}</span>
                      {order.deliveryZone && (
                        <>
                          <span>·</span>
                          <span className="text-[#0EA5E9]">{order.deliveryZone}</span>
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

                    {/* Payment Confirmation + Time Picker for Client Online Orders */}
                    {isWaitingPay && (
                      <div className="rounded-xl bg-[#08080A] border border-[#FF5500]/40 p-3 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#FF5500]">
                            {order.paymentStatus === 'confirmar'
                              ? 'Cliente clicou: Já Paguei!'
                              : 'Aguarda pagamento'}
                          </span>
                          <span className="flex items-center gap-1 text-white/60">
                            <Clock className="w-3.5 h-3.5" />
                            Tempo:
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
                              {m} min
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleConfirmPayment(order)}
                          className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-4 h-4" />
                          Confirmar Pago
                        </button>
                      </div>
                    )}

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setChatOrder(order)}
                        className="min-h-[42px] px-3.5 rounded-xl bg-[#0EA5E9]/15 hover:bg-[#0EA5E9]/25 text-[#0EA5E9] text-xs font-bold flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Chat
                      </button>

                      {order.status === 'pronto' && order.type === 'entrega' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc(doc(db, 'orders', order.id), { status: 'a_caminho' })
                          }
                          className="min-h-[42px] px-3.5 rounded-xl bg-[#0EA5E9] text-white text-xs font-bold"
                        >
                          A Caminho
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
                          Entregue
                        </button>
                      )}

                      {order.cancelRequested ? (
                        <span className="text-xs text-[#F4C462] font-semibold px-2">
                          Cancelamento pedido
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCancelModalOrder(order)}
                          className="min-h-[42px] px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-bold flex items-center gap-1 ml-auto"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Cancelar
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

      {/* Chat Drawer */}
      {chatOrder && (
        <ChatDrawer
          order={chatOrder}
          currentUser={currentUser}
          roleView="balcao"
          onClose={() => setChatOrder(null)}
        />
      )}

      {/* Cancel Request Modal (Balcão requests, Dono approves) */}
      {cancelModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#121318] border border-white/10 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white">
              Pedir Cancelamento {cancelModalOrder.orderNumber}
            </h3>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Motivo (ex: Cliente desistiu)"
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
                Voltar
              </button>
              <button
                type="button"
                disabled={!cancelReason.trim()}
                onClick={handleRequestCancel}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 disabled:opacity-40 text-white text-sm font-bold"
              >
                Pedir ao Dono
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
