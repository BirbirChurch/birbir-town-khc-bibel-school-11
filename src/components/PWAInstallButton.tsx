import React, { useState } from 'react';
import { Download, Smartphone, Share, MoreVertical, CheckCircle2, X, Compass } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { useLanguage } from '../utils/i18n.tsx';

interface PWAInstallButtonProps {
  variant?: 'header' | 'header-compact' | 'login-card' | 'mobile-menu';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, iosBrowser, isAndroid, install } = usePWAInstall();
  const { t } = useLanguage();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Automatically suppress when running inside installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const result = await install();
      if (result === 'accepted') {
        return;
      }
      if (result === 'unavailable') {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const renderTrigger = () => {
    if (variant === 'header') {
      return (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs px-3 py-1.5 rounded-lg shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          title={t(
            'በስልክ (Android / iPhone) ወይም በኮምፒውተር ላይ እንደ አፕሊኬሽን ይጫኑ',
            'Install as an App on Android, iPhone/iPad, or Desktop'
          )}
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t('አፕ ጫን', 'Install App')}</span>
        </button>
      );
    }

    if (variant === 'header-compact') {
      return (
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[38px] px-2.5 inline-flex items-center gap-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] shadow-sm cursor-pointer transition-colors whitespace-nowrap"
          title={t('በሞባይል ላይ እንደ አፕ ጫን', 'Install Mobile App')}
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t('አፕ ጫን', 'Install')}</span>
        </button>
      );
    }

    if (variant === 'mobile-menu') {
      return (
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[44px] col-span-2 sm:col-span-3 inline-flex items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs px-3 py-2.5 rounded-xl shadow-sm cursor-pointer transition-colors"
        >
          <Smartphone className="w-4 h-4" />
          <span>
            {isIOS
              ? t('በiPhone / iPad ላይ እንደ አፕሊኬሽን ጫን', 'Install on iPhone / iPad')
              : t('በሞባይል ላይ እንደ አፕሊኬሽን አውርድ / ጫን', 'Install as Mobile App (Chrome)')}
          </span>
        </button>
      );
    }

    // variant === 'login-card'
    return (
      <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-amber-50/70 p-3 flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0 shadow-sm">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-emerald-950 leading-snug">
              {isIOS
                ? t('በiPhone / iPad ላይ እንደ አፕሊኬሽን ይጫኑ', 'Install App on iPhone / iPad')
                : t('በሞባይል ላይ እንደ አፕሊኬሽን ይጫኑ', 'Install as Mobile App')}
            </p>
            <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
              {isInstallable
                ? t(
                    'በChrome ላይ በአንድ ንክኪ ወደ ስልክዎ መነሻ ገጽ (Home Screen) ያውርዱ።',
                    'Tap once to install directly to your phone Home Screen in Chrome.'
                  )
                : isIOS
                ? iosBrowser === 'inapp'
                  ? t(
                      'መጀመሪያ በSafari ይክፈቱ፣ ከዚያ Share → Add to Home Screen በመንካት እንደ አፕ ይጫኑ።',
                      'Open in Safari first, then tap Share → Add to Home Screen to install.'
                    )
                  : iosBrowser === 'chrome'
                  ? t(
                      'በChrome የላይኛው ቀኝ Share (⬆️) → Add to Home Screen በመንካት እንደ አፕ ይጫኑ።',
                      'Tap top-right Share (⬆️) in Chrome → Add to Home Screen to install.'
                    )
                  : t(
                      'በSafari Share (⬆️) → Add to Home Screen በመንካት ልክ እንደ iPhone አፕ ይጫኑ።',
                      'Tap Safari Share (⬆️) → Add to Home Screen to install on your iPhone.'
                    )
                : t(
                    'በChrome ወይም Safari ብሮውዘር ላይ ልክ እንደ ስልክ አፕሊኬሽን (App) ለመጠቀም ይጫኑ።',
                    'Install on Chrome or Safari to open full-screen like a native mobile app.'
                  )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold px-3 py-2 rounded-xl shrink-0 shadow-sm cursor-pointer transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-amber-300" />
          <span>{t('አፕ ጫን', 'Install')}</span>
        </button>
      </div>
    );
  };

  return (
    <>
      {renderTrigger()}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white text-slate-800 p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="pwa-install-guide-title" className="text-base font-extrabold text-slate-900">
                    {isIOS
                      ? t('በአፕል (iPhone / iPad) ላይ መጫኛ', 'Install on Apple iPhone / iPad')
                      : t('በሞባይል Chrome ላይ መጫኛ', 'Install on Mobile Chrome')}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {t('የብርብር መጽሐፍ ቅዱስ ትምህርት ቤት አፕ', 'Birbir Bible School App')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label={t('ዝጋ', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              iosBrowser === 'inapp' ? (
                <ol className="space-y-2.5 text-xs sm:text-sm text-slate-700 bg-slate-50 rounded-2xl p-3.5 border border-slate-200">
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span>
                      {t('ከታች ወይም ከላይ ያለውን የSafari ምልክት ', 'Tap the ')}
                      <strong className="inline-flex items-center gap-1 text-emerald-900">
                        <Compass className="w-3.5 h-3.5 inline" /> Open in Safari
                      </strong>
                      {t(' (ወይም ⋯ → Open in Safari) ይንኩ።', ' button first.')}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span>
                      {t('Safari ሲከፈት ', 'Once in Safari, tap ')}
                      <strong className="inline-flex items-center gap-1 text-emerald-900">
                        <Share className="w-3.5 h-3.5 inline" /> Share
                      </strong>
                      {t(' → ', ' → ')}
                      <strong className="text-emerald-900">Add to Home Screen</strong>
                      {t(' ይምረጡ።', '.')}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </span>
                    <span>
                      {t('ከላይ ቀኝ ', 'Tap ')}
                      <strong className="text-emerald-900">Add</strong>
                      {t(' ሲነኩ አፑ በiPhone መነሻ ገጽ ላይ ይቀመጣል።', ' to install the app icon.')}
                    </span>
                  </li>
                </ol>
              ) : iosBrowser === 'chrome' ? (
                <ol className="space-y-2.5 text-xs sm:text-sm text-slate-700 bg-slate-50 rounded-2xl p-3.5 border border-slate-200">
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span>
                      {t('በiPhone Chrome ከላይ በቀኝ አድራሻ መስመር ላይ ያለውን ', 'In Chrome on iPhone, tap the top-right ')}
                      <strong className="inline-flex items-center gap-1 text-emerald-900">
                        <Share className="w-3.5 h-3.5 inline" /> Share
                      </strong>
                      {t(' (ወደ ላይ የሚያሳይ ቀስት) ይንኩ።', ' icon in the address bar.')}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span>
                      {t('ወደ ታች ሸብልለው ', 'Scroll down and tap ')}
                      <strong className="text-emerald-900">Add to Home Screen</strong>
                      {t(' የሚለውን ይምረጡ።', '.')}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </span>
                    <span className="flex items-start gap-1">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-emerald-900">Add</strong>{' '}
                        {t('ሲነኩ አፑ ልክ እንደ iPhone አፕሊኬሽን ይወርዳል።', 'to place the app on your Home Screen.')}
                      </span>
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2.5 text-xs sm:text-sm text-slate-700 bg-slate-50 rounded-2xl p-3.5 border border-slate-200">
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span>
                      {t('በSafari ታችኛው (ወይም የላይኛው) ሜኑ ላይ ', 'Tap the ')}
                      <strong className="inline-flex items-center gap-1 text-emerald-900">
                        <Share className="w-3.5 h-3.5 inline" /> Share
                      </strong>
                      {t(' (ሳጥንና ወደ ላይ ቀስት) ቁልፍን ይንኩ።', ' button in Safari toolbar.')}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span>
                      {t('ወደ ታች ሸብልለው ', 'Scroll down and tap ')}
                      <strong className="text-emerald-900">Add to Home Screen</strong>
                      {t(' የሚለውን ይምረጡ።', '.')}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </span>
                    <span className="flex items-start gap-1">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {t('ከላይ ቀኝ ', 'Tap ')}
                        <strong className="text-emerald-900">Add</strong>
                        {t(' የሚለውን ሲነኩ አፑ በiPhone/iPad መነሻ ገጽ ላይ ይቀመጣል።', ' to add the full-screen app to your Home Screen.')}
                      </span>
                    </span>
                  </li>
                </ol>
              )
            ) : (
              <ol className="space-y-2.5 text-xs sm:text-sm text-slate-700 bg-slate-50 rounded-2xl p-3.5 border border-slate-200">
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    {isAndroid
                      ? t(
                          'በChrome ብሮውዘር ከላይ በቀኝ በኩል ያለውን ',
                          'In Chrome browser, tap the '
                        )
                      : t('በChrome አድራሻ መስመር ወይም በቀኝ በኩል ', 'In Chrome, click the ')}
                    <strong className="inline-flex items-center gap-0.5 text-emerald-900">
                      <MoreVertical className="w-3.5 h-3.5 inline" /> ⋮
                    </strong>
                    {t(' ሜኑ ይንኩ።', ' menu icon.')}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    <strong className="text-emerald-900">
                      Add to Home screen / Install app
                    </strong>{' '}
                    {t('(ወደ መነሻ ገጽ አክል / አፕ ጫን) የሚለውን ይንኩ።', 'option.')}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span className="flex items-start gap-1">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      {t(
                        'Install የሚለውን ሲነኩ ልክ እንደ ስልክ አፕሊኬሽን በራሱ አዶ (Icon) ይወርዳል።',
                        'Tap Install to save the full-screen app icon on your phone.'
                      )}
                    </span>
                  </span>
                </li>
              </ol>
            )}

            <div className="flex gap-2">
              {isInstallable && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await install();
                    if (res === 'accepted') setShowGuideModal(false);
                  }}
                  className="flex-1 rounded-xl bg-emerald-800 hover:bg-emerald-900 py-2.5 text-xs font-bold text-white cursor-pointer"
                >
                  {t('አሁኑኑ ጫን', 'Install Now')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="flex-1 rounded-xl bg-slate-100 hover:bg-slate-200 py-2.5 text-xs font-bold text-slate-800 cursor-pointer"
              >
                {t('እሺ / ዝጋ', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
