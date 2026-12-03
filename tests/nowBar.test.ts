/** @vitest-environment happy-dom */
import { afterEach, expect, it, vi } from "vitest";
import { PlayerClock } from "../src/core/PlayerClock";
import type { TrackInfo } from "../src/core/track";
import { NowBar } from "../src/ui/NowBar";
import { fakeHost } from "./helpers/fakeHost";

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

// Volume changes reach the player throttled, so snapshots lag behind a drag.
it("keeps the dragged volume while the player still reports older levels", () => {
  const setVolume = vi.fn();
  const root = document.createElement("div");
  document.body.appendChild(root);
  const nowBar = new NowBar(root, { host: fakeHost({ setVolume }), clock: new PlayerClock() });
  nowBar.setControlsVisible(true);
  const volume = root.querySelector<HTMLElement>(".VolumeControl")!;
  volume.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientY: 0 }));
  expect(setVolume).toHaveBeenLastCalledWith(0);
  nowBar.setVolume(0.8);
  expect(volume.style.getPropertyValue("--VolumeLevel")).toBe("0.000");
  document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  nowBar.setVolume(0.8);
  expect(volume.style.getPropertyValue("--VolumeLevel")).toBe("0.800");
  nowBar.destroy();
  root.remove();
});

const song: TrackInfo = {
  id: "1",
  title: "Song",
  artists: ["Макс Корж", "Various artists"],
  artistIds: ["975699", null],
  durationMs: 1000,
  isUgc: false,
};

function showTrack(openArtist?: (artistId: string) => void) {
  vi.useFakeTimers();
  const root = document.createElement("div");
  document.body.appendChild(root);
  const nowBar = new NowBar(root, { host: fakeHost(), clock: new PlayerClock(), openArtist });
  nowBar.setTrack(song);
  vi.advanceTimersByTime(500);
  return { artists: root.querySelector<HTMLElement>(".Artists")!, nowBar };
}

// Like the player bar's links: an artist opens its page in Yandex Music.
it("lets each artist with a page open it, by click or keyboard", () => {
  const openArtist = vi.fn();
  const { artists, nowBar } = showTrack(openArtist);
  expect(artists.textContent).toBe("Макс Корж, Various artists");
  const links = [...artists.querySelectorAll<HTMLElement>(".Clickable")];
  expect(links.map((link) => link.textContent)).toEqual(["Макс Корж"]);
  links[0].click();
  expect(openArtist).toHaveBeenLastCalledWith("975699");
  links[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  expect(openArtist).toHaveBeenCalledTimes(2);
  nowBar.destroy();
});

it("shows the artists as plain text when nothing opens them", () => {
  const { artists, nowBar } = showTrack();
  expect(artists.textContent).toBe("Макс Корж, Various artists");
  expect(artists.querySelector(".Clickable")).toBeNull();
  nowBar.destroy();
});

it("shows the like button only for a track, toggles it, and animates only same-track changes", () => {
  const onToggleLike = vi.fn();
  const root = document.createElement("div");
  document.body.appendChild(root);
  const nowBar = new NowBar(root, { host: fakeHost(), clock: new PlayerClock(), onToggleLike });
  const button = root.querySelector<HTMLButtonElement>(".LikeButton")!;

  expect(button.hidden).toBe(true);
  button.click();
  expect(onToggleLike).not.toHaveBeenCalled();

  nowBar.setTrack(song);
  nowBar.setLikeState({ liked: false, canLike: true });
  expect(button.hidden).toBe(false);
  expect(button.getAttribute("aria-pressed")).toBe("false");
  expect(button.classList.contains("Liked")).toBe(false);
  expect(button.classList.contains("AnimatingLike")).toBe(false);

  button.click();
  expect(onToggleLike).toHaveBeenCalledTimes(1);

  // Same track toggled to liked: animates.
  nowBar.setLikeState({ liked: true, canLike: true });
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(button.classList.contains("Liked")).toBe(true);
  expect(button.classList.contains("AnimatingLike")).toBe(true);

  // Same track toggled to unliked: animates unlike.
  nowBar.setLikeState({ liked: false, canLike: true });
  expect(button.getAttribute("aria-pressed")).toBe("false");
  expect(button.classList.contains("AnimatingUnlike")).toBe(true);

  // Switching to a liked track does not trigger the toggle pop animation.
  nowBar.setTrack({ ...song, id: "2" });
  nowBar.setLikeState({ liked: true, canLike: true });
  expect(button.classList.contains("Liked")).toBe(true);
  expect(button.classList.contains("AnimatingLike")).toBe(false);

  // Disabled button ignores clicks.
  nowBar.setLikeState({ liked: true, canLike: false });
  expect(button.disabled).toBe(true);
  button.click();
  expect(onToggleLike).toHaveBeenCalledTimes(1);

  nowBar.setTrack(null);
  expect(button.hidden).toBe(true);
  nowBar.destroy();
});
