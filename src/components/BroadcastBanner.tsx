import React, { useEffect, useRef, useState } from 'react';
import { Megaphone, Check } from 'lucide-react';
import {
  acknowledgeBroadcast,
  collection,
  db,
  formatTime,
  limit,
  onSnapshot,
  orderBy,
  query,
} from '../lib/backend';
import { useLang } from '../lib/i18n';
import { playLoudOrderAlert, sendSystemBroadcastNotification } from '../lib/sound';
import { BroadcastMessage, UserRole } from '../types';

interface BroadcastBannerProps {
  role: UserRole;
  actorName: string;
  actorId: string;
}

export function BroadcastBanner({ role, actorName, actorId }: BroadcastBannerProps) {
  const { t } = useLang();
  const [broadcasts, setBroadcasts] = useState<BroadcastMessage[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`ppt_dismissed_bc_${actorId}`);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const knownRef = useRef<Set<string>>(new Set());
  const firstRef = useRef(true);

  useEffect(() => {
    const q = query(collection(db, 'broadcasts'), orderBy('createdAt', 'desc'), limit(15));
    const unsub = onSnapshot(q, (snap) => {
      const all: BroadcastMessage[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<BroadcastMessage, 'id'>),
      }));

      const relevant = all.filter((b) => {
        if (role === 'dono') return false;
        if (b.target === 'todos') return true;
        if (b.target === 'equipa' && (role === 'balcao' || role === 'cozinha')) return true;
        if (b.target === 'balcao' && role === 'balcao') return true;
        if (b.target === 'cozinha' && role === 'cozinha') return true;
        return false;
      });

      if (firstRef.current) {
        relevant.forEach((b) => knownRef.current.add(b.id));
        firstRef.current = false;
      } else {
        const fresh = relevant.filter((b) => !knownRef.current.has(b.id));
        relevant.forEach((b) => knownRef.current.add(b.id));
        if (fresh.length > 0) {
          playLoudOrderAlert();
          sendSystemBroadcastNotification(fresh[0].text);
        }
      }

      setBroadcasts(relevant);
    });
    return () => unsub();
  }, [role]);

  const active = broadcasts.find((b) => !dismissedIds.includes(b.id));
  if (!active) return null;

  const handleDismiss = async () => {
    const next = [...dismissedIds, active.id].slice(-40);
    setDismissedIds(next);
    try {
      localStorage.setItem(`ppt_dismissed_bc_${actorId}`, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (role !== 'cliente' && actorName) {
      acknowledgeBroadcast(active.id, actorName).catch(() => {});
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto px-2.5 sm:px-4 pt-2.5">
      <div className="rounded-2xl bg-gradient-to-r from-[#FF5500]/25 via-[#F4C462]/15 to-[#0EA5E9]/20 border border-[#F4C462]/55 px-3.5 py-2.5 flex items-center justify-between gap-2.5 shadow-lg">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#F4C462] text-[#08080A] flex items-center justify-center shrink-0">
            <Megaphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#F4C462]">
              <span>{t('announcement')}</span>
              <span className="text-white/40 font-mono-num">· {formatTime(active.createdAt)}</span>
            </div>
            <p className="text-xs sm:text-sm font-bold text-white leading-snug break-words">
              {active.text}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="min-h-[36px] px-3 rounded-xl bg-[#F4C462] hover:bg-[#E5B552] text-[#08080A] text-[11px] font-extrabold flex items-center gap-1 shrink-0 whitespace-nowrap active:scale-95 transition-transform"
        >
          <Check className="w-3.5 h-3.5" />
          <span>{t('dismiss')}</span>
        </button>
      </div>
    </div>
  );
}
