// Modern browsers enforce `Permissions-Policy: unload=()`, which blocks `unload`
// event listeners and logs a console violation when the sketch engine attaches `window.unload`.
// Translating `unload` registrations to `pagehide` preserves cleanup semantics cleanly.
if (typeof window !== "undefined" && typeof EventTarget !== "undefined") {
  const origAddEventListener = EventTarget.prototype.addEventListener;
  const origRemoveEventListener = EventTarget.prototype.removeEventListener;

  EventTarget.prototype.addEventListener = function (
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions
  ) {
    return origAddEventListener.call(
      this,
      type === "unload" ? "pagehide" : type,
      listener,
      options
    );
  };

  EventTarget.prototype.removeEventListener = function (
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions
  ) {
    return origRemoveEventListener.call(
      this,
      type === "unload" ? "pagehide" : type,
      listener,
      options
    );
  };
}

export {};
