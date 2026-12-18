import React, { useRef, useState } from "react";

interface ResponsiveDrawerSheetProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  desktopWidthClass?: string;
  children: React.ReactNode;
}

/**
 * Renders as a swipe-dismissible bottom sheet on mobile (< md)
 * and a docked right-side panel on tablet/desktop (>= md).
 */
export const ResponsiveDrawerSheet: React.FC<ResponsiveDrawerSheetProps> = ({
  open,
  onClose,
  ariaLabel,
  desktopWidthClass = "md:w-[300px]",
  children,
}) => {
  const touchStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  if (!open) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const currentY = e.touches[0]?.clientY ?? touchStartYRef.current;
    const delta = Math.max(0, currentY - touchStartYRef.current);
    setDragOffsetY(delta);
  };

  const handleTouchEnd = () => {
    if (dragOffsetY > 72) {
      setDragOffsetY(0);
      touchStartYRef.current = null;
      onClose();
      return;
    }
    setDragOffsetY(0);
    touchStartYRef.current = null;
  };

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-black/45 backdrop-blur-[1px] md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label={ariaLabel}
        style={
          dragOffsetY > 0
            ? { transform: `translateY(${dragOffsetY}px)`, transition: "none" }
            : undefined
        }
        className={`fixed inset-x-0 bottom-0 z-40 max-h-[84dvh] rounded-t-2xl border-t shadow-2xl md:static md:inset-auto md:z-20 ${desktopWidthClass} md:shrink-0 md:h-full md:max-h-none md:rounded-none md:border-t-0 md:border-l md:shadow-none flex flex-col border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] pb-[env(safe-area-inset-bottom)] md:pb-0 transition-transform duration-150`}
      >
        <div
          className="md:hidden pt-2.5 pb-1 flex justify-center touch-none cursor-grab"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
        >
          <div className="w-10 h-1 rounded-full bg-[#d1d5db] dark:bg-[#3f3f46]" />
        </div>
        {children}
      </aside>
    </>
  );
};
