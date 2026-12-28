import React, { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useLang } from '../lib/i18n';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';

export function PWAInstallFloatingCard() {
  const { t } = useLang();
  const { isInstalled, isIOS, bannerDismissed, promptInstall, dismissBanner } = usePWAInstall();
  const [showManualModal, setShowManualModal] = useState(false);

  // Single unobtrusive floating install card — hidden once installed or dismissed
  if (isInstalled || bannerDismissed) {
    return null;
  }

  const handleInstall = async () => {
    const res = await promptInstall();
    if (res === 'manual') {
      setShowManualModal(true);
    }
  };

  return (
    <>
      <div className="fixed bottom-20 right-3 sm:bottom-5 sm:right-5 z-30 flex items-center gap-2 rounded-2xl bg-[#121318]/95 backdrop-blur-md border border-[#FF6B00]/45 shadow-2xl shadow-black/60 pl-2 pr-1.5 py-1.5 max-w-[260px]">
        <img
          src="/pwa-192x192.png"
          alt="Peri Peri Tofo"
          className="w-8 h-8 rounded-xl shrink-0 border border-white/10"
        />
        <button
          type="button"
          onClick={handleInstall}
          className="h-8 px-2.5 rounded-xl bg-[#FF6B00] hover:bg-[#E05D00] text-white text-[11px] font-extrabold flex items-center gap-1.5 whitespace-nowrap active:scale-[0.97] transition-transform"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{t('installApp')}</span>
        </button>
        <button
          type="button"
          onClick={dismissBanner}
          aria-label={t('cancel')}
          className="w-7 h-7 rounded-lg text-white/50 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {showManualModal && (
        <InstallGuideModal isIOS={isIOS} onClose={() => setShowManualModal(false)} />
      )}
    </>
  );
}

export function OfflineBanner() {
  const { t } = useLang();
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="bg-red-950/90 border-b border-red-500/40 px-3 py-2 flex items-center justify-center gap-2 text-xs font-bold text-red-200"
    >
      <WifiOff className="w-4 h-4 text-red-400 shrink-0" />
      <span>{t('noInternet')}</span>
      <span aria-hidden="true" className="text-red-400/60">·</span>
      <span className="text-white/75 font-medium">{t('offlineMenuNotice')}</span>
    </div>
  );
}

function InstallGuideModal({
  isIOS,
  onClose,
}: {
  isIOS: boolean;
  onClose: () => void;
}) {
  const { t } = useLang();

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-[#121318] border border-white/15 p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="Peri Peri Tofo"
              className="w-10 h-10 rounded-xl border border-white/10"
            />
            <h3 className="font-display text-base font-bold text-white">
              {isIOS ? t('iosInstallTitle') : t('installApp')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white/5 text-white/60 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <div className="space-y-2.5 text-sm text-white/85">
            <div className="flex items-center gap-3 rounded-2xl bg-[#08080A] border border-white/10 p-3">
              <Share className="w-5 h-5 text-[#0EA5E9] shrink-0" />
              <span className="font-semibold">1. {t('iosStep1')}</span>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-[#08080A] border border-white/10 p-3">
              <PlusSquare className="w-5 h-5 text-[#FF6B00] shrink-0" />
              <span className="font-semibold">2. {t('iosStep2')}</span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl bg-[#08080A] border border-white/10 p-3.5 text-sm text-white/85">
            <Smartphone className="w-5 h-5 text-[#FF6B00] shrink-0" />
            <span className="font-semibold">{t('androidMenuHint')}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl bg-[#FF6B00] hover:bg-[#E05D00] text-white font-bold text-sm"
        >
          {t('understood')}
        </button>
      </div>
    </div>
  );
}
