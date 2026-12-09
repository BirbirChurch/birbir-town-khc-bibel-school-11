import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall.ts';
import { useLanguage } from '../utils/i18n.tsx';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useLanguage();

  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-4 left-4 right-4 sm:right-auto z-50 mb-[env(safe-area-inset-bottom)] flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-xl border border-amber-400/50 no-print"
      role="status"
      aria-live="polite"
    >
      <WifiOff className="w-4 h-4 shrink-0 animate-pulse" />
      <span>
        {t(
          'ኢንተርኔት የለም (Offline) — የተቀመጡ መረጃዎች ጥቅም ላይ እየዋሉ ናቸው።',
          'Offline Mode — Cached data is being used.'
        )}
      </span>
    </div>
  );
};
