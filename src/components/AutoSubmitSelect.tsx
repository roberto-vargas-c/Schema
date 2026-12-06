"use client";

export function AutoSubmitSelect({
  action,
  name,
  defaultValue,
  options,
  hidden,
  className = "input w-auto py-1",
  label,
}: {
  action: (f: FormData) => Promise<unknown>;
  name: string;
  defaultValue: string;
  options: { value: string; label: string }[];
  hidden?: Record<string, string>;
  className?: string;
  label?: string;
}) {
  // React resets a form after its action finishes, which puts the select back on the option it was first
  // rendered with. Keying the form by the saved value remounts it, so it shows the new value instead.
  return (
    <form key={defaultValue} action={action as (f: FormData) => Promise<void>}>
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <select name={name} defaultValue={defaultValue} className={className} aria-label={label} title={label} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </form>
  );
}
