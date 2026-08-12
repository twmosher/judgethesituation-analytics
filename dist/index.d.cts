declare const eventNames: readonly ["landing_view", "game_impression", "game_start", "first_decision", "round_complete", "game_complete", "result_view", "share_click", "replay_start", "feedback_submit", "error"];
type GameEventName = (typeof eventNames)[number];
type EventProperty = string | number | boolean | null;
type EventProperties = Record<string, EventProperty>;
type AnalyticsConfig = {
    gameSlug: string;
    gameVersion: string;
    endpoint?: string;
    campaignCode?: string;
    disabled?: boolean;
    debug?: boolean;
    cookieDomain?: string;
};
type AnalyticsEvent = {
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
type GameAnalytics = {
    track: (eventName: GameEventName, properties?: EventProperties) => AnalyticsEvent | null;
    trackOnce: (eventName: GameEventName, properties?: EventProperties, key?: string) => AnalyticsEvent | null;
    newSession: () => string;
    flush: () => Promise<void>;
    getContext: () => {
        visitorId: string;
        sessionId: string;
        campaignCode?: string;
    };
};
declare function createGameAnalytics(config: AnalyticsConfig): GameAnalytics;

export { type AnalyticsConfig, type AnalyticsEvent, type EventProperties, type EventProperty, type GameAnalytics, type GameEventName, createGameAnalytics, eventNames };
