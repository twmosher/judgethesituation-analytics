import test from "node:test";
import assert from "node:assert/strict";
import { createGameAnalytics } from "../dist/index.js";

class MemoryStorage {
  #values = new Map();
  getItem(key) { return this.#values.get(key) ?? null; }
  setItem(key, value) { this.#values.set(key, String(value)); }
  removeItem(key) { this.#values.delete(key); }
  key(index) { return [...this.#values.keys()][index] ?? null; }
  get length() { return this.#values.size; }
}

function browser() {
  const listeners = new Map();
  Object.defineProperty(globalThis, "localStorage", { value: new MemoryStorage(), configurable: true });
  Object.defineProperty(globalThis, "sessionStorage", { value: new MemoryStorage(), configurable: true });
  Object.defineProperty(globalThis, "window", { value: { addEventListener: (name, fn) => listeners.set(name, fn) }, configurable: true });
  Object.defineProperty(globalThis, "location", { value: { protocol: "https:", hostname: "test.judgethesituation.com", search: "?jts_campaign=x-test-01" }, configurable: true });
  let cookie = "";
  Object.defineProperty(globalThis, "document", { value: { get cookie() { return cookie; }, set cookie(value) { cookie = value; } }, configurable: true });
  const beacons = [];
  Object.defineProperty(globalThis, "navigator", { value: { onLine: true, sendBeacon: (_url, body) => { beacons.push(body); return true; } }, configurable: true });
  return { beacons };
}

test("adds shared context and increasing sequence numbers", () => {
  const { beacons } = browser();
  const analytics = createGameAnalytics({ gameSlug: "test-game", gameVersion: "1.0.0" });
  const first = analytics.track("game_start");
  const second = analytics.track("first_decision", { round_number: 1 });
  assert.equal(first.gameSlug, "test-game");
  assert.equal(first.gameVersion, "1.0.0");
  assert.equal(first.campaignCode, "x-test-01");
  assert.equal(first.sessionId, second.sessionId);
  assert.equal(first.visitorId, second.visitorId);
  assert.equal(first.sequenceNumber, 1);
  assert.equal(second.sequenceNumber, 2);
  assert.equal(beacons.length, 2);
});

test("trackOnce suppresses duplicate lifecycle events", () => {
  browser();
  const analytics = createGameAnalytics({ gameSlug: "test-game", gameVersion: "1.0.0" });
  assert.ok(analytics.trackOnce("landing_view"));
  assert.equal(analytics.trackOnce("landing_view"), null);
});

test("newSession separates a replay", () => {
  browser();
  const analytics = createGameAnalytics({ gameSlug: "test-game", gameVersion: "1.0.0" });
  const original = analytics.getContext().sessionId;
  const replay = analytics.newSession();
  assert.notEqual(original, replay);
  assert.equal(analytics.track("game_start").sequenceNumber, 1);
});
