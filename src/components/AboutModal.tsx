import React, { useState } from "react";
import { X, ShieldCheck, Scale, Sparkles, ExternalLink } from "lucide-react";
import { PWAInstallButton } from "./PWAInstallUI";

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ open, onClose }) => {
  const [showLicenses, setShowLicenses] = useState(false);
  const [licenseText, setLicenseText] = useState<string | null>(null);
  const [loadingLicenses, setLoadingLicenses] = useState(false);

  if (!open) return null;

  const handleToggleLicenses = async () => {
    const next = !showLicenses;
    setShowLicenses(next);
    if (next && licenseText === null && !loadingLicenses) {
      setLoadingLicenses(true);
      try {
        const res = await fetch("/THIRD_PARTY_LICENSES.txt");
        if (res.ok) {
          setLicenseText(await res.text());
        } else {
          setLicenseText("Could not load THIRD_PARTY_LICENSES.txt.");
        }
      } catch {
        setLicenseText("Could not load THIRD_PARTY_LICENSES.txt.");
      } finally {
        setLoadingLicenses(false);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="About DiaDraw Studio, Privacy and Licenses"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90dvh] sm:max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#d1d5db] dark:bg-[#3f3f46]" />
        </div>
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between shrink-0">
          <h2 className="text-base font-semibold">About DiaDraw Studio</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close about dialog"
            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-1.5 inline-flex items-center justify-center rounded-lg hover:bg-[#f1f3f5] dark:hover:bg-[#232329]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto overscroll-contain text-xs leading-relaxed text-[#4b5563] dark:text-[#d1d5db]">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1b1b1f] dark:text-[#f3f4f6]">
              <ShieldCheck className="w-4 h-4 text-[#6965db]" />
              Encryption & Data Privacy
            </div>
            <p>
              <strong>Live Rooms & Share Links:</strong> End-to-end encrypted in your browser using
              AES-GCM (Web Crypto). The decryption key remains in the URL{" "}
              <code className="font-mono">#key=...</code> fragment and is never sent to the server.
            </p>
            <p>
              <strong>Cloud Workspaces:</strong> Saved team scenes, folders, comments, and version
              history are stored in Cloud Firestore protected by team role security rules and
              Google encryption at rest so full-text search and thumbnails work smoothly.
            </p>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#e5e7eb] dark:border-[#2e2e36]">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1b1b1f] dark:text-[#f3f4f6]">
              <Sparkles className="w-4 h-4 text-[#6965db]" />
              AI Processing
            </div>
            <p>
              When you run Text-to-Diagram or Wireframe-to-Code, your prompt or wireframe PNG
              snapshot is sent over HTTPS through our server proxy to Google&apos;s Gemini API to
              synthesize diagrams or UI code. Local drawing and Mermaid import stay 100% offline.
            </p>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#e5e7eb] dark:border-[#2e2e36]">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1b1b1f] dark:text-[#f3f4f6]">
              <Scale className="w-4 h-4 text-[#6965db]" />
              Open-Source Licenses & Attribution
            </div>
            <p>
              Built with an open-source MIT-licensed vector sketch canvas engine and Mermaid
              diagram converter. Bundled hand-drawn, clean sans, and monospace canvas fonts are
              licensed under the SIL Open Font License 1.1 or MIT License.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleToggleLicenses}
                className="px-2.5 py-1 rounded-md border border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db] text-xs font-medium text-[#1b1b1f] dark:text-[#f3f4f6] transition-colors"
              >
                {showLicenses ? "Hide License Notices" : "View License Notices"}
              </button>
              <a
                href="/THIRD_PARTY_LICENSES.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#6965db] dark:text-[#8b87ff] hover:underline"
              >
                THIRD_PARTY_LICENSES.txt
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            {showLicenses && (
              <pre className="mt-2 p-3 max-h-56 overflow-auto rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#121212] text-[11px] font-mono whitespace-pre-wrap break-words">
                {loadingLicenses ? "Loading license notices..." : licenseText}
              </pre>
            )}
          </div>
          <div className="pt-2 border-t border-[#e5e7eb] dark:border-[#2e2e36]">
            <PWAInstallButton variant="menu-item" onInstalledOrAction={onClose} />
          </div>
        </div>
      </div>
    </div>
  );
};
