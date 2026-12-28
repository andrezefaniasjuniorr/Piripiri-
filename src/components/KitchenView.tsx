import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, LogOut, Flame, Check, Clock, MessageSquareText } from 'lucide-react';
import {
  collection,
  db,
  onSnapshot,
  query,
  where,
  updateDoc,
  doc,
  logAudit,
} from '../lib/backend';
import { LangSwitchButton, useLang } from '../lib/i18n';
import {
  getAudioUnlockedState,
  playLoudOrderAlert,
  sendSystemOrderNotification,
  unlockAudioEngine,
} from '../lib/sound';
import { Order, RestaurantSettings, UserProfile } from '../types';

interface KitchenViewProps {
  settings: RestaurantSettings;
  currentUser: UserProfile;
  onLogout: () => void;
  embeddedInOwner?: boolean;
}

export function KitchenView({
  settings,
  currentUser,
  onLogout,
  embeddedInOwner = false,
}: KitchenViewProps) {
  const { t } = useLang();
  const [orders, setOrders] = useState<Order[]>([]);
  const [soundReady, setSoundReady] = useState(getAudioUnlockedState());
  const [alertFlash, setAlertFlash] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  const knownIdsRef = useRef<Set<string>>(new Set());
  const firstRef = useRef(true);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'orders'), where('paymentStatus', '==', 'pago'));
    const unsub = onSnapshot(q, (snap) => {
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
          sendSystemOrderNotification(
            fresh[0].orderNumber,
            fresh[0].items.map((i) => `${i.qty}x ${i.name}`).join(', ')
          );
        }
      }

      setOrders(all);
    });
    return () => unsub();
  }, []);

  const handleEnableSound = async () => {
    const ok = await unlockAudioEngine();
    setSoundReady(ok);
  };

  const handleAdvanceStatus = async (order: Order, nextStatus: 'a_preparar' | 'pronto') => {
    await updateDoc(doc(db, 'orders', order.id), {
      status: nextStatus,
    });
    await logAudit(
      `Cozinha ${nextStatus === 'a_preparar' ? 'Aceitou' : 'Pronto'}`,
      currentUser,
      order.orderNumber,
      order.id
    );
  };

  const newCount = orders.filter((o) => o.status === 'recebido').length;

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
        <header className="sticky top-0 z-30 h-16 bg-[#0E0F14] border-b border-white/10 px-4">
          <div className="max-w-[1600px] mx-auto h-full flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Flame className="w-6 h-6 text-[#FF5500] shrink-0" />
              <span className="font-display text-base sm:text-lg font-extrabold text-white truncate">
                {t('kitchen')} · {settings.restaurantName}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <LangSwitchButton />
              {newCount > 0 && (
                <span className="min-w-[36px] h-10 px-2.5 rounded-xl bg-red-600 text-white font-mono-num text-base font-extrabold flex items-center justify-center">
                  {newCount}
                </span>
              )}

              <button
                onClick={handleEnableSound}
                className={`min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 ${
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
                className="min-h-[44px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-white/80 flex items-center gap-1.5"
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
          <span className="text-sm font-bold text-white">
            {t('kitchen')} ({orders.length})
          </span>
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

      <main className="max-w-[1600px] mx-auto p-4 sm:p-6">
        {orders.length === 0 ? (
          <div className="rounded-3xl bg-[#0E0F14] border border-white/10 py-24 text-center">
            <Flame className="w-14 h-14 text-white/15 mx-auto mb-4" />
            <p className="font-display text-2xl font-bold text-white/40">
              {t('noKitchenOrders')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {orders.map((order) => {
              const elapsedMs = Math.max(0, nowTick - order.createdAt);
              const elapsedMins = Math.floor(elapsedMs / 60000);
              const elapsedSecs = Math.floor((elapsedMs % 60000) / 1000);
              const timerStr = `${String(elapsedMins).padStart(2, '0')}:${String(elapsedSecs).padStart(2, '0')}`;
              const isOver40 = elapsedMins >= 40 && order.status !== 'pronto';

              return (
                <div
                  key={order.id}
                  className={`rounded-3xl border-2 p-6 flex flex-col justify-between gap-6 transition-colors ${
                    isOver40
                      ? 'bg-[#2A0B0B] border-red-500 animate-kitchen-urgent'
                      : order.status === 'recebido'
                        ? 'bg-[#17120C] border-[#FF5500]'
                        : order.status === 'a_preparar'
                          ? 'bg-[#0C1520] border-[#0EA5E9]'
                          : 'bg-[#0B1B13] border-emerald-500'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono-num text-4xl font-extrabold text-[#F4C462] tracking-tight">
                        {order.orderNumber}
                      </span>
                      <span
                        className={`font-mono-num text-xl font-bold flex items-center gap-1.5 ${
                          isOver40 ? 'text-red-400' : 'text-white/75'
                        }`}
                      >
                        <Clock className="w-5 h-5" />
                        {timerStr}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-bold text-white/60 uppercase tracking-wider">
                      <span>
                        {order.type === 'mesa'
                          ? `${t('table')} · ${order.customerName}`
                          : order.type === 'levar'
                            ? t('pickup')
                            : t('delivery')}
                      </span>
                      {order.createdByRole !== 'cliente' && order.createdBy && (
                        <span className="text-xs text-[#0EA5E9] font-semibold normal-case tracking-normal">
                          · {t('cashierLabel')}: {order.createdBy}
                        </span>
                      )}
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-white/10">
                      {order.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="font-display text-2xl sm:text-3xl font-extrabold text-white leading-tight"
                        >
                          <span className="text-[#FF5500] font-mono-num mr-2">{item.qty}x</span>
                          {item.name}
                        </div>
                      ))}
                    </div>

                    {order.kitchenNote && (
                      <div className="rounded-2xl bg-[#F4C462]/15 border-2 border-[#F4C462] p-3.5 flex items-start gap-2.5">
                        <MessageSquareText className="w-6 h-6 text-[#F4C462] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#F4C462]">
                            {t('noteForKitchen')}
                          </p>
                          <p className="font-display text-lg sm:text-xl font-extrabold text-white leading-snug break-words">
                            {order.kitchenNote}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="pt-2">
                    {order.status === 'recebido' && (
                      <button
                        type="button"
                        onClick={() => handleAdvanceStatus(order, 'a_preparar')}
                        className="w-full min-h-[64px] rounded-2xl bg-[#FF5500] hover:bg-[#E04B00] text-white font-display text-2xl font-extrabold active:scale-95 transition-transform"
                      >
                        {t('accept')}
                      </button>
                    )}

                    {order.status === 'a_preparar' && (
                      <div className="space-y-2">
                        <div className="text-center text-sm font-bold text-[#0EA5E9]">
                          {t('preparing')}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAdvanceStatus(order, 'pronto')}
                          className="w-full min-h-[64px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-display text-2xl font-extrabold flex items-center justify-center gap-2 active:scale-95 transition-transform"
                        >
                          <Check className="w-7 h-7" />
                          {t('ready')}
                        </button>
                      </div>
                    )}

                    {order.status === 'pronto' && (
                      <div className="w-full min-h-[58px] rounded-2xl bg-emerald-500/20 border border-emerald-500 text-emerald-300 font-display text-xl font-extrabold flex items-center justify-center gap-2">
                        <Check className="w-6 h-6" />
                        {t('ready')}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
