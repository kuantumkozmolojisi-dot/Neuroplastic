import {useState} from 'react';
import {Download, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  onFallbackAction?: () => void;
  fallbackLabel?: string;
}

export function PWAInstallButton({
  compact = false,
  onFallbackAction,
  fallbackLabel = 'Eğit',
}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (onFallbackAction) {
      return (
        <button
          type="button"
          onClick={onFallbackAction}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#E8A849] text-[#090C11] hover:bg-[#F0B65E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {fallbackLabel}
        </button>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#E8A849] text-[#090C11] hover:bg-[#F0B65E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Yükle' : 'Uygulamayı Yükle'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#E8A849] text-[#090C11] hover:bg-[#F0B65E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Yükle</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#10151E] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  iPhone / iPad’e Yükle
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                1. Safari araç çubuğundaki <strong className="text-slate-900 dark:text-slate-100">Paylaş</strong> simgesine dokunun.
                <br />
                2. Aşağı kaydırıp <strong className="text-slate-900 dark:text-slate-100">Ana Ekrana Ekle</strong> seçeneğini seçin.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 rounded-lg text-sm font-medium bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
              >
                Tamam
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (onFallbackAction) {
    return (
      <button
        type="button"
        onClick={onFallbackAction}
        className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#E8A849] text-[#090C11] hover:bg-[#F0B65E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {fallbackLabel}
      </button>
    );
  }

  return null;
}
