// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isAppleTouch } from "../src/components/board/callEffects";

test("iPhones and iPads are told apart from other devices, whatever the browser", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  const chromeOnIphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1";
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
  const android = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
  assert.equal(isAppleTouch({ userAgent: iphone, platform: "iPhone", maxTouchPoints: 5 }), true);
  assert.equal(isAppleTouch({ userAgent: chromeOnIphone, platform: "iPhone", maxTouchPoints: 5 }), true);
  // An iPad asking for the desktop site says it is a Mac, but has a touch screen.
  assert.equal(isAppleTouch({ userAgent: mac, platform: "MacIntel", maxTouchPoints: 5 }), true);
  assert.equal(isAppleTouch({ userAgent: mac, platform: "MacIntel", maxTouchPoints: 0 }), false);
  assert.equal(isAppleTouch({ userAgent: android, platform: "Linux armv81", maxTouchPoints: 5 }), false);
});
