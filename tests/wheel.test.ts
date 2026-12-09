import { test } from "node:test";
import assert from "node:assert/strict";
import { createWheelClassifier, wheelKindOf, zoomEase, WHEEL_RUN_GAP_MS } from "../src/lib/board/wheel";

const ev = (deltaY: number, o: Partial<{ deltaX: number; deltaMode: number; wheelDeltaY: number; timeStamp: number }> = {}) =>
  ({ deltaX: 0, deltaY, deltaMode: 0, timeStamp: 0, ...o });

test("a mouse wheel notch is a mouse on every system", () => {
  assert.equal(wheelKindOf(ev(100, { wheelDeltaY: -120 })), "mouse"); // Chrome on Windows and Linux
  assert.equal(wheelKindOf(ev(111.11, { wheelDeltaY: -120 })), "mouse"); // Windows at 90% display scaling
  assert.equal(wheelKindOf(ev(4.000244140625, { wheelDeltaY: -120 })), "mouse"); // a mouse on a Mac
  assert.equal(wheelKindOf(ev(3, { deltaMode: 1 })), "mouse"); // Firefox counts lines
  assert.equal(wheelKindOf(ev(100)), "mouse"); // no notch count at all
});

test("a trackpad is a trackpad, however fast the swipe", () => {
  assert.equal(wheelKindOf(ev(2, { wheelDeltaY: -6 })), "trackpad");
  assert.equal(wheelKindOf(ev(1.25, { deltaX: 0.5, wheelDeltaY: -3.75 })), "trackpad");
  // A fast swipe straight down on a Mac: big whole steps that used to be taken for a wheel notch.
  assert.equal(wheelKindOf(ev(40, { wheelDeltaY: -120 })), "trackpad");
  assert.equal(wheelKindOf(ev(86, { wheelDeltaY: -258 })), "trackpad");
  // A Windows precision touchpad.
  assert.equal(wheelKindOf(ev(50, { wheelDeltaY: -60 })), "trackpad");
  assert.equal(wheelKindOf(ev(7.5)), "trackpad");
  // Sideways as well as down: never a wheel, whatever the notch count says.
  assert.equal(wheelKindOf(ev(100, { deltaX: 12, wheelDeltaY: -120 })), "trackpad");
});

test("a run of events keeps the device it started with", () => {
  const kind = createWheelClassifier();
  // A swipe that starts slow and speeds up to steps that look like wheel notches on their own.
  assert.equal(kind(ev(3, { timeStamp: 0 })), "trackpad");
  assert.equal(kind(ev(48, { timeStamp: 16 })), "trackpad");
  assert.equal(kind(ev(120, { timeStamp: 32 })), "trackpad");
  // After a pause, a wheel notch is read afresh.
  assert.equal(kind(ev(120, { timeStamp: 32 + WHEEL_RUN_GAP_MS })), "mouse");
  // A free-spinning wheel slows down to small steps: still the mouse.
  assert.equal(kind(ev(12, { timeStamp: 32 + WHEEL_RUN_GAP_MS + 40 })), "mouse");
  // Lines are certain even in the middle of a run.
  const k2 = createWheelClassifier();
  assert.equal(k2(ev(2, { timeStamp: 0 })), "trackpad");
  assert.equal(k2(ev(3, { deltaMode: 1, timeStamp: 10 })), "mouse");
});

test("zoom easing covers the same ground at any frame rate", () => {
  assert.equal(zoomEase(0), 0);
  assert.ok(Math.abs(zoomEase(45) - 0.5) < 1e-9);
  // Two 8 ms frames (120 Hz) get as far as one 16 ms frame (60 Hz).
  const two = 1 - (1 - zoomEase(8)) * (1 - zoomEase(8));
  assert.ok(Math.abs(two - zoomEase(16)) < 1e-9);
  assert.ok(zoomEase(400) > 0.99);
});
