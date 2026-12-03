import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Clock, Globe } from 'lucide-react';
import { buildDualCalendarSnapshot } from '../utils/ethiopianCalendar.ts';
import { useLanguage } from '../utils/i18n.tsx';

export const DualCalendarClockBar: React.FC = () => {
  const { lang, t } = useLanguage();
  const [now, setNow] = useState<Date>(() => new Date());

  const localTimeZone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Addis_Ababa';
    } catch {
      return 'Africa/Addis_Ababa';
    }
  }, []);

  const isLocalDifferentFromEthiopia = localTimeZone !== 'Africa/Addis_Ababa';
  const [useLocalTz, setUseLocalTz] = useState<boolean>(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const activeTimeZone = useLocalTz ? localTimeZone : 'Africa/Addis_Ababa';
  const snapshot = useMemo(
    () => buildDualCalendarSnapshot(now, activeTimeZone),
    [now, activeTimeZone]
  );

  return (
    <div className="border-t border-emerald-800/60 py-1.5 text-[11px] sm:text-xs text-emerald-100/95">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 md:gap-4">
        {/* Ethiopian Date, Weekday & Ethiopian Time */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <span className="inline-flex items-center gap-1 font-bold text-amber-300 shrink-0">
            <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{t('ኢትዮጵያ:', 'Ethiopian:')}</span>
          </span>
          <span className="font-semibold text-white truncate">
            {lang === 'en' ? snapshot.ethiopian.dateFormattedEn : snapshot.ethiopian.dateFormattedAm}
          </span>
          <span className="inline-flex items-center gap-1 bg-amber-400/15 border border-amber-400/35 text-amber-200 px-2 py-0.5 rounded-md font-mono font-bold tabular-nums shrink-0">
            <Clock className="w-3 h-3 text-amber-300 shrink-0" />
            <span>
              {lang === 'en' ? snapshot.ethiopian.timeFormattedEn : snapshot.ethiopian.timeFormattedAm}
            </span>
          </span>
        </div>

        {/* Gregorian Date, Weekday & Standard Time */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 md:justify-end">
          <span className="inline-flex items-center gap-1 font-bold text-emerald-300 shrink-0">
            <Globe className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>{t('ግርጎሪያን:', 'Gregorian:')}</span>
          </span>
          <span className="font-semibold text-emerald-50 truncate">
            {lang === 'en' ? snapshot.gregorian.dateFormattedEn : snapshot.gregorian.dateFormattedAm}
          </span>
          <span
            className="inline-flex items-center gap-1 bg-emerald-950/90 border border-emerald-700/70 text-emerald-200 px-2 py-0.5 rounded-md font-mono font-bold tabular-nums shrink-0"
            title={snapshot.gregorian.time24Formatted}
          >
            <Clock className="w-3 h-3 text-emerald-300 shrink-0" />
            <span>{snapshot.gregorian.timeFormatted}</span>
          </span>

          {isLocalDifferentFromEthiopia && (
            <button
              type="button"
              onClick={() => setUseLocalTz((prev) => !prev)}
              className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 border border-white/15 text-emerald-200 transition-colors cursor-pointer shrink-0"
              title={t(
                'የኢትዮጵያን ሰዓት (EAT) ወይም የመሳሪያዎን ሰዓት መቀየሪያ',
                'Switch between Ethiopia Time (EAT) and your device local timezone'
              )}
            >
              {useLocalTz ? t('የመሳሪያ ሰዓት', 'Local TZ') : 'EAT (UTC+3)'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
