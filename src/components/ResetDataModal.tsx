import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw, Trash2, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { getFriendlyErrorMessage, ResetDataOptions, resetSalesAndCounters } from '../lib/backend';
import { useLang } from '../lib/i18n';
import { UserProfile } from '../types';

interface ResetDataModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  statsPreview: {
    ordersCount: number;
    revenueMT: string;
    closesCount: number;
    soldPieces: number;
  };
}

export function ResetDataModal({
  open,
  onClose,
  currentUser,
  statsPreview,
}: ResetDataModalProps) {
  const { t } = useLang();
  const [options, setOptions] = useState<ResetDataOptions>({
    resetOrders: true,
    resetDailyCloses: true,
    resetChickenSold: true,
    zeroChickenStock: false,
    resetAuditLogs: false,
  });
  const [confirmedCheck, setConfirmedCheck] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [doneResult, setDoneResult] = useState<{
    ordersDeleted: number;
    closesDeleted: number;
    logsDeleted: number;
  } | null>(null);

  const hasAnySelected =
    options.resetOrders ||
    options.resetDailyCloses ||
    options.resetChickenSold ||
    options.zeroChickenStock ||
    options.resetAuditLogs;

  const canExecute =
    hasAnySelected && confirmedCheck && confirmWord.trim().toUpperCase() === 'RESET' && !loading;

  const handleClose = () => {
    if (loading) return;
    setConfirmedCheck(false);
    setConfirmWord('');
    setError('');
    setDoneResult(null);
    onClose();
  };

  const handleConfirm = async () => {
    if (!canExecute) return;
    setLoading(true);
    setError('');
    try {
      const res = await resetSalesAndCounters(options, currentUser);
      setDoneResult(res);
    } catch (err: unknown) {
      setError(getFriendlyErrorMessage(err, 'Erro ao resetar dados. Verifica a conexão.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            className="w-full sm:max-w-md bg-[#111217] border border-red-500/35 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl shadow-red-950/50"
          >
            {/* Top accent bar */}
            <div className="h-1.5 w-full bg-gradient-to-r from-[#FF5500] via-red-600 to-[#F4C462]" />

            <div className="p-5 sm:p-6 space-y-5 max-h-[88vh] overflow-y-auto">
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-red-500/15 border border-red-500/40 flex items-center justify-center shrink-0">
                    {doneResult ? (
                      <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="w-6 h-6 text-red-400" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-extrabold text-white leading-tight">
                      {doneResult ? t('resetSuccess') : t('resetModalTitle')}
                    </h3>
                    {!doneResult && (
                      <p className="text-xs text-white/55 mt-0.5">{t('resetModalSubtitle')}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleClose}
                  className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center shrink-0 disabled:opacity-40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {doneResult ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-2xl bg-[#08080A] border border-white/10 p-3 text-center">
                      <p className="font-mono-num text-xl font-extrabold text-[#F4C462]">
                        {doneResult.ordersDeleted}
                      </p>
                      <p className="text-[11px] text-white/55 mt-0.5">{t('orders')}</p>
                    </div>
                    <div className="rounded-2xl bg-[#08080A] border border-white/10 p-3 text-center">
                      <p className="font-mono-num text-xl font-extrabold text-[#0EA5E9]">
                        {doneResult.closesDeleted}
                      </p>
                      <p className="text-[11px] text-white/55 mt-0.5">Fechos</p>
                    </div>
                    <div className="rounded-2xl bg-[#08080A] border border-white/10 p-3 text-center">
                      <p className="font-mono-num text-xl font-extrabold text-[#FF5500]">
                        {doneResult.logsDeleted}
                      </p>
                      <p className="text-[11px] text-white/55 mt-0.5">Logs</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-display font-bold text-sm"
                  >
                    {t('understood')}
                  </button>
                </div>
              ) : (
                <>
                  {/* Current snapshot strip */}
                  <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#08080A] border border-white/10 p-3 text-center">
                    <div>
                      <p className="text-[10px] text-white/45 uppercase">{t('total')}</p>
                      <p className="font-mono-num text-xs font-extrabold text-[#F4C462] mt-0.5 truncate">
                        {statsPreview.revenueMT}
                      </p>
                    </div>
                    <div className="border-x border-white/10">
                      <p className="text-[10px] text-white/45 uppercase">{t('orders')}</p>
                      <p className="font-mono-num text-xs font-extrabold text-white mt-0.5">
                        {statsPreview.ordersCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-white/45 uppercase">{t('soldPieces')}</p>
                      <p className="font-mono-num text-xs font-extrabold text-[#FF5500] mt-0.5">
                        {statsPreview.soldPieces}
                      </p>
                    </div>
                  </div>

                  {/* Selectable reset options */}
                  <div className="space-y-2">
                    {[
                      {
                        key: 'resetOrders' as const,
                        label: t('resetOrdersOpt'),
                        meta: `${statsPreview.ordersCount}`,
                      },
                      {
                        key: 'resetDailyCloses' as const,
                        label: t('resetClosesOpt'),
                        meta: `${statsPreview.closesCount}`,
                      },
                      {
                        key: 'resetChickenSold' as const,
                        label: t('resetChickenSoldOpt'),
                        meta: `${statsPreview.soldPieces}`,
                      },
                      {
                        key: 'zeroChickenStock' as const,
                        label: t('resetChickenAllOpt'),
                        meta: '',
                      },
                      {
                        key: 'resetAuditLogs' as const,
                        label: t('resetLogsOpt'),
                        meta: '',
                      },
                    ].map(({ key, label, meta }) => (
                      <label
                        key={key}
                        className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 cursor-pointer transition-colors ${
                          options[key]
                            ? 'bg-red-500/10 border-red-500/45 text-white'
                            : 'bg-[#08080A] border-white/10 text-white/65 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={options[key]}
                            onChange={(e) =>
                              setOptions((prev) => ({
                                ...prev,
                                [key]: e.target.checked,
                                ...(key === 'zeroChickenStock' && e.target.checked
                                  ? { resetChickenSold: true }
                                  : {}),
                              }))
                            }
                            className="w-4 h-4 accent-[#FF5500] shrink-0"
                          />
                          <span className="text-xs font-semibold truncate">{label}</span>
                        </span>
                        {meta && (
                          <span className="font-mono-num text-[11px] font-bold text-[#F4C462] shrink-0">
                            {meta}
                          </span>
                        )}
                      </label>
                    ))}
                  </div>

                  {/* Safety double confirmation */}
                  <div className="space-y-3 pt-1">
                    <label className="flex items-center gap-2.5 text-xs font-semibold text-white/80 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={confirmedCheck}
                        onChange={(e) => setConfirmedCheck(e.target.checked)}
                        className="w-4 h-4 accent-red-500 shrink-0"
                      />
                      <span>{t('resetConfirmCheck')}</span>
                    </label>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-white/55 block">
                        {t('resetTypeHint')}
                      </label>
                      <input
                        type="text"
                        value={confirmWord}
                        onChange={(e) => setConfirmWord(e.target.value)}
                        placeholder="RESET"
                        className="w-full min-h-[46px] px-4 rounded-2xl bg-[#08080A] border border-white/15 font-mono-num text-sm font-extrabold tracking-widest text-white placeholder:text-white/25 focus:outline-none focus:border-red-500 uppercase"
                      />
                    </div>
                  </div>

                  {error && (
                    <p className="text-xs font-semibold text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
                      {error}
                    </p>
                  )}

                  {/* Actions */}
                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleClose}
                      className="flex-1 min-h-[48px] rounded-2xl bg-white/5 hover:bg-white/10 text-white text-sm font-bold disabled:opacity-40"
                    >
                      {t('cancel')}
                    </button>
                    <button
                      type="button"
                      disabled={!canExecute}
                      onClick={handleConfirm}
                      className="flex-1 min-h-[48px] rounded-2xl bg-gradient-to-r from-red-600 to-[#FF5500] hover:from-red-500 hover:to-[#E04B00] disabled:opacity-35 disabled:cursor-not-allowed text-white font-display font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          {t('resetting')}
                        </>
                      ) : (
                        <>
                          {options.resetOrders ? (
                            <Trash2 className="w-4 h-4" />
                          ) : (
                            <RotateCcw className="w-4 h-4" />
                          )}
                          {t('resetConfirmBtn')}
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
