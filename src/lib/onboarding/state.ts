/** Where a person is in the first-time onboarding, kept on User.onboarding. */
export type OnboardingState = "welcome" | "tips" | "done";

export const asOnboarding = (v: string | null | undefined): OnboardingState => (v === "welcome" || v === "tips" ? v : "done");

/**
 * Where a new account starts: on the welcome page, or, when it signed up on its way somewhere (an invite, a shared
 * board) or has no workspace of its own, straight at the board tips.
 */
export const firstOnboarding = (next: string, personalWorkspace = true): OnboardingState =>
  personalWorkspace && (next === "/w" || next === "/" || next === "") ? "welcome" : "tips";
