/** One seat stays free for the host until they are connected. Reconnecting does not take a second seat. */
export function roomIsFull(connected: string[], me: string, host: string | undefined, capacity: number) {
  const others = connected.filter((id) => id !== me);
  const hostSeat = !host || me === host || others.includes(host) ? 0 : 1;
  return others.length + hostSeat >= capacity;
}
