import React from "react";
import { X, ShieldCheck, Scale, Sparkles } from "lucide-react";

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="About DiaDraw Studio, Privacy and Licenses"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between">
          <h2 className="text-base font-semibold">About DiaDraw Studio</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close about dialog"
            className="p-1.5 rounded-lg hover:bg-[#f1f3f5] dark:hover:bg-[#232329]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs leading-relaxed text-[#4b5563] dark:text-[#d1d5db]">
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

          <div className="space-y-1.5 pt-2 border-t border-[#e5e7eb] dark:border-[#2e2e36]">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1b1b1f] dark:text-[#f3f4f6]">
              <Scale className="w-4 h-4 text-[#6965db]" />
              Open-Source Licenses & Attribution
            </div>
            <p>
              Built with the open-source <strong>Excalidraw</strong> library (MIT License) and{" "}
              <strong>mermaid-to-excalidraw</strong> (MIT License). Bundled canvas fonts
              (Excalifont, Virgil, Cascadia) are licensed under the SIL Open Font License 1.1.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
