"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Building2, Sofa, Box, PenTool, Sparkles, ArrowLeft, ArrowRight, type LucideIcon } from "lucide-react";
import { completeWelcome, skipWelcome } from "@/app/actions/onboarding";
import { fill, type OnboardingCopy } from "@/lib/onboarding/copy";
import { FOCUSES, type Focus } from "@/lib/onboarding/welcomeBoard";

const ICONS: Record<Focus, LucideIcon> = { architecture: Building2, interior: Sofa, product: Box, graphic: PenTool, other: Sparkles };

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button className="btn-primary w-full sm:w-auto" disabled={pending} aria-busy={pending}>{label}</button>;
}

/**
 * Two short steps: name the workspace (only when the person has a workspace of their own to name), then pick what they
 * design. Both answers go in one form, so the last step submits everything.
 */
export function WelcomeForm({ copy, title, firstName, workspaceName }: {
  copy: OnboardingCopy; title: string; firstName: string; workspaceName: string | null;
}) {
  const w = copy.welcome;
  const steps = workspaceName != null ? 2 : 1;
  const [step, setStep] = useState(1);
  const [name, setName] = useState(workspaceName ?? "");
  const [focus, setFocus] = useState<Focus | null>(null);
  const [sample, setSample] = useState(true);
  const onFocusStep = step === steps;

  return (
    <div className="card w-full max-w-xl p-5 sm:p-8">
      <form action={completeWelcome} className="space-y-6"
        onSubmit={(e) => { if (!onFocusStep) { e.preventDefault(); if (name.trim()) setStep(step + 1); } }}>
        <div>
          {steps > 1 && <p className="text-xs font-medium uppercase tracking-wide text-brand-700">{fill(w.step, { n: step, total: steps })}</p>}
          <h1 className="mt-1 text-2xl font-semibold">{title}{firstName ? `, ${firstName}` : ""}</h1>
          <p className="mt-1 text-sm text-slate-600">{w.intro}</p>
        </div>

        {/* Both steps stay in the form so their values are sent together; the hidden one is only hidden. */}
        {workspaceName != null && (
          <div className={step === 1 ? "" : "hidden"}>
            <label className="label" htmlFor="workspace">{w.workspaceLabel}</label>
            <input className="input" id="workspace" name="workspace" value={name} onChange={(e) => setName(e.target.value)}
              placeholder={w.workspacePlaceholder} maxLength={100} required autoFocus />
            <p className="mt-1.5 text-xs text-slate-500">{w.workspaceHint}</p>
          </div>
        )}

        <fieldset className={onFocusStep ? "" : "hidden"}>
          <legend className="label">{w.focusLabel}</legend>
          <p className="-mt-0.5 mb-3 text-xs text-slate-500">{w.focusHint}</p>
          <input type="hidden" name="focus" value={focus ?? "other"} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label={w.focusLabel}>
            {FOCUSES.map((f) => {
              const Icon = ICONS[f];
              const on = focus === f;
              return (
                <button key={f} type="button" role="radio" aria-checked={on} onClick={() => setFocus(f)}
                  className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition ${on ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100" : "border-slate-200 hover:border-slate-300"}`}>
                  <Icon size={20} className={on ? "text-brand-700" : "text-slate-500"} />
                  <span className="text-sm font-medium">{copy.focus[f].name}</span>
                  <span className="text-xs text-slate-500">{copy.focus[f].hint}</span>
                </button>
              );
            })}
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="sample" checked={sample} onChange={(e) => setSample(e.target.checked)} className="h-4 w-4 accent-brand-600" />
            {w.sampleLabel}
          </label>
        </fieldset>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
          {step > 1 && (
            <button type="button" className="btn-ghost justify-center" onClick={() => setStep(step - 1)}><ArrowLeft size={16} /> {w.back}</button>
          )}
          <span className="hidden sm:block sm:flex-1" />
          {onFocusStep
            ? <Submit label={sample ? w.submit : w.submitEmpty} />
            : <button type="submit" className="btn-primary w-full sm:w-auto" disabled={!name.trim()}>{w.next} <ArrowRight size={16} /></button>}
        </div>
      </form>
      {/* Its own form, so skipping never waits on the steps above. */}
      <form action={skipWelcome} className="mt-4 text-center sm:mt-2 sm:text-left">
        <button className="text-sm text-slate-500 underline-offset-2 hover:text-slate-700 hover:underline">{w.skip}</button>
      </form>
    </div>
  );
}
