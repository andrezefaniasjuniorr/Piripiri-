import React, { useState } from 'react';
import { Phone, Lock, User, Mail, ArrowLeft, Flame, ShieldCheck } from 'lucide-react';
import {
  getFriendlyErrorMessage,
  registerCustomer,
  loginCustomer,
  loginStaffOrOwner,
  registerTeamAccount,
} from '../lib/backend';
import { LangSwitchButton, useLang } from '../lib/i18n';
import { RestaurantSettings, UserProfile } from '../types';
import { BrandLogo } from './BrandVisuals';

interface AuthViewProps {
  settings: RestaurantSettings;
  onAuthenticated: (profile: UserProfile) => void;
  onBackToMenu?: () => void;
  initialMode?: 'cliente' | 'equipa';
}

export function AuthView({
  settings,
  onAuthenticated,
  onBackToMenu,
  initialMode = 'cliente',
}: AuthViewProps) {
  const { t, lang } = useLang();
  const [mode, setMode] = useState<'cliente' | 'equipa'>(initialMode);
  const [subTab, setSubTab] = useState<'entrar' | 'registar'>('entrar');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError(lang === 'en' ? 'No internet connection' : 'Sem conexão à internet');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'cliente') {
        if (subTab === 'registar') {
          if (!name.trim()) throw new Error('Coloca o teu nome');
          const p = await registerCustomer(name, phone, password);
          onAuthenticated(p);
        } else {
          const p = await loginCustomer(phone, password);
          onAuthenticated(p);
        }
      } else {
        if (subTab === 'registar') {
          if (password !== confirmPassword) {
            throw new Error('Senhas diferentes');
          }
          const p = await registerTeamAccount(email, password);
          onAuthenticated(p);
        } else {
          const p = await loginStaffOrOwner(email, password);
          onAuthenticated(p);
        }
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const rawMsg = (err as { message?: string })?.message || '';

      if (code === 'auth/email-already-in-use') {
        setError(mode === 'equipa' ? 'Conta já existe, faz login' : 'Conta já existe. Faz Entrar.');
      } else if (
        mode === 'cliente' &&
        (code === 'auth/invalid-credential' || code === 'auth/wrong-password')
      ) {
        setError('Telefone ou senha incorretos');
      } else if (rawMsg === 'Email inválido') {
        setError('Email inválido');
      } else {
        setError(
          getFriendlyErrorMessage(
            err,
            lang === 'en'
              ? 'Could not sign in. Check your connection and try again.'
              : 'Não foi possível entrar. Verifica a internet e tenta novamente.'
          )
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F5F5F0] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#121318] border border-white/10 rounded-3xl p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-2 mb-6">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo logoUrl={settings.logoUrl} name={settings.restaurantName} size="md" />
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-white leading-tight truncate">
                {settings.restaurantName || 'Peri Peri Chicken Tofo'}
              </h1>
              <p className="text-xs text-[#F4C462] truncate">{settings.location}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <LangSwitchButton />
            {onBackToMenu && (
              <button
                type="button"
                onClick={onBackToMenu}
                className="min-h-[40px] px-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-white/80 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                {t('menu')}
              </button>
            )}
          </div>
        </div>

        {/* 2 Tabs: Cliente | Equipa */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#08080A] rounded-2xl border border-white/5 mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('cliente');
              setError('');
            }}
            className={`min-h-[44px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
              mode === 'cliente'
                ? 'bg-[#FF5500] text-white'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <Flame className="w-4 h-4" />
            {t('client')}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('equipa');
              setError('');
            }}
            className={`min-h-[44px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
              mode === 'equipa'
                ? 'bg-[#0EA5E9] text-white'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            {t('team')}
          </button>
        </div>

        {/* Sub-tabs: Entrar | Criar Conta */}
        <div className="grid grid-cols-2 gap-2 mb-5">
          <button
            type="button"
            onClick={() => {
              setSubTab('entrar');
              setError('');
            }}
            className={`min-h-[42px] rounded-xl text-sm font-semibold border transition-colors ${
              subTab === 'entrar'
                ? mode === 'cliente'
                  ? 'border-[#F4C462] bg-[#F4C462]/10 text-[#F4C462]'
                  : 'border-[#0EA5E9] bg-[#0EA5E9]/10 text-[#0EA5E9]'
                : 'border-white/10 text-white/60 hover:text-white'
            }`}
          >
            {t('login')}
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('registar');
              setError('');
            }}
            className={`min-h-[42px] rounded-xl text-sm font-semibold border transition-colors ${
              subTab === 'registar'
                ? mode === 'cliente'
                  ? 'border-[#F4C462] bg-[#F4C462]/10 text-[#F4C462]'
                  : 'border-[#0EA5E9] bg-[#0EA5E9]/10 text-[#0EA5E9]'
                : 'border-white/10 text-white/60 hover:text-white'
            }`}
          >
            {t('register')}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'cliente' && subTab === 'registar' && (
            <div className="relative">
              <User className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('yourName')}
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#FF5500]"
              />
            </div>
          )}

          {mode === 'cliente' ? (
            <div className="relative">
              <Phone className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t('phone')}
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#FF5500] font-mono-num"
              />
            </div>
          ) : (
            <div className="relative">
              <Mail className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError('');
                }}
                placeholder={t('email')}
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#0EA5E9]"
              />
            </div>
          )}

          <div className="relative">
            <Lock className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('password')}
              className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#FF5500]"
            />
          </div>

          {mode === 'equipa' && subTab === 'registar' && (
            <div className="relative">
              <Lock className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t('confirmPassword')}
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#08080A] border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#0EA5E9]"
              />
            </div>
          )}

          {error && (
            <p className="text-xs font-semibold text-red-400 bg-red-500/10 border border-red-500/25 rounded-xl px-3 py-2.5">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className={`w-full min-h-[50px] rounded-xl font-bold text-sm text-white transition-transform active:scale-[0.98] disabled:opacity-50 ${
              mode === 'cliente' ? 'bg-[#FF5500] hover:bg-[#E04B00]' : 'bg-[#0EA5E9] hover:bg-[#0284C7]'
            }`}
          >
            {loading ? '...' : subTab === 'registar' ? t('register') : t('login')}
          </button>
        </form>
      </div>
    </div>
  );
}
