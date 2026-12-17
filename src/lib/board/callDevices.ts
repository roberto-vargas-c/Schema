/**
 * Which microphone, camera and speaker a call uses. The choice is kept on the device for the next call;
 * a device that is gone (unplugged headset) falls back to the system's default.
 */

export type CallDevices = { mic?: string; cam?: string; speaker?: string };
export type DeviceOption = { id: string; label: string };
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
export function deviceLists(all: { kind: string; deviceId: string; label: string }[]): DeviceLists {
  const out: DeviceLists = { mics: [], cams: [], speakers: [] };
  const into: Record<string, DeviceOption[]> = { audioinput: out.mics, videoinput: out.cams, audiooutput: out.speakers };
  for (const d of all) {
    const list = into[d.kind];
    if (!list || !d.deviceId || d.deviceId === "default" || d.deviceId === "communications" || list.some((o) => o.id === d.deviceId)) continue;
    list.push({ id: d.deviceId, label: d.label.trim() });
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
