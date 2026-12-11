import React from 'react';
import { LogOut, Database, Shield, User, Menu, Globe, Bell, Mail, Send } from 'lucide-react';
import { OrgUnitId, Role } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { DualLiveClock } from './DualDate';
import { ChurchLogoBadge } from './ChurchLogoBadge';
import { TextWeightControl } from './TextWeightControl';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  currentUserRole: Role | null;
  loggedInTeacherName?: string;
  loggedInChapel?: string | null;
  loggedInUnit?: OrgUnitId | null;
  onLogout: () => void;
  syncStatus: 'connected' | 'saving' | 'offline' | 'error';
  onOpenSyncModal?: () => void;
  onToggleSidebar?: () => void;
  onOpenMoreHub?: (tab?: 'feed' | 'email' | 'telegram') => void;
  announcementsCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  currentUserRole,
  loggedInTeacherName,
  loggedInChapel,
  loggedInUnit,
  onLogout,
  syncStatus,
  onOpenSyncModal,
  onToggleSidebar,
  onOpenMoreHub,
  announcementsCount = 0
}) => {
  const { lang, setLang, t, unitName, chapelLabel } = useLanguage();

  const getRoleLabel = () => {
    if (currentUserRole === 'admin') return t('ዋና አዲሚን (Super Admin)', 'Super Admin');
    if (currentUserRole === 'children_coordinator') {
      return t('የልጆች አገልግሎት አስተባባሪ', 'Children Ministry Coordinator');
    }
    if (currentUserRole === 'youth_coordinator') {
      return t('የወጣቶች አገልግሎት አስተባባሪ', 'Youth Ministry Coordinator');
    }
    if (currentUserRole === 'leader') {
      if (loggedInChapel) return chapelLabel(loggedInChapel);
      if (loggedInUnit) return unitName(loggedInUnit);
      return t('የቤተክርስቲያን መሪ (Leader)', 'Church Leader');
    }
    if (currentUserRole === 'teacher') {
      return t(
        `የልጆች አገልግሎት › መምህር ${loggedInTeacherName || ''}`,
        `Children Ministry › Teacher ${loggedInTeacherName || ''}`
      );
    }
    return t('ያልገቡ', 'Signed Out');
  };

  return (
    <header className="bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-950 text-white print:hidden border-b-2 border-amber-400/50 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 text-center sm:text-left">
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                className="lg:hidden p-2 rounded-xl bg-white/10 hover:bg-white/20 text-amber-200 border border-white/20 cursor-pointer"
                aria-label={t('መዋቅር ማውጫ ክፈት', 'Open navigation menu')}
              >
                <Menu className="w-5 h-5" />
              </button>
            )}
            <ChurchLogoBadge className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl" />
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                {t(
                  'የብርብር ከተማ ቃለ ሕይወት ቤተ ክርስቲያን',
                  'Birbir Town Kale Heywet Church'
                )}
              </h1>
              <p className="text-slate-300 text-xs font-medium mt-0.5">
                {t(
                  'የአጥቢያ ቤተ ክርስቲያን መዋቅር እና የተቀናጀ የአገልግሎት መረጃ ሥርዓት',
                  'Local Church Organizational Structure & Integrated Ministry Information System'
                )}
              </p>
            </div>
          </div>

          {/* Language, More Hub, Status & Sync Badge */}
          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap justify-center">
            {/* Bilingual Language Switcher */}
            <div
              className="flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-xl p-0.5"
              title={t('ቋንቋ ቀይር (አማርኛ / English)', 'Switch language (Amharic / English)')}
            >
              <Globe className="w-3.5 h-3.5 text-amber-300 ml-1.5 mr-0.5" />
              <button
                type="button"
                onClick={() => setLang('am')}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  lang === 'am' ? 'bg-amber-400 text-slate-950' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                አማርኛ
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  lang === 'en' ? 'bg-amber-400 text-slate-950' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                English
              </button>
            </div>

            <TextWeightControl variant="header" />

            <PWAInstallButton variant="header" />

            {onOpenMoreHub && (
              <div className="flex items-center gap-1 bg-slate-800/90 border border-amber-400/35 rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={() => onOpenMoreHub('feed')}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition cursor-pointer"
                  title={t(
                    'ሞር / ተጨማሪ፦ ማስታወቂያዎች፣ የገጹ እንቅስቃሴ መከታተያ፣ ኢሜይል እና ቴሌግራም ቦት',
                    'More: Announcements, Live Tracker, Email & Telegram Bot'
                  )}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>{t('ሞር / ተጨማሪ', 'More')}</span>
                  {announcementsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-950/15 text-[10px] font-black tabular-nums">
                      {announcementsCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenMoreHub('email')}
                  className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-200 hover:bg-white/10 text-[11px] font-bold transition cursor-pointer"
                  title={t('ኢሜይል ማስገቢያ', 'Subscribe with Email')}
                >
                  <Mail className="w-3.5 h-3.5 text-emerald-300" />
                  <span>{t('ኢሜይል', 'Email')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenMoreHub('telegram')}
                  className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-200 hover:bg-white/10 text-[11px] font-bold transition cursor-pointer"
                  title={t('የቴሌግራም ቦት', 'Telegram Bot')}
                >
                  <Send className="w-3.5 h-3.5 text-sky-300" />
                  <span>{t('ቴሌግራም', 'Telegram')}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenSyncModal}
              disabled={!onOpenSyncModal}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold backdrop-blur-md transition-all shadow-sm ${
                onOpenSyncModal ? 'hover:scale-105 cursor-pointer' : 'cursor-default opacity-90'
              } ${
                syncStatus === 'connected'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : syncStatus === 'saving'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
              }`}
              title={
                onOpenSyncModal
                  ? t('የዳታቤዝ ሁኔታን ለማየትና ባክአፕ ለማውረድ ይጫኑ', 'Click to view database sync & download backup')
                  : t('የAppwrite ዳታቤዝ ግንኙነት ሁኔታ', 'Appwrite database connection status')
              }
            >
              <Database className="w-3.5 h-3.5" />
              <span>
                {syncStatus === 'connected'
                  ? t('ኦንላይን ዳታቤዝ ተገናኝቷል', 'Online Database Connected')
                  : syncStatus === 'saving'
                  ? t('በመመዝገብ ላይ...', 'Saving...')
                  : t('ከመስመር ውጭ (የተቀመጠ)', 'Offline (Saved Locally)')}
              </span>
            </button>

            {onOpenSyncModal && (
              <button
                type="button"
                onClick={onOpenSyncModal}
                className="bg-blue-800/80 hover:bg-blue-700 text-amber-300 border border-blue-700/60 text-xs px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 shadow cursor-pointer"
                title={t('የJSON ማስገቢያ፣ ባክአፕ ማውረጃና የAppwrite ማስተካከያ', 'JSON Import, Backup Export & Appwrite Config')}
              >
                <span>{t('ዳታቤዝ & JSON', 'Database & JSON')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Sub-bar with active user account control */}
      <div className="bg-indigo-950/90 backdrop-blur border-t border-indigo-800/60 px-4 py-2.5 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 font-semibold">
            {currentUserRole ? (
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-900/60 border border-blue-700/60 text-slate-200 text-xs font-medium">
                {currentUserRole === 'admin' ||
                currentUserRole === 'children_coordinator' ||
                currentUserRole === 'youth_coordinator' ? (
                  <Shield className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <User className="w-3.5 h-3.5 text-cyan-400" />
                )}
                <span>{getRoleLabel()}</span>
              </div>
            ) : (
              <span className="text-xs text-slate-400 italic">
                {t('እባክዎ መግቢያዎን ይምረጡ', 'Please select your portal login')}
              </span>
            )}

            <DualLiveClock variant="header" />
          </div>

          {currentUserRole && (
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1 bg-rose-600/90 hover:bg-rose-500 text-white text-xs px-3 py-1.5 rounded-md font-semibold transition shadow cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t('ውጣ', 'Sign Out')}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
