// ReachVideoCover (github.com/Hazzz895/ReachVideoCover) plays Yandex Music's video cover
// (track.backgroundVideoUri) in the fullscreen player. SP Lyrics shows that same clip as its
// background, but only when ReachVideoCover is installed and enabled — its presence is the
// user's opt-in to video covers.
//
// Web-addons run in isolated worlds, so api.client.getSettings(otherId) throws and there is no
// readable addon registry. The DOM is shared: PulseSync injects each enabled addon's CSS as
// <style data-pulsesync-isolated-addon="{metadata.id}"> (cssScope "global" for ReachVideoCover),
// and removes it on disable. That tag is the presence signal. The id is ReachVideoCover's
// metadata.id, stable across its GitHub and store builds.
const REACH_VIDEO_COVER_ID = "491c94cc5b06a7c3b6a230b7";
const STYLE_SELECTOR = `style[data-pulsesync-isolated-addon="${REACH_VIDEO_COVER_ID}"]`;

export function watchReachVideoCover(doc: Document, onChange: (present: boolean) => void): () => void {
  let present = Boolean(doc.querySelector(STYLE_SELECTOR));
  onChange(present);
  if (typeof MutationObserver === "undefined") return () => {};
  const observer = new MutationObserver(() => {
    const next = Boolean(doc.querySelector(STYLE_SELECTOR));
    if (next !== present) {
      present = next;
      onChange(next);
    }
  });
  observer.observe(doc.head ?? doc.documentElement, { childList: true, subtree: true });
  return () => observer.disconnect();
}