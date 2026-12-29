let audioCtx: AudioContext | null = null;
let wakeLockSentinel: WakeLockSentinel | null = null;
let keepAliveAudio: HTMLAudioElement | null = null;
let isAudioUnlocked = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  return audioCtx;
}

// Tiny silent WAV data URI for MediaSession keep-alive so minimized devices keep audio channel warm
const SILENT_WAV_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function unlockAudioEngine(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }

    if (!keepAliveAudio) {
      keepAliveAudio = new Audio(SILENT_WAV_URI);
      keepAliveAudio.loop = true;
      keepAliveAudio.volume = 0.01;
    }
    await keepAliveAudio.play().catch(() => {});

    if ('Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Ignore if browser blocks
      }
    }

    if ('wakeLock' in navigator && !wakeLockSentinel) {
      navigator.wakeLock
        .request('screen')
        .then((sentinel) => {
          wakeLockSentinel = sentinel;
          sentinel.addEventListener('release', () => {
            wakeLockSentinel = null;
          });
        })
        .catch(() => {});
    }

    isAudioUnlocked = true;
    playTestChime();

    // Send a quick confirmation notification if permission granted
    if ('Notification' in window && Notification.permission === 'granted') {
      sendSystemBackgroundNotification({
        title: 'Peri Peri Chicken Tofo',
        body: 'Alertas ativos em segundo plano!',
        tag: 'periperi-alerts-active',
        urgent: false,
      });
    }

    return true;
  } catch {
    return false;
  }
}

export function getAudioUnlockedState(): boolean {
  return isAudioUnlocked;
}

export function playTestChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(660, now);
  osc.frequency.setValueAtTime(880, now + 0.09);
  gain.gain.setValueAtTime(0.28, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.26);
}

export function playLoudOrderAlert(): void {
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate([320, 100, 320, 100, 500]);
    }

    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, ctx.currentTime);
    compressor.ratio.setValueAtTime(12, ctx.currentTime);
    compressor.connect(ctx.destination);

    // Three sharp, unmistakable restaurant bell/alarm bursts
    const pattern = [
      { start: 0.0, freq: 987.77, dur: 0.16 }, // B5
      { start: 0.17, freq: 1318.51, dur: 0.22 }, // E6
      { start: 0.45, freq: 987.77, dur: 0.16 },
      { start: 0.62, freq: 1318.51, dur: 0.24 },
      { start: 0.92, freq: 1567.98, dur: 0.38 }, // G6
    ];

    const baseTime = ctx.currentTime;
    pattern.forEach(({ start, freq, dur }) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, baseTime + start);
      osc2.frequency.setValueAtTime(freq * 1.5, baseTime + start);

      gain.gain.setValueAtTime(0.01, baseTime + start);
      gain.gain.linearRampToValueAtTime(0.65, baseTime + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, baseTime + start + dur);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(compressor);

      osc1.start(baseTime + start);
      osc2.start(baseTime + start);
      osc1.stop(baseTime + start + dur + 0.02);
      osc2.stop(baseTime + start + dur + 0.02);
    });
  } catch {
    // Ignore audio context block before user gesture
  }
}

export function playChatPing(): void {
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate([120, 60, 160]);
    }
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1174.66, now + 0.08);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  } catch {
    // Ignore
  }
}

export interface BgNotificationParams {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  urgent?: boolean;
}

export function sendSystemBackgroundNotification({
  title,
  body,
  tag,
  url = '/',
  urgent = true,
}: BgNotificationParams): void {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const notifTag = tag || `periperi-${Date.now()}`;
    const options: NotificationOptions & {
      vibrate?: number[];
      renotify?: boolean;
      timestamp?: number;
    } = {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: notifTag,
      renotify: true,
      silent: false,
      requireInteraction: urgent,
      timestamp: Date.now(),
      vibrate: urgent ? [350, 100, 350, 100, 500] : [180, 80, 220],
      data: { url },
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((registration) => {
          if (registration.active) {
            registration.active.postMessage({
              type: 'SHOW_BG_NOTIFICATION',
              payload: { title, body, tag: notifTag, url, urgent },
            });
          } else {
            return registration.showNotification(title, options);
          }
        })
        .catch(() => {
          new Notification(title, options);
        });
      return;
    }

    new Notification(title, options);
  } catch {
    // Ignore
  }
}

export function sendSystemOrderNotification(orderNumber: string, summary: string): void {
  sendSystemBackgroundNotification({
    title: `Novo Pedido ${orderNumber}`,
    body: summary,
    tag: `order-${orderNumber}-${Date.now()}`,
    urgent: true,
  });
}

export function sendSystemMessageNotification(senderName: string, text: string, orderNumber?: string): void {
  sendSystemBackgroundNotification({
    title: orderNumber ? `Mensagem ${orderNumber} · ${senderName}` : `Nova Mensagem · ${senderName}`,
    body: text,
    tag: `msg-${orderNumber || 'chat'}-${Date.now()}`,
    urgent: false,
  });
}

export function sendSystemBroadcastNotification(text: string): void {
  sendSystemBackgroundNotification({
    title: 'Aviso · Peri Peri Chicken Tofo',
    body: text,
    tag: `notice-${Date.now()}`,
    urgent: true,
  });
}

export function sendSystemStatusNotification(orderNumber: string, statusLabel: string): void {
  sendSystemBackgroundNotification({
    title: `Pedido ${orderNumber}`,
    body: statusLabel,
    tag: `status-${orderNumber}-${Date.now()}`,
    urgent: false,
  });
}
