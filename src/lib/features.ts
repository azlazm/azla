/** Routes for features that are not built yet. */
export const upcoming = ["start", "join"] as const;
export type Upcoming = (typeof upcoming)[number];
