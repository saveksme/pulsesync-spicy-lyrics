/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";

const kawarpInstances: any[] = [];

vi.mock("@kawarp/core", () => ({
  default: class {
    constructor() {
      kawarpInstances.push(this);
    }
      loadImage = vi.fn(async () => {});
      loadBlob = vi.fn(async () => {});
      start() {}
      stop() {}
      renderFrame() {}
      setOptions() {}
      dispose = vi.fn();
  },
}));

import { Background } from "../src/ui/Background";

describe("Background", () => {
  it("does not leak layers on style switches", async () => {
    vi.useFakeTimers();
    const el = document.createElement("div");
    const bg = new Background(el);
    bg.setStyle("dynamic");
    await bg.setCover("https://avatars.yandex.net/x/1000x1000");
    bg.setStyle("cover");
    await bg.setCover("https://avatars.yandex.net/x/1000x1000");
    bg.setStyle("none");
    vi.advanceTimersByTime(2000);
    expect(el.querySelectorAll(".spicy-dynamic-bg")).toHaveLength(0);
    bg.destroy();
    vi.useRealTimers();
  });

  it("disposes retired Kawarp instances on destroy", async () => {
    vi.useFakeTimers();
    kawarpInstances.length = 0;
    const el = document.createElement("div");
    const bg = new Background(el);
    bg.setStyle("dynamic");
    await bg.setCover("https://avatars.yandex.net/x/1000x1000");
    bg.setStyle("none");
    // The retired instance is still waiting for its fade-out timer.
    bg.destroy();
    expect(kawarpInstances.length).toBeGreaterThan(0);
    for (const instance of kawarpInstances) expect(instance.dispose).toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe("Background video cover (ReachVideoCover)", () => {
  const cover = "https://avatars.yandex.net/x/1000x1000";
  const clip = "https://video.yandex.net/get-music-content/clip.mp4";

  it("plays the clip as a muted, looping background layer", async () => {
    const el = document.createElement("div");
    const bg = new Background(el);
    bg.setStyle("dynamic");
    await bg.setCover(cover, undefined, clip);
    const layer = el.querySelector<HTMLElement>(".VideoBackground");
    const video = layer!.querySelector("video")!;
    expect(video.src).toBe(clip);
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(layer!.classList.contains("is-pending")).toBe(true);
    video.dispatchEvent(new Event("canplay"));
    expect(layer!.classList.contains("is-pending")).toBe(false);
    expect(layer!.classList.contains("transition_In")).toBe(true);
    bg.destroy();
  });

  it("retires the clip when the background is turned off", async () => {
    vi.useFakeTimers();
    const el = document.createElement("div");
    const bg = new Background(el);
    bg.setStyle("dynamic");
    await bg.setCover(cover, undefined, clip);
    bg.setStyle("none");
    vi.advanceTimersByTime(2000);
    expect(el.querySelectorAll("video")).toHaveLength(0);
    bg.destroy();
    vi.useRealTimers();
  });

  it("falls back to the cover when the next track has no clip", async () => {
    vi.useFakeTimers();
    const el = document.createElement("div");
    const bg = new Background(el);
    bg.setStyle("cover");
    await bg.setCover(cover, undefined, clip);
    await bg.setCover(cover, undefined, undefined);
    vi.advanceTimersByTime(2000);
    expect(el.querySelector("video")).toBeNull();
    expect(el.querySelector(".StaticBackground")).not.toBeNull();
    bg.destroy();
    vi.useRealTimers();
  });

  it("falls back to the cover when the clip fails to load", async () => {
    const el = document.createElement("div");
    const bg = new Background(el);
    bg.setStyle("cover");
    await bg.setCover(cover, undefined, clip);
    el.querySelector("video")!.dispatchEvent(new Event("error"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(el.querySelector("video")).toBeNull();
    expect(el.querySelector(".StaticBackground")).not.toBeNull();
    bg.destroy();
  });
});
