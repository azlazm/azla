export type Hand = { user_id: string; raised_at: string };
/** A change shown before the database has confirmed it: a hand, or null for "lowered". */
export type Pending = Record<string, Hand | null>;

/** First raised, first served. */
export const sortHands = (hands: Hand[]) =>
  [...hands].sort((a, b) => Date.parse(a.raised_at) - Date.parse(b.raised_at) || a.user_id.localeCompare(b.user_id));

export const handKey = (hand: Hand) => `${hand.user_id}@${hand.raised_at}`;

/** Position in the queue starting at 0, or -1. */
export const handRank = (hands: Hand[], user: string) => hands.findIndex((hand) => hand.user_id === user);

export function mergeHands(saved: Hand[], pending: Pending): Hand[] {
  const others = saved.filter((hand) => !(hand.user_id in pending));
  const added = Object.entries(pending).flatMap(([user, hand]) => (hand ? [saved.find((h) => h.user_id === user) ?? hand] : []));
  return sortHands([...others, ...added]);
}
