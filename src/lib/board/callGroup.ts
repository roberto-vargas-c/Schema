/**
 * Who is in which call on a board.
 *
 * A board has one open call that anyone on it can join (id "open"), and any number of calls between
 * chosen people. Each person in a call publishes the call's id and the people they called (`to`, by user
 * id) in their presence. A call between chosen people is made of everyone its members called: starting
 * from yourself, whoever you called is in, and so is whoever they called. Someone nobody in the call
 * named is never part of it, whatever their own presence claims.
 */

export const OPEN_CALL = "open";

/**
 * A call card on the board (an item, see `EmbedElement.call`) is a call of its own that stays where it was put: anyone on
 * the board can join it from the card, and several can run side by side. Its call id is the card's id behind this prefix.
 */
const CARD_CALL = "card:";
export const cardCallId = (elementId: string) => `${CARD_CALL}${elementId}`;
/** The card a call belongs to, or null for the board's open call and calls between chosen people. */
export const cardOfCall = (id: string | null | undefined) => (id?.startsWith(CARD_CALL) && id.length > CARD_CALL.length ? id.slice(CARD_CALL.length) : null);
/** True for calls anyone on the board can join: the open call and the ones on cards. */
export const anyoneCanJoin = (id: string) => id === OPEN_CALL || cardOfCall(id) !== null;

export type CallPeer = { clientId: number; userId?: string; call?: { id?: string; to?: string[] } | null };

/** Presence from before calls had ids is the open call. */
export const callIdOf = (c: { id?: string }) => c.id || OPEN_CALL;

const toOf = (p: CallPeer) => (Array.isArray(p.call?.to) ? p.call!.to! : []);

/** The user ids a call between chosen people takes in, seen from `meId` who called `myTo`; `members` publish that call's id. */
export function callCircle(meId: string, myTo: string[], members: CallPeer[]): Set<string> {
  const circle = new Set<string>([meId, ...myTo]);
  const counted = new Set<number>();
  for (let grew = true; grew;) {
    grew = false;
    for (const m of members) {
      if (counted.has(m.clientId) || !m.userId || !circle.has(m.userId)) continue;
      counted.add(m.clientId);
      toOf(m).forEach((id) => circle.add(id));
      grew = true;
    }
  }
  return circle;
}

/** The peers in call `id` together with `meId`. */
export function callMembers<T extends CallPeer>(id: string, meId: string, myTo: string[], peers: T[]): T[] {
  const same = peers.filter((p) => p.call && callIdOf(p.call) === id);
  if (anyoneCanJoin(id)) return same;
  const circle = callCircle(meId, myTo, same);
  return same.filter((p) => p.userId && circle.has(p.userId));
}

export type JoinableCall<T extends CallPeer> = {
  id: string;
  members: T[];
  /** Who to name as called when joining, so the call holds together when the person who called leaves. */
  to: string[];
  /** Someone in it called me (and I haven't picked up in another tab): ring. */
  rings: boolean;
};

/** The calls `meId` can join: ones they were called into first, then the ones anyone can join (the open call, and call cards with people in them). */
export function joinableCalls<T extends CallPeer>(meId: string, peers: T[]): JoinableCall<T>[] {
  const byId = new Map<string, T[]>();
  for (const p of peers) {
    if (!p.call) continue;
    const id = callIdOf(p.call);
    byId.set(id, [...(byId.get(id) ?? []), p]);
  }
  const out: JoinableCall<T>[] = [];
  byId.forEach((same, id) => {
    const callers = same.filter((p) => p.userId !== meId && toOf(p).includes(meId));
    const mine = same.some((p) => p.userId === meId);
    if (anyoneCanJoin(id)) {
      out.push({ id, members: same.filter((p) => p.userId !== meId), to: [], rings: callers.length > 0 && !mine });
      return;
    }
    if (callers.length === 0) return;
    const circle = callCircle(meId, callers.map((p) => p.userId!), same);
    out.push({
      id,
      members: same.filter((p) => p.userId && p.userId !== meId && circle.has(p.userId)),
      to: [...circle].filter((u) => u !== meId),
      rings: !mine,
    });
  });
  return out.sort((a, b) => Number(anyoneCanJoin(a.id)) - Number(anyoneCanJoin(b.id)));
}

/** One entry per person (someone with the board open in two tabs is one person), leaving out `meId` and apps working on the board. */
export function peopleOnBoard<T extends CallPeer>(meId: string | null, peers: T[]): (T & { userId: string })[] {
  const seen = new Set<string>();
  const out: (T & { userId: string })[] = [];
  for (const p of peers) {
    if (!p.userId || p.userId === meId || p.userId.startsWith("agent:") || seen.has(p.userId)) continue;
    seen.add(p.userId);
    out.push(p as T & { userId: string });
  }
  return out;
}

/** The people called into my call who haven't joined it. */
export function waitingFor(meId: string, id: string, myTo: string[], peers: CallPeer[]): Set<string> {
  const members = callMembers(id, meId, myTo, peers);
  const called = anyoneCanJoin(id) ? new Set([...myTo, ...members.flatMap(toOf)]) : callCircle(meId, myTo, members);
  called.delete(meId);
  members.forEach((m) => m.userId && called.delete(m.userId));
  return called;
}

/**
 * Who is in each call card's call, by card id, one entry per person (first tab wins). `everyone` is the people on the board
 * with myself among them, so I show on the card I'm in.
 */
export function cardCallPeople<T extends CallPeer>(everyone: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const p of everyone) {
    const card = p.call ? cardOfCall(callIdOf(p.call)) : null;
    if (!card) continue;
    const list = out.get(card) ?? [];
    if (p.userId && list.some((x) => x.userId === p.userId)) continue;
    list.push(p);
    out.set(card, list);
  }
  return out;
}
