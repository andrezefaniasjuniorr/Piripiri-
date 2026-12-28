import React, { useEffect, useRef, useState } from 'react';
import { X, Send, Clock, Check, MessageCircle } from 'lucide-react';
import {
  doc,
  onSnapshot,
  updateDoc,
  db,
  sendChatMessage,
  formatTime,
} from '../lib/backend';
import { useLang } from '../lib/i18n';
import { playChatPing } from '../lib/sound';
import { ChatDoc, ChatMessage, Order, UserProfile } from '../types';

interface ChatDrawerProps {
  order: Order;
  currentUser: UserProfile;
  roleView: 'cliente' | 'balcao' | 'dono';
  onClose: () => void;
}

export function ChatDrawer({ order, currentUser, roleView, onClose }: ChatDrawerProps) {
  const { t, lang } = useLang();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const prevLenRef = useRef<number>(0);

  const itemsSummary = order.items.map((i) => `${i.qty}x ${i.name}`).join(' · ');

  useEffect(() => {
    setMessages([]);
    setText('');
    setErrorMsg('');
    prevLenRef.current = 0;

    const unsub = onSnapshot(
      doc(db, 'chats', order.id),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as ChatDoc;
          const list = data.messages || [];
          if (prevLenRef.current > 0 && list.length > prevLenRef.current) {
            const last = list[list.length - 1];
            if (last.from !== roleView) {
              playChatPing();
            }
          }
          prevLenRef.current = list.length;
          setMessages(list);
        } else {
          prevLenRef.current = 0;
          setMessages([]);
        }
      },
      () => {
        setErrorMsg(t('chatSendError'));
      }
    );
    return () => unsub();
  }, [order.id, roleView, t]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (
    customText?: string,
    extra?: { actionType?: 'time_offer' | 'time_accepted'; offeredMinutes?: number }
  ) => {
    const content = (customText ?? text).trim();
    if (!content || sending) return;
    setSending(true);
    setErrorMsg('');
    try {
      await sendChatMessage(order.id, order.customerId, {
        from: roleView,
        senderName: currentUser.name,
        text: content,
        ...extra,
      });
      if (!customText) setText('');
    } catch {
      setErrorMsg(t('chatSendError'));
    } finally {
      setSending(false);
    }
  };

  const handleOfferTime = async (minutes: number) => {
    await updateDoc(doc(db, 'orders', order.id), {
      estimatedTime: minutes,
    });
    const txt = lang === 'en' ? `Accepted, ${minutes} min` : `Aceito, ${minutes} min`;
    await handleSend(txt, {
      actionType: 'time_offer',
      offeredMinutes: minutes,
    });
  };

  const handleAcceptTime = async (minutes: number) => {
    await updateDoc(doc(db, 'orders', order.id), {
      estimatedTime: minutes,
    });
    const txt = lang === 'en' ? `Ok, ${minutes} min` : `Ok, ${minutes} min`;
    await handleSend(txt, {
      actionType: 'time_accepted',
      offeredMinutes: minutes,
    });
  };

  const clientQuickChips = [t('noSpicy'), t('extraSpicy'), t('arriving'), t('okThanks')];
  const staffQuickChips = [t('noSpicyOk'), t('almostReady'), t('outNow')];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-[#121318] border border-white/10 rounded-t-3xl sm:rounded-2xl flex flex-col max-h-[82vh] overflow-hidden shadow-2xl">
        {/* Header showing exact order number + product names */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 bg-[#161820]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FF5500]/15 text-[#FF5500] flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono-num font-bold text-[#F4C462]">{order.orderNumber}</span>
                <span className="text-sm font-semibold text-white truncate">
                  {roleView === 'cliente' ? t('counter') : order.customerName}
                </span>
              </div>
              <p className="text-[11px] text-white/60 truncate">{itemsSummary}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label={t('back')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white/60 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#0B0C10]">
          {messages.length === 0 && (
            <div className="text-center py-8 text-white/40 text-sm">{t('noMessages')}</div>
          )}
          {messages.map((msg) => {
            const isMine = msg.from === roleView;
            return (
              <div key={msg.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-sm ${
                    isMine
                      ? 'bg-[#FF5500] text-white rounded-br-sm'
                      : 'bg-[#1A1D26] text-[#F5F5F0] border border-white/10 rounded-bl-sm'
                  }`}
                >
                  {!isMine && msg.senderName && (
                    <p className="text-[10px] font-bold text-[#F4C462] mb-0.5">{msg.senderName}</p>
                  )}
                  <p className="leading-snug">{msg.text}</p>
                  {msg.actionType === 'time_offer' &&
                    msg.offeredMinutes &&
                    roleView === 'cliente' && (
                      <button
                        onClick={() => handleAcceptTime(msg.offeredMinutes!)}
                        className="mt-2 w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F4C462] text-[#08080A] font-semibold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                      >
                        <Check className="w-4 h-4" />
                        {t('acceptTime')}
                      </button>
                    )}
                </div>
                <span className="text-[11px] text-white/40 mt-1 px-1 font-mono-num">
                  {formatTime(msg.time)}
                </span>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {errorMsg && (
          <div className="px-3 py-2 bg-red-950/60 border-t border-red-500/30 text-xs font-semibold text-red-300 text-center">
            {errorMsg}
          </div>
        )}

        {/* Staff Time Offer Bar */}
        {roleView !== 'cliente' && (
          <div className="px-3 pt-2.5 pb-1 bg-[#121318] border-t border-white/5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <span className="text-xs text-white/50 flex items-center gap-1 shrink-0 mr-1">
              <Clock className="w-3.5 h-3.5 text-[#F4C462]" />
              {t('timeLabel')}:
            </span>
            {[20, 30, 45].map((mins) => (
              <button
                key={mins}
                onClick={() => handleOfferTime(mins)}
                className="min-h-[36px] px-3 rounded-lg bg-[#0EA5E9]/15 text-[#0EA5E9] hover:bg-[#0EA5E9]/25 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                {mins}m
              </button>
            ))}
          </div>
        )}

        {/* Quick Chips */}
        <div className="px-3 py-2 bg-[#121318] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(roleView === 'cliente' ? clientQuickChips : staffQuickChips).map((chip) => (
            <button
              key={chip}
              onClick={() => handleSend(chip)}
              className="min-h-[36px] px-3 rounded-lg bg-white/5 hover:bg-white/10 text-white/80 text-xs whitespace-nowrap shrink-0 transition-colors"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-3 bg-[#161820] border-t border-white/10 flex items-center gap-2"
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('writePlaceholder')}
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#0B0C10] border border-white/10 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF5500]"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            aria-label={t('send')}
            className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-[#FF5500] disabled:opacity-40 text-white flex items-center justify-center active:scale-95 transition-transform"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
