import assert from "node:assert/strict";
import test from "node:test";
import { adjacentMusicRate, musicKeyboardTarget, musicShortcut, musicShortcutPosition } from "../../lib/music-shortcuts";

function key(key: string, options: Partial<KeyboardEvent> = {}) {
  return musicShortcut({
    key, code: "", defaultPrevented: false, isComposing: false, altKey: false,
    ctrlKey: false, metaKey: false, shiftKey: false, repeat: false, ...options,
  });
}

test("music controls support English and Persian keyboard layouts", () => {
  assert.deepEqual(key(" "), { type: "play" });
  assert.deepEqual(key("ن", { code: "KeyK" }), { type: "play" });
  assert.deepEqual(key("m"), { type: "mute" });
  assert.deepEqual(key("J"), { type: "seek", value: -10 });
  assert.deepEqual(key("L"), { type: "seek", value: 10 });
  assert.deepEqual(key("ArrowLeft"), { type: "seek", value: -5 });
  assert.deepEqual(key("ArrowRight", { repeat: true }), { type: "seek", value: 5 });
  assert.deepEqual(key("ArrowUp"), { type: "volume", value: 5 });
  assert.deepEqual(key("ArrowDown"), { type: "volume", value: -5 });
  assert.deepEqual(key("۳", { code: "Digit3" }), { type: "percent", value: 30 });
  assert.deepEqual(key("N", { shiftKey: true }), { type: "next" });
  assert.deepEqual(key("P", { shiftKey: true }), { type: "previous" });
  assert.deepEqual(key("؟", { shiftKey: true }), { type: "help" });
  assert.deepEqual(key(">"), { type: "rate", value: 1 });
  assert.deepEqual(key("<"), { type: "rate", value: -1 });
});

test("browser shortcuts, typing composition and duplicate toggles are ignored", () => {
  for (const modifier of ["metaKey", "ctrlKey", "altKey", "isComposing", "defaultPrevented", "repeat"]) {
    assert.equal(key("k", { [modifier]: true }), null);
  }
  assert.equal(key("n"), null);
  assert.equal(key("Shift"), null);
  assert.equal(key("P", { shiftKey: true, repeat: true }), null);
  assert.equal(key("ArrowRight", { shiftKey: true }), null);
});

test("seek targets and speeds stay within the player limits", () => {
  assert.equal(musicShortcutPosition("percent", 70, 0, 120), 84);
  assert.equal(musicShortcutPosition("seek", -10, 4, 120), 0);
  assert.equal(musicShortcutPosition("seek", 5, 118, 120), 119.9);
  assert.equal(musicShortcutPosition("seek", 10, 5, Infinity), null);
  assert.equal(musicShortcutPosition("percent", 10, 5, NaN), null);
  assert.equal(adjacentMusicRate(0.75, -1), 0.75);
  assert.equal(adjacentMusicRate(0.88, 1), 1);
  assert.equal(adjacentMusicRate(1.5, 1), 2);
  assert.equal(adjacentMusicRate(2, 1), 2);
});

test("only the visible music host owns shortcuts and yields to dialogs, video and focused controls", () => {
  const element = (...selectors: string[]) => ({
    closest: (query: string) => selectors.some(selector => query.split(", ").includes(selector)) ? {} : null,
  }) as unknown as Element;
  const body = element();
  const external = element();
  const transport = element("button", ".music-player-transport");
  const host = { open: true, hidden: false, contains: (target: Element) => target !== external };
  let blocker = "";
  const player = {
    closest: () => host,
    isConnected: true,
    ownerDocument: { body, querySelector: (query: string) => blocker && query.includes(blocker) ? {} : null },
  } as unknown as HTMLMediaElement;
  assert.equal(musicKeyboardTarget(player, body, " "), true);
  assert.equal(musicKeyboardTarget(player, external, "k"), false);
  assert.equal(musicKeyboardTarget(player, transport, " "), false);
  assert.equal(musicKeyboardTarget(player, transport, "k"), true);
  for (const selector of ["input", "select", "textarea", "a", "summary", "button", "[role=textbox]", "[role=slider]"]) {
    assert.equal(musicKeyboardTarget(player, element(selector), "k"), false);
  }
  host.hidden = true;
  assert.equal(musicKeyboardTarget(player, body, "k"), false);
  host.hidden = false;
  for (blocker of ["[data-player-frame]", "dialog[open]", "[aria-modal=\"true\"]"]) {
    assert.equal(musicKeyboardTarget(player, body, "k"), false);
  }
});
