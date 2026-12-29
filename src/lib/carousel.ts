/** The next or previous card, wrapping at both ends. */
export const nextIndex = (current: number, step: number, count: number) => (count < 1 ? 0 : (((current + step) % count) + count) % count);
