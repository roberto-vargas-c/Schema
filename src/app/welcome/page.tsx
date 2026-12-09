import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { WelcomeForm } from "@/components/onboarding/WelcomeForm";
import { requireUser } from "@/lib/session";
import { PRODUCT_NAME } from "@/lib/brand";
import { onboardingCopy, fill } from "@/lib/onboarding/copy";
import { onboardingState, ownWorkspace } from "@/lib/onboarding/server";

export const metadata: Metadata = { title: `Welcome · ${PRODUCT_NAME}` };

/** The first page after signing up: name the workspace and say what you design, then open the sample first board. */
export default async function WelcomePage() {
  const user = await requireUser("/welcome");
  if ((await onboardingState(user.id)) !== "welcome") redirect("/w");
  const ws = await ownWorkspace(user.id);
  const copy = onboardingCopy();
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-6 bg-gradient-to-br from-brand-50 via-white to-amber-50 px-4 py-8 sm:gap-8 sm:p-6">
      <Link href="/"><Logo /></Link>
      <WelcomeForm
        copy={copy}
        title={fill(copy.welcome.title, { product: PRODUCT_NAME })}
        firstName={user.name.split(" ")[0]}
        workspaceName={ws?.name ?? null}
      />
    </div>
  );
}
