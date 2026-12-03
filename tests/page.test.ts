/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";

const kawarps = vi.hoisted(() => ({ created: 0 }));
vi.mock("@kawarp/core", () => ({
  default: class {
    constructor() {
      kawarps.created++;
    }
    loadImage = async () => {};
    start() {}
    renderFrame() {}
    setOptions() {}
    dispose() {}
  },
}));
import type { Host } from "../src/core/host";
import { PlayerClock } from "../src/core/PlayerClock";
import { DEFAULT_SETTINGS } from "../src/settings";
import { Scroller } from "../src/render/Scroller";
import { parseLrc } from "../src/sources/lrc";
import { LyricsPage } from "../src/ui/Page";
import { fakeHost } from "./helpers/fakeHost";

const pages: LyricsPage[] = [];
function newPage(host: Host = fakeHost()): LyricsPage {
  const page = new LyricsPage({ host, clock: new PlayerClock() });
  pages.push(page);
  return page;
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
  document.dispatchEvent(new Event("visibilitychange"));
}

afterEach(() => {
  for (const page of pages.splice(0)) page.destroy();
  setHidden(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

// Like Yandex Music's own lyrics view: over the whole window, cover on one side, lyrics on the other.
it("opens over the whole window with the cover beside the lyrics", () => {
  const page = newPage();
  page.open();
  expect(document.getElementById("SpicyLyricsHost")!.classList.contains("Mode_Cinema")).toBe(true);
  expect(document.getElementById("SpicyLyricsPage")!.classList.contains("NowBarStatus__Open")).toBe(true);
});

// The title bar follows the cover color in cinema mode and is restored on close.
it("recolors the title bar in cinema and restores it on close", () => {
  vi.useFakeTimers();
  const titleBar = document.createElement("div");
  titleBar.className = "TitleBar_root__test";
  document.body.appendChild(titleBar);
  const page = newPage();
  page.setTrack({ id: "1", title: "Song", artists: ["A"], durationMs: 1000, averageColor: "#123456", isUgc: false });
  page.open();
  expect(titleBar.style.backgroundColor).not.toBe("");
  page.close();
  vi.advanceTimersByTime(300);
  expect(titleBar.style.backgroundColor).toBe("");
  titleBar.remove();
});

// Spicy Lyrics starts with the NowBar closed (uiState $isNowBarOpen = false) in its page view.
it("keeps the NowBar closed in the content-area view, like Spicy Lyrics", async () => {
  const page = newPage();
  await Promise.resolve();
  page.open("page");
  const classes = document.getElementById("SpicyLyricsPage")!.classList;
  expect(classes.contains("NowBarStatus__Closed")).toBe(true);
  page.open("cinema");
  expect(classes.contains("NowBarStatus__Open")).toBe(true);
});

// Yandex Music's fullscreen player leaves with a 0.3 s fade and slide down.
describe("closing", () => {
  it("slides away before it goes", () => {
    vi.useFakeTimers();
    const page = newPage();
    page.open();
    vi.advanceTimersByTime(50);
    const host = document.getElementById("SpicyLyricsHost")!;
    expect(host.classList.contains("Visible")).toBe(true);
    page.close();
    expect(page.isOpen).toBe(false);
    expect(host.classList.contains("Visible")).toBe(false);
    expect(host.isConnected).toBe(true);
    vi.advanceTimersByTime(300);
    expect(host.isConnected).toBe(false);
  });

  it("stays when opened again while sliding away", () => {
    vi.useFakeTimers();
    const page = newPage();
    page.open();
    vi.advanceTimersByTime(50);
    page.close();
    page.open();
    vi.advanceTimersByTime(400);
    const host = document.getElementById("SpicyLyricsHost")!;
    expect(host.isConnected).toBe(true);
    expect(host.classList.contains("Visible")).toBe(true);
    expect(page.isOpen).toBe(true);
  });
});

// Yandex Music's lyrics view: the cover moves from the centre to its side and the lyrics fade in
// from the cover's place, 0.8 s ease-in-out, each overshooting by 1% of the width.
describe("entrance", () => {
  const rects: Record<string, { left: number; width: number }> = {};
  function layout() {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const key = this.id === "SpicyLyricsPage" ? "page" : this.classList.contains("NowBar") ? "nowBar" : "";
      const { left, width } = rects[key] ?? { left: 0, width: 0 };
      return { left, width, right: left + width, top: 0, bottom: 600, height: 600, x: left, y: 0, toJSON: () => ({}) } as DOMRect;
    });
  }
  function recordAnimations() {
    const calls: { element: HTMLElement; keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value(this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
        calls.push({ element: this, keyframes, options });
        return { cancel() {}, finished: Promise.resolve() };
      },
    });
    return calls;
  }
  afterEach(() => {
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
  });

  it("brings the cover in from the centre and the lyrics in from the cover", async () => {
    rects.page = { left: 0, width: 1000 };
    rects.nowBar = { left: 100, width: 300 };
    layout();
    const calls = recordAnimations();
    newPage().open();
    await nextFrame();
    const nowBar = calls.find((call) => call.element.classList.contains("NowBar"))!;
    const lyrics = calls.find((call) => call.element.classList.contains("LyricsContainer"))!;
    expect(nowBar.keyframes).toEqual([{ transform: "translateX(250px)" }, { transform: "translateX(-10px)", offset: 0.5 }, { transform: "none" }]);
    expect(nowBar.options).toMatchObject({ duration: 800, easing: "ease-in-out" });
    expect(lyrics.keyframes).toEqual([
      { opacity: 0, transform: "translateX(-400px)" },
      { transform: "translateX(10px)", offset: 0.5 },
      { opacity: 1, transform: "none" },
    ]);
  });

  it("mirrors it when the cover is on the right", async () => {
    rects.page = { left: 0, width: 1000 };
    rects.nowBar = { left: 600, width: 300 };
    layout();
    const calls = recordAnimations();
    const host = fakeHost();
    await host.storage.set("view", { nowBarOpen: false, nowBarSide: "right" });
    const page = newPage(host);
    await new Promise((resolve) => setTimeout(resolve, 0));
    page.open();
    await nextFrame();
    const nowBar = calls.find((call) => call.element.classList.contains("NowBar"))!;
    const lyrics = calls.find((call) => call.element.classList.contains("LyricsContainer"))!;
    expect(nowBar.keyframes[0]).toEqual({ transform: "translateX(-250px)" });
    expect(nowBar.keyframes[1]).toEqual({ transform: "translateX(10px)", offset: 0.5 });
    expect(lyrics.keyframes[0]).toEqual({ opacity: 0, transform: "translateX(400px)" });
  });

  it("keeps still when the system asks for less motion", async () => {
    rects.page = { left: 0, width: 1000 };
    rects.nowBar = { left: 100, width: 300 };
    layout();
    const calls = recordAnimations();
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    newPage().open();
    await nextFrame();
    expect(calls).toHaveLength(0);
  });
});

it("puts the view controls in the top corner, as in Yandex Music's player", () => {
  newPage().open();
  const controls = document.querySelector("#SpicyLyricsPage .ContentBox > .ViewControls")!;
  expect(controls).not.toBeNull();
  expect(controls.querySelector("#Close")).not.toBeNull();
});

it("opens empty, without a 'not found' notice, before anything plays", () => {
  const page = newPage();
  page.open();
  expect(document.querySelector("#SpicyLyricsPage .LyricsNotice")).toBeNull();
  page.setLyrics({ status: "none" });
  expect(document.querySelector("#SpicyLyricsPage .LyricsNotice")).not.toBeNull();
  page.setLyrics({ status: "idle" });
  expect(document.querySelector("#SpicyLyricsPage .LyricsNotice")).toBeNull();
});

it("pauses the frame loop while the window is hidden and resumes it once", () => {
  const page = newPage();
  page.open();
  const raf = vi.spyOn(window, "requestAnimationFrame");
  const cancel = vi.spyOn(window, "cancelAnimationFrame");
  setHidden(true);
  expect(cancel).toHaveBeenCalled();
  setHidden(true);
  expect(raf).not.toHaveBeenCalled();
  setHidden(false);
  expect(raf).toHaveBeenCalledTimes(1);
  setHidden(false);
  expect(raf).toHaveBeenCalledTimes(1);
  page.destroy();
  setHidden(true);
  setHidden(false);
  expect(raf).toHaveBeenCalledTimes(1);
});

it("never starts the WebGL background when another background style is chosen", () => {
  const page = newPage(fakeHost({ getSettings: () => ({ ...DEFAULT_SETTINGS, backgroundStyle: "cover" }) }));
  page.setTrack({ id: "1", title: "t", artists: [], durationMs: 1000, coverUrl: "https://avatars.yandex.net/x/1000x1000", isUgc: false });
  kawarps.created = 0;
  page.open();
  expect(kawarps.created).toBe(0);
});

it("shows ReachVideoCover's clip only while the addon is present", async () => {
  const page = newPage(fakeHost({ getSettings: () => ({ ...DEFAULT_SETTINGS, backgroundStyle: "cover" }) }));
  page.setTrack({
    id: "1",
    title: "t",
    artists: [],
    durationMs: 1000,
    coverUrl: "https://avatars.yandex.net/x/1000x1000",
    videoUrl: "https://video.yandex.net/clip.mp4",
    isUgc: false,
  });
  page.open();
  const liveVideo = () => document.querySelector("#SpicyLyricsPage .VideoBackground:not(.transition_Out) video");
  expect(liveVideo()).toBeNull();
  page.setReachVideoCover(true);
  expect(liveVideo()).not.toBeNull();
  page.setReachVideoCover(false);
  // The cover preloads before the clip fades out; let that settle.
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(liveVideo()).toBeNull();
});

it("lets the settings disable the video background and set its blur", () => {
  const track = {
    id: "1",
    title: "t",
    artists: [],
    durationMs: 1000,
    coverUrl: "https://avatars.yandex.net/x/1000x1000",
    videoUrl: "https://video.yandex.net/clip.mp4",
    isUgc: false,
  };
  const off = newPage(fakeHost({ getSettings: () => ({ ...DEFAULT_SETTINGS, backgroundStyle: "cover", useReachVideoCover: false }) }));
  off.setReachVideoCover(true);
  off.setTrack(track);
  off.open();
  expect(document.querySelector("#SpicyLyricsPage .VideoBackground")).toBeNull();
  off.destroy();

  const blurred = newPage(fakeHost({ getSettings: () => ({ ...DEFAULT_SETTINGS, backgroundStyle: "cover", reachVideoBlur: 50 }) }));
  blurred.setReachVideoCover(true);
  blurred.setTrack(track);
  blurred.open();
  expect(document.querySelector("#SpicyLyricsPage .VideoBackground video")).not.toBeNull();
  expect(document.getElementById("SpicyLyricsPage")!.style.getPropertyValue("--SpicyVideoBlur")).toBe("20px");
});

it("re-gates the clip when the video-background setting changes while open", async () => {
  const page = newPage(fakeHost({ getSettings: () => ({ ...DEFAULT_SETTINGS, backgroundStyle: "cover" }) }));
  page.setReachVideoCover(true);
  page.setTrack({
    id: "1",
    title: "t",
    artists: [],
    durationMs: 1000,
    coverUrl: "https://avatars.yandex.net/x/1000x1000",
    videoUrl: "https://video.yandex.net/clip.mp4",
    isUgc: false,
  });
  page.open();
  expect(document.querySelector("#SpicyLyricsPage .VideoBackground video")).not.toBeNull();
  page.applySettings({ ...DEFAULT_SETTINGS, backgroundStyle: "cover", useReachVideoCover: false });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(document.querySelector("#SpicyLyricsPage .VideoBackground:not(.transition_Out)")).toBeNull();
});

it("runs the cinema background under Yandex Music's title bar", () => {
  const bar = document.createElement("div");
  bar.className = "TitleBar_root__QjdOZ";
  bar.getBoundingClientRect = () => ({ top: 0, bottom: 32, left: 0, right: 1024, width: 1024, height: 32, x: 0, y: 0, toJSON: () => ({}) });
  document.body.appendChild(bar);
  const page = newPage();
  page.open("cinema");
  const host = document.getElementById("SpicyLyricsHost")!;
  expect(host.style.top).toBe("0px");
  expect(host.style.height).toBe(`${window.innerHeight}px`);
  expect(host.style.getPropertyValue("--SpicyTitleBarHeight")).toBe("32px");
  page.open("page");
  expect(host.style.top).toBe("0px");
  expect(host.style.getPropertyValue("--SpicyTitleBarHeight")).toBe("0px");
  bar.remove();
});

it("logs instead of throwing when a page event handler fails", () => {
  const error = vi.fn();
  const page = newPage(
    fakeHost({
      seek: () => {
        throw new Error("rpc");
      },
      log: { info: () => {}, warn: () => {}, error },
    }),
  );
  page.open();
  page.setLyrics({ status: "ready", lyrics: parseLrc("[00:01.00]one\n[00:03.00]two", { source: "yandex" })! });
  const line = [...document.querySelectorAll<HTMLElement>("#SpicyLyricsPage .line")].find((el) => el.textContent === "two")!;
  line.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(error).toHaveBeenCalledTimes(1);
  vi.spyOn(LyricsPage.prototype, "close").mockImplementationOnce(() => {
    throw new Error("close");
  });
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(error).toHaveBeenCalledTimes(2);
});

// Spicy's hover background is fitted to the words of the line under the pointer (lineHover.ts).
it("fits a line's hover background to its words when the pointer comes in", () => {
  const rect = (left: number, width: number) =>
    ({ left, width, right: left + width, top: 0, bottom: 40, height: 40, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
  if (typeof Range.prototype.getClientRects !== "function") {
    Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, writable: true, value: () => [] });
  }
  vi.spyOn(Range.prototype, "getClientRects").mockReturnValue([rect(110, 300)] as unknown as DOMRectList);
  const page = newPage();
  page.open();
  page.setLyrics({ status: "ready", lyrics: parseLrc("[00:01.00]one\n[00:03.00]two", { source: "yandex" })! });
  const line = [...document.querySelectorAll<HTMLElement>("#SpicyLyricsPage .line")].find((el) => el.textContent === "two")!;
  line.getBoundingClientRect = () => rect(100, 600);
  Object.defineProperty(line, "offsetWidth", { configurable: true, value: 600 });
  line.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  expect(line.style.getPropertyValue("--HoverWidth")).toBe("300px");
  expect(line.style.getPropertyValue("--HoverLeft")).toBe("10px");
});

// The lyrics column's padding eases on every view change, and the lyrics area changes size with
// the view and the window: the active line is held in the centre until the layout has settled.
it("holds the active line in the centre while a view change or a resize settles", () => {
  const observed = new Map<Element, () => void>();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: () => void) {}
      observe(target: Element) {
        observed.set(target, this.callback);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  const hold = vi.spyOn(Scroller.prototype, "holdCentre");
  const page = newPage();
  page.open();
  hold.mockClear();
  (document.querySelector("#SpicyLyricsPage #CinemaExit") as HTMLElement).click();
  expect(hold).toHaveBeenCalledTimes(1);
  observed.get(document.querySelector("#SpicyLyricsPage .LyricsContent")!)!();
  expect(hold).toHaveBeenCalledTimes(2);
});

// A view picked with the view controls is what the lyrics button opens next time; a one-off
// open in another view (from Yandex Music's fullscreen player) does not change that.
it("remembers the view picked with the controls, not a one-off one", () => {
  vi.useFakeTimers();
  const page = newPage();
  page.open();
  (document.querySelector("#SpicyLyricsPage #CinemaExit") as HTMLElement).click();
  expect(document.getElementById("SpicyLyricsHost")!.classList.contains("Mode_Page")).toBe(true);
  page.close();
  vi.advanceTimersByTime(300);
  page.open("cinema");
  expect(document.getElementById("SpicyLyricsHost")!.classList.contains("Mode_Cinema")).toBe(true);
  page.close();
  vi.advanceTimersByTime(300);
  page.open();
  expect(document.getElementById("SpicyLyricsHost")!.classList.contains("Mode_Page")).toBe(true);
});

// On My Wave the window's title bar is transparent over the wave's gradient; while the view
// covers the window below it, ym.css gives it the background it has on other pages.
it("marks the window while the view covers it, until the view has gone", () => {
  vi.useFakeTimers();
  const marked = () => document.documentElement.classList.contains("SpicyLyricsCoversWindow");
  const page = newPage();
  page.open();
  expect(marked()).toBe(true);
  (document.querySelector("#SpicyLyricsPage #CinemaExit") as HTMLElement).click();
  expect(marked()).toBe(false);
  (document.querySelector("#SpicyLyricsPage #CinemaView") as HTMLElement).click();
  expect(marked()).toBe(true);
  page.close();
  expect(marked()).toBe(true);
  vi.advanceTimersByTime(300);
  expect(marked()).toBe(false);
});

// My Wave paints its gradient on the layout root, which shows around the panel of the page view
// (ym.css fades it while the mark is set): it goes with the first frame of the slide-out.
it("marks the window while the page view is open, until it starts to close", () => {
  vi.useFakeTimers();
  const marked = () => document.documentElement.classList.contains("SpicyLyricsInContent");
  const page = newPage();
  page.open("page");
  expect(marked()).toBe(true);
  page.open("cinema");
  expect(marked()).toBe(false);
  page.open("page");
  expect(marked()).toBe(true);
  page.close();
  expect(marked()).toBe(false);
  page.open("page");
  expect(marked()).toBe(true);
  page.close();
  vi.advanceTimersByTime(300);
  expect(marked()).toBe(false);
});

it("keeps track like state across open and close and wires clicks to onToggleLike", () => {
  vi.useFakeTimers();
  const onToggleLike = vi.fn();
  const page = new LyricsPage({ host: fakeHost(), clock: new PlayerClock(), onToggleLike });
  pages.push(page);
  page.setTrack({ id: "1", title: "Song", artists: ["A"], durationMs: 1000, isUgc: false });
  page.setLikeState({ liked: true, canLike: true });
  page.open();
  const button = document.querySelector<HTMLButtonElement>("#SpicyLyricsPage .LikeButton")!;
  expect(button.hidden).toBe(false);
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(button.classList.contains("Liked")).toBe(true);
  button.click();
  expect(onToggleLike).toHaveBeenCalledTimes(1);
  page.close();
  vi.advanceTimersByTime(300);
  page.setLikeState({ liked: false, canLike: true });
  page.open();
  expect(document.querySelector<HTMLButtonElement>("#SpicyLyricsPage .LikeButton")!.getAttribute("aria-pressed")).toBe("false");
});
