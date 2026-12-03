import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { CONTACT_EMAIL, OPERATOR, POLICY_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms · Schema" };

const a = "text-brand-600 underline";

export default function TermsPage() {
  return (
    <div className="min-h-full bg-white text-slate-800 dark:bg-slate-950 dark:text-slate-200">
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <Link href="/"><Logo /></Link>
        <h1 className="mt-8 text-3xl font-semibold">Terms of use</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated {POLICY_UPDATED}</p>

        <div className="mt-8 space-y-8 leading-relaxed [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p+p]:mt-3 [&_ul]:space-y-1">
          <section>
            <p>
              These terms are the agreement between you and {OPERATOR}, who runs Schema (schematrace.app). By creating an account
              or using Schema, you agree to them. How we handle personal data is explained in the{" "}
              <Link className={a} href="/privacy">Privacy Policy</Link>.
            </p>
          </section>

          <section>
            <h2>Your account</h2>
            <ul>
              <li>You must be at least 16 years old to use Schema.</li>
              <li>Give accurate details, keep your password to yourself, and tell us if you think someone else is using your account.</li>
              <li>If you join a workspace run by a studio or company, its owners and admins manage your membership and can see the boards in it.</li>
            </ul>
          </section>

          <section>
            <h2>Your content</h2>
            <p>
              What you put on boards stays yours. You give Schema permission to store, copy, display and process it only as needed
              to run the service for you and the people you share it with, for example to sync it, render previews, export it, or
              send it to an AI feature you choose to use. We do not use your content to train AI models.
            </p>
            <p>
              You are responsible for what you upload and share, and for having the rights to it, including plans, pictures and
              files from clients or third parties.
            </p>
          </section>

          <section>
            <h2>Acceptable use</h2>
            <p>Don&apos;t use Schema to:</p>
            <ul>
              <li>break the law or infringe anyone&apos;s rights, including copyright and privacy;</li>
              <li>upload malware, or harass, threaten or deceive people;</li>
              <li>try to get into accounts, boards or systems you don&apos;t have access to, or disrupt the service;</li>
              <li>scrape the service or resell it without our agreement.</li>
            </ul>
            <p>We may suspend or close accounts that break these rules, and remove content that is unlawful.</p>
          </section>

          <section>
            <h2>AI features and connected services</h2>
            <p>
              AI summaries and renders are generated automatically and can be wrong or unexpected. Check them before relying on them,
              especially for anything to do with dimensions, structure or compliance. Services you connect, such as Miro, Keystone
              or Magnific, are covered by their own terms.
            </p>
          </section>

          <section>
            <h2>The service</h2>
            <p>
              We work to keep Schema available and your data safe, and we keep improving it, which means features can change. Schema is
              provided as it is, without guarantees that it will always be available or free of errors. Keep your own copies of work you
              can&apos;t afford to lose; you can export boards as PNG or PDF at any time.
            </p>
          </section>

          <section>
            <h2>Liability</h2>
            <p>
              To the extent the law allows, we are not liable for indirect or consequential losses, or for loss of data, profits or
              business. Nothing in these terms limits liability that cannot be limited by law, including your rights as a consumer.
            </p>
          </section>

          <section>
            <h2>Ending</h2>
            <p>
              You can stop using Schema at any time and ask us to delete your account. We may end or suspend access if these terms are
              broken, or if we stop offering Schema, in which case we will give reasonable notice so you can export your boards.
            </p>
          </section>

          <section>
            <h2>Changes and contact</h2>
            <p>
              If these terms change in a way that matters, we will tell you before the change applies. They are governed by the laws of
              the country where {OPERATOR} is established, without taking away any protection your own country&apos;s consumer law
              gives you. Questions: <a className={a} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </p>
          </section>
        </div>

        <p className="mt-12 text-sm">
          <Link href="/privacy" className={a}>Privacy Policy</Link> · <Link href="/login" className={a}>Back to Schema</Link>
        </p>
      </div>
    </div>
  );
}
