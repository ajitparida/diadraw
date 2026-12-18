import React, { useState } from "react";
import { Download, Share, Smartphone, WifiOff, X } from "lucide-react";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  variant?: "header" | "menu-item" | "banner";
  onInstalledOrAction?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = "header",
  onInstalledOrAction,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      onInstalledOrAction?.();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === "menu-item" ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[44px] px-3 py-2.5 rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] flex items-center gap-3 text-left text-sm font-medium transition-colors"
        >
          <Smartphone className="w-4 h-4 text-[#6965db] dark:text-[#8b87ff] shrink-0" />
          <div className="min-w-0 flex-1">
            <div>{isIOS ? "Install on iPhone / iPad" : "Install DiaDraw App"}</div>
            <div className="text-xs text-[#6b7280] dark:text-[#9ca3af] font-normal">
              Launch full-screen from home screen
            </div>
          </div>
        </button>
      ) : variant === "banner" ? (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#6965db] hover:bg-[#5b57d1] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          {isIOS ? "Install on iOS" : "Install App"}
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          aria-label={isIOS ? "Install on iOS" : "Install DiaDraw App"}
          title={isIOS ? "Install on iPhone / iPad" : "Install DiaDraw App"}
          className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] transition-colors focus-visible:outline-2 focus-visible:outline-[#6965db]"
        >
          <Download className="w-3.5 h-3.5 text-[#6965db] dark:text-[#8b87ff]" />
          <span className="hidden xl:inline">{isIOS ? "Install" : "Install App"}</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install DiaDraw on iOS"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#d1d5db] dark:bg-[#3f3f46] mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Install DiaDraw on iOS</h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install guide"
                className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-lg hover:bg-[#f1f3f5] dark:hover:bg-[#232329]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-3 text-sm text-[#4b5563] dark:text-[#d1d5db]">
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#6965db]/12 text-[#6965db] dark:text-[#8b87ff] text-xs font-semibold flex items-center justify-center shrink-0">
                  1
                </span>
                <span>
                  Tap the <Share className="w-3.5 h-3.5 inline align-text-bottom mx-0.5" />{" "}
                  <strong>Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#6965db]/12 text-[#6965db] dark:text-[#8b87ff] text-xs font-semibold flex items-center justify-center shrink-0">
                  2
                </span>
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#6965db]/12 text-[#6965db] dark:text-[#8b87ff] text-xs font-semibold flex items-center justify-center shrink-0">
                  3
                </span>
                <span>
                  Open <strong>DiaDraw</strong> from your home screen for a full-screen native
                  canvas.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => {
                setShowIOSGuide(false);
                onInstalledOrAction?.();
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#6965db] hover:bg-[#5b57d1] text-white text-sm font-semibold"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4 left-3 md:left-4 z-40 inline-flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500 px-3 py-1.5 text-xs font-medium text-white shadow-md"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Local saves active</span>
    </div>
  );
};
