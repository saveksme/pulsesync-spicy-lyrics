/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { watchReachVideoCover } from "../src/app/ReachVideoCover";

const ID = "491c94cc5b06a7c3b6a230b7";
const cleanups: (() => void)[] = [];

function tag(): HTMLStyleElement {
  const style = document.createElement("style");
  style.dataset.pulsesyncIsolatedAddon = ID;
  style.textContent = ".styles-module__VideoCover___jao2B { position: absolute; }";
  return style;
}

// MutationObserver callbacks run as microtasks; let them flush before asserting.
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.head.querySelectorAll(`style[data-pulsesync-isolated-addon="${ID}"]`).forEach((el) => el.remove());
});

describe("watchReachVideoCover", () => {
  it("reports absent when ReachVideoCover is not enabled", () => {
    const seen: boolean[] = [];
    cleanups.push(watchReachVideoCover(document, (present) => seen.push(present)));
    expect(seen).toEqual([false]);
  });

  it("reports present from the injected style tag", () => {
    document.head.append(tag());
    const seen: boolean[] = [];
    cleanups.push(watchReachVideoCover(document, (present) => seen.push(present)));
    expect(seen).toEqual([true]);
  });

  it("follows live enable and disable", async () => {
    const seen: boolean[] = [];
    cleanups.push(watchReachVideoCover(document, (present) => seen.push(present)));
    expect(seen).toEqual([false]);

    const style = tag();
    document.head.append(style);
    await flush();
    expect(seen).toEqual([false, true]);

    style.remove();
    await flush();
    expect(seen).toEqual([false, true, false]);
  });

  it("ignores unrelated style tags", async () => {
    const seen: boolean[] = [];
    cleanups.push(watchReachVideoCover(document, (present) => seen.push(present)));
    const other = document.createElement("style");
    other.dataset.pulsesyncIsolatedAddon = "some-other-addon";
    document.head.append(other);
    await flush();
    expect(seen).toEqual([false]);
    other.remove();
  });

  it("stops watching after cleanup", async () => {
    const seen: boolean[] = [];
    const cleanup = watchReachVideoCover(document, (present) => seen.push(present));
    cleanup();
    document.head.append(tag());
    await flush();
    expect(seen).toEqual([false]);
  });
});