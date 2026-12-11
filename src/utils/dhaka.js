// The store runs on Dhaka time (UTC+6, no daylight saving).
const TZ_OFFSET_MS = 6 * 60 * 60 * 1000;

/** "2026-12-11" for a moment (default now), in Dhaka time. */
export const dhakaDate = (date = new Date()) => new Date(date.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
