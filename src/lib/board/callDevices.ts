/**
 * Which microphone, camera and speaker a call uses. The choice is kept on the device for the next call;
 * a device that is gone (unplugged headset) falls back to the system's default.
 */

export type CallDevices = { mic?: string; cam?: string; speaker?: string };
export type DeviceOption = { id: string; label: string; /** The piece of hardware it is part of: a headset's microphone and its earphones share one. */ group?: string };
export type DeviceLists = { mics: DeviceOption[]; cams: DeviceOption[]; speakers: DeviceOption[] };

export const NO_DEVICES: DeviceLists = { mics: [], cams: [], speakers: [] };
const KEY = "schema.callDevices";

const clean = (v: unknown) => (typeof v === "string" && v && v.length < 300 ? v : undefined);

export function readDevices(): CallDevices {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return v && typeof v === "object" ? { mic: clean(v.mic), cam: clean(v.cam), speaker: clean(v.speaker) } : {};
  } catch { return {}; }
}
export function writeDevices(d: CallDevices) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode */ } }

/**
 * The devices to pick from, by kind. Leaves out the browser's "default" and "communications" entries (the
 * picker has its own "system default"), entries without an id (before the browser was allowed to use them)
 * and repeats. A label can be empty; the picker then numbers it.
 */
export function deviceLists(all: { kind: string; deviceId: string; label: string; groupId?: string }[]): DeviceLists {
  const out: DeviceLists = { mics: [], cams: [], speakers: [] };
  const into: Record<string, DeviceOption[]> = { audioinput: out.mics, videoinput: out.cams, audiooutput: out.speakers };
  for (const d of all) {
    const list = into[d.kind];
    if (!list || !d.deviceId || d.deviceId === "default" || d.deviceId === "communications" || list.some((o) => o.id === d.deviceId)) continue;
    list.push(d.groupId ? { id: d.deviceId, label: d.label.trim(), group: d.groupId } : { id: d.deviceId, label: d.label.trim() });
  }
  return out;
}

/** The entry the picker shows as chosen: the saved one while it is plugged in, else the one in use, else the system default (""). */
export function chosenDevice(list: DeviceOption[], saved: string | undefined, inUse?: string): string {
  if (saved && list.some((o) => o.id === saved)) return saved;
  if (inUse && list.some((o) => o.id === inUse)) return inUse;
  return "";
}

/** What to ask the browser for: that very device when one is chosen, the given defaults otherwise. */
export function deviceConstraint<T extends object>(base: T, id: string | undefined): T & { deviceId?: { exact: string } } {
  return id ? { ...base, deviceId: { exact: id } } : base;
}

/** The speaker entry that says "the system's own, whatever the microphone is" (an empty choice follows a headset). */
export const SYSTEM_SPEAKER = "default";

const HEADSET = /bluetooth|hands-?free|headset|head-?phones|ear(buds|phones)|airpods|buds/i;

/**
 * The earphones of the headset whose microphone is in use, if it is one. A wireless headset in a call often
 * goes silent on the system's default output (its music side) and only plays through its call side, which is
 * the speaker that belongs to the same hardware as its microphone. Built-in microphones are left alone: the
 * laptop's own speakers are rarely where someone with other speakers wants the call.
 */
export function headsetSpeaker(lists: DeviceLists, micInUse: string | undefined): string | undefined {
  const mic = lists.mics.find((m) => m.id === micInUse);
  if (!mic?.group || !HEADSET.test(mic.label)) return undefined;
  const same = lists.speakers.filter((s) => s.group === mic.group);
  return (same.find((s) => s.label === mic.label) ?? same[0])?.id;
}

/**
 * Where the call's sound goes ("" is the system's own): the speaker picked while it is plugged in, the
 * system's when that was asked for, and otherwise the headset the microphone belongs to.
 */
export function speakerSink(lists: DeviceLists, saved: string | undefined, micInUse: string | undefined): string {
  if (saved === SYSTEM_SPEAKER) return "";
  if (saved && lists.speakers.some((o) => o.id === saved)) return saved;
  return headsetSpeaker(lists, micInUse) ?? "";
}
