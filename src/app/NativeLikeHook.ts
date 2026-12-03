import { PLAYER_BAR_SELECTORS } from "../ui/overlayRect";

// Yandex Music's persistent player-bar like button (desktop or mobile layout).
// Scoped to the player bar so track/album card like buttons on the background page are ignored.
const PLAYER_BAR_LIKE_SELECTORS = [
  '[data-test-id="PLAYERBAR_DESKTOP"] [data-test-id="LIKE_BUTTON"]',
  '[data-test-id="MOBILE_PLAYERBAR"] [data-test-id="LIKE_BUTTON"]',
  ...PLAYER_BAR_SELECTORS.map((bar) => `${bar} [data-test-id="LIKE_BUTTON"]`),
];

export interface NativeLikeState {
  hasNativeButton: boolean;
  liked: boolean;
  canLike: boolean;
}

export interface NativeLikeHook {
  read(): NativeLikeState;
  dispose(): void;
}

export function findNativeLikeButton(doc: Document): HTMLButtonElement | null {
  for (const selector of PLAYER_BAR_LIKE_SELECTORS) {
    const button = doc.querySelector<HTMLButtonElement>(selector);
    if (button) return button;
  }
  return null;
}

export function readNativeLikeState(doc: Document): NativeLikeState {
  const button = findNativeLikeButton(doc);
  if (!button) return { hasNativeButton: false, liked: false, canLike: true };
  return {
    hasNativeButton: true,
    liked: button.getAttribute("aria-pressed") === "true",
    canLike: !button.disabled && button.getAttribute("aria-disabled") !== "true",
  };
}

// Watches Yandex Music's player-bar like button so our view stays in sync with player-bar
// clicks, keyboard shortcuts, remote updates and error rollbacks without polling.
export function installNativeLikeHook(doc: Document, onChange: (state: NativeLikeState) => void): NativeLikeHook {
  let current = readNativeLikeState(doc);
  let pending = false;
  let disposed = false;

  const sync = () => {
    const next = readNativeLikeState(doc);
    if (
      next.hasNativeButton === current.hasNativeButton &&
      next.liked === current.liked &&
      next.canLike === current.canLike
    ) {
      return;
    }
    current = next;
    onChange(next);
  };

  const scheduleSync = () => {
    if (pending || disposed) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      if (!disposed) sync();
    });
  };

  const observer = new MutationObserver(scheduleSync);
  observer.observe(doc.body ?? doc.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["aria-pressed", "disabled", "aria-disabled"],
  });

  return {
    read: () => readNativeLikeState(doc),
    dispose() {
      disposed = true;
      observer.disconnect();
    },
  };
}
