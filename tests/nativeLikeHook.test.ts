/** @vitest-environment happy-dom */
import { afterEach, expect, it, vi } from "vitest";
import { findNativeLikeButton, installNativeLikeHook, readNativeLikeState, type NativeLikeHook } from "../src/app/NativeLikeHook";

const hooks: NativeLikeHook[] = [];
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  for (const hook of hooks.splice(0)) hook.dispose();
  document.body.innerHTML = "";
});

it("finds only the player-bar like button, ignoring track cards and fullscreen modal", () => {
  document.body.innerHTML = `
    <main><button id="card" data-test-id="LIKE_BUTTON" aria-pressed="true"></button></main>
    <div data-test-id="FULLSCREEN_PLAYER_MODAL"><button id="modal" data-test-id="LIKE_BUTTON" aria-pressed="true"></button></div>`;
  expect(findNativeLikeButton(document)).toBeNull();
  expect(readNativeLikeState(document)).toEqual({ hasNativeButton: false, liked: false, canLike: true });

  document.body.insertAdjacentHTML(
    "beforeend",
    `<section data-test-id="PLAYERBAR_DESKTOP"><button id="bar" data-test-id="LIKE_BUTTON" aria-pressed="false"></button></section>`,
  );
  expect(findNativeLikeButton(document)?.id).toBe("bar");
  expect(readNativeLikeState(document)).toEqual({ hasNativeButton: true, liked: false, canLike: true });
});

it("watches aria-pressed and disabled changes until disposed", async () => {
  document.body.innerHTML = `<section data-test-id="PLAYERBAR_DESKTOP"><button id="bar" data-test-id="LIKE_BUTTON" aria-pressed="false"></button></section>`;
  const button = document.getElementById("bar") as HTMLButtonElement;
  const onChange = vi.fn();
  const hook = installNativeLikeHook(document, onChange);
  hooks.push(hook);

  button.setAttribute("aria-pressed", "true");
  await settle();
  expect(onChange).toHaveBeenLastCalledWith({ hasNativeButton: true, liked: true, canLike: true });

  button.disabled = true;
  await settle();
  expect(onChange).toHaveBeenLastCalledWith({ hasNativeButton: true, liked: true, canLike: false });

  // Unrelated attribute changes do not emit duplicate events.
  button.setAttribute("data-unrelated", "1");
  await settle();
  expect(onChange).toHaveBeenCalledTimes(2);

  hook.dispose();
  button.setAttribute("aria-pressed", "false");
  await settle();
  expect(onChange).toHaveBeenCalledTimes(2);
});
