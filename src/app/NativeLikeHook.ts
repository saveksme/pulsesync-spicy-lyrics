import { PLAYER_BAR_SELECTORS } from "../ui/overlayRect";

// Yandex Music's persistent player bars (desktop bar on inner pages, mobile bar on narrow
// windows, and the My Wave player bar on `/`).
const PLAYER_BAR_CONTAINER_SELECTORS = [
  '[data-test-id="PLAYERBAR_DESKTOP"]',
  '[data-test-id="MOBILE_PLAYERBAR"]',
  '[data-test-id="VIBE_PLAYERBAR"]',
  ...PLAYER_BAR_SELECTORS,
];

// Yandex Music strips `S7.LIKE_BUTTON`'s `data-test-id` in production builds (`window.__CONFIG_ENV__ === "production"`),
// so we also match the button by `aria-pressed` + its sprite `<use>` (`#like_*` / `#liked_*`, excluding `#dislike_*`).
const LIKE_ICON_RE = /#liked?(?:Variant)?(?:_|$)/;

export interface NativeLikeState {
  hasNativeButton: boolean;
  liked: boolean;
  canLike: boolean;
}

export interface NativeLikeHook {
  read(): NativeLikeState;
  dispose(): void;
}

function useIconHref(use: Element): string {
  return (
    use.getAttribute("href") ||
    use.getAttribute("xlink:href") ||
    use.getAttributeNS("http://www.w3.org/1999/xlink", "href") ||
    (use as SVGUseElement).href?.baseVal ||
    ""
  );
}

function findLikeButtonIn(container: Element): HTMLButtonElement | null {
  const byTestId = container.querySelector<HTMLButtonElement>('[data-test-id="LIKE_BUTTON"]');
  if (byTestId) return byTestId;
  for (const button of container.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")) {
    for (const use of button.querySelectorAll("use")) {
      if (LIKE_ICON_RE.test(useIconHref(use))) return button;
    }
  }
  return null;
}

export function findNativeLikeButton(doc: Document): HTMLButtonElement | null {
  for (const selector of PLAYER_BAR_CONTAINER_SELECTORS) {
    for (const container of doc.querySelectorAll(selector)) {
      const button = findLikeButtonIn(container);
      if (button) return button;
    }
  }
  return null;
}

function isNativeDisabled(button: HTMLButtonElement): boolean {
  return button.disabled || button.getAttribute("aria-disabled") === "true" || button.hasAttribute("data-disabled");
}

export function readNativeLikeState(doc: Document): NativeLikeState {
  const button = findNativeLikeButton(doc);
  if (!button) return { hasNativeButton: false, liked: false, canLike: true };
  return {
    hasNativeButton: true,
    liked: button.getAttribute("aria-pressed") === "true",
    canLike: !isNativeDisabled(button),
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
    attributeFilter: ["aria-pressed", "disabled", "aria-disabled", "data-disabled"],
  });

  return {
    read: () => readNativeLikeState(doc),
    dispose() {
      disposed = true;
      observer.disconnect();
    },
  };
}
