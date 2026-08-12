export const eventNames = [
  "landing_view",
  "game_impression",
  "game_start",
  "first_decision",
  "round_complete",
  "game_complete",
  "result_view",
  "share_click",
  "replay_start",
  "feedback_submit",
  "error",
] as const;

export type GameEventName = (typeof eventNames)[number];
export type EventProperty = string | number | boolean | null;
export type EventProperties = Record<string, EventProperty>;

export type AnalyticsConfig = {
  gameSlug: string;
  gameVersion: string;
  endpoint?: string;
  campaignCode?: string;
  disabled?: boolean;
  debug?: boolean;
  cookieDomain?: string;
};

export type AnalyticsEvent = {
  eventId: string;
  eventName: GameEventName;
  sessionId: string;
  visitorId: string;
  gameSlug: string;
  gameVersion: string;
  campaignCode?: string;
  occurredAt: string;
  sequenceNumber: number;
  properties: EventProperties;
};

export type GameAnalytics = {
  track: (eventName: GameEventName, properties?: EventProperties) => AnalyticsEvent | null;
  trackOnce: (eventName: GameEventName, properties?: EventProperties, key?: string) => AnalyticsEvent | null;
  newSession: () => string;
  flush: () => Promise<void>;
  getContext: () => { visitorId: string; sessionId: string; campaignCode?: string };
};

const DEFAULT_ENDPOINT = "https://judgethesituation.com/api/events";
const VISITOR_COOKIE = "jts_visitor_id";
const CAMPAIGN_KEY = "jts_campaign";
const QUEUE_KEY = "jts_event_queue";

function randomId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function safeGet(storage: Storage | undefined, key: string) {
  try { return storage?.getItem(key) ?? undefined; } catch { return undefined; }
}

function safeSet(storage: Storage | undefined, key: string, value: string) {
  try { storage?.setItem(key, value); } catch { /* Storage may be unavailable. */ }
}

function readCookie(name: string) {
  if (typeof document === "undefined") return undefined;
  return document.cookie.split("; ").find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

function writeVisitorCookie(value: string, domain: string) {
  if (typeof document === "undefined") return;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  const domainPart = location.hostname === "localhost" ? "" : `; Domain=${domain}`;
  document.cookie = `${VISITOR_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}${domainPart}`;
}

export function createGameAnalytics(config: AnalyticsConfig): GameAnalytics {
  if (!config.gameSlug.trim() || !config.gameVersion.trim()) throw new Error("gameSlug and gameVersion are required");

  const local = typeof localStorage === "undefined" ? undefined : localStorage;
  const session = typeof sessionStorage === "undefined" ? undefined : sessionStorage;
  const sessionKey = `jts_session_${config.gameSlug}`;
  const sequenceKey = `jts_sequence_${config.gameSlug}`;
  const oncePrefix = `jts_once_${config.gameSlug}_${config.gameVersion}_`;
  const startedAt = Date.now();

  function visitorId() {
    const cookie = readCookie(VISITOR_COOKIE);
    if (cookie) return cookie;
    const fallback = safeGet(local, VISITOR_COOKIE);
    if (fallback) return fallback;
    const value = randomId();
    writeVisitorCookie(value, config.cookieDomain ?? ".judgethesituation.com");
    safeSet(local, VISITOR_COOKIE, value);
    return value;
  }

  function sessionId() {
    const existing = safeGet(session, sessionKey);
    if (existing) return existing;
    const value = randomId();
    safeSet(session, sessionKey, value);
    safeSet(session, sequenceKey, "0");
    return value;
  }

  function campaignCode() {
    if (config.campaignCode) return config.campaignCode;
    const query = typeof location === "undefined" ? undefined : new URLSearchParams(location.search).get(CAMPAIGN_KEY) ?? undefined;
    if (query) safeSet(session, CAMPAIGN_KEY, query);
    return query ?? safeGet(session, CAMPAIGN_KEY);
  }

  function nextSequence() {
    const next = Number(safeGet(session, sequenceKey) ?? "0") + 1;
    safeSet(session, sequenceKey, String(next));
    return next;
  }

  function readQueue(): AnalyticsEvent[] {
    try { return JSON.parse(safeGet(local, QUEUE_KEY) ?? "[]") as AnalyticsEvent[]; } catch { return []; }
  }

  function writeQueue(queue: AnalyticsEvent[]) {
    safeSet(local, QUEUE_KEY, JSON.stringify(queue.slice(-100)));
  }

  function enqueue(event: AnalyticsEvent) {
    const queue = readQueue();
    if (!queue.some((item) => item.eventId === event.eventId)) queue.push(event);
    writeQueue(queue);
  }

  async function deliver(event: AnalyticsEvent) {
    const response = await fetch(config.endpoint ?? DEFAULT_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(event),
      keepalive: true,
    });
    if (!response.ok) throw new Error(`Analytics request failed: ${response.status}`);
  }

  async function flush() {
    if (config.disabled || typeof fetch === "undefined") return;
    const queue = readQueue();
    if (!queue.length) return;
    const pending: AnalyticsEvent[] = [];
    for (const event of queue) {
      try { await deliver(event); } catch { pending.push(event); }
    }
    writeQueue(pending);
  }

  function send(event: AnalyticsEvent) {
    if (config.disabled) return;
    if (config.debug) console.info("[JTS analytics]", event.eventName, event);
    const endpoint = config.endpoint ?? DEFAULT_ENDPOINT;
    const body = JSON.stringify(event);
    const beaconSent = typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function"
      ? navigator.sendBeacon(endpoint, new Blob([body], { type: "application/json" }))
      : false;
    if (!beaconSent) {
      enqueue(event);
      if (typeof navigator === "undefined" || navigator.onLine !== false) void flush();
    }
  }

  function track(eventName: GameEventName, properties: EventProperties = {}) {
    if (config.disabled || typeof window === "undefined") return null;
    const event: AnalyticsEvent = {
      eventId: randomId(),
      eventName,
      sessionId: sessionId(),
      visitorId: visitorId(),
      gameSlug: config.gameSlug,
      gameVersion: config.gameVersion,
      campaignCode: campaignCode(),
      occurredAt: new Date().toISOString(),
      sequenceNumber: nextSequence(),
      properties: { elapsed_ms: Date.now() - startedAt, ...properties },
    };
    send(event);
    return event;
  }

  function trackOnce(eventName: GameEventName, properties: EventProperties = {}, key: string = eventName) {
    const onceKey = `${oncePrefix}${key}`;
    if (safeGet(session, onceKey)) return null;
    safeSet(session, onceKey, "1");
    return track(eventName, properties);
  }

  function newSession() {
    const value = randomId();
    safeSet(session, sessionKey, value);
    safeSet(session, sequenceKey, "0");
    for (const key of Object.keys(session ?? {})) if (key.startsWith(oncePrefix)) session?.removeItem(key);
    return value;
  }

  if (typeof window !== "undefined") {
    window.addEventListener("online", () => void flush(), { passive: true });
    void flush();
  }

  return {
    track,
    trackOnce,
    newSession,
    flush,
    getContext: () => ({ visitorId: visitorId(), sessionId: sessionId(), campaignCode: campaignCode() }),
  };
}
