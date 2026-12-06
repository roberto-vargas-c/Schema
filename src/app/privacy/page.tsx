import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { CONTACT_EMAIL, OPERATOR, POLICY_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy policy · Schema" };

const a = "text-brand-600 underline";

export default function PrivacyPage() {
  return (
    <div className="min-h-full bg-white text-slate-800 dark:bg-slate-950 dark:text-slate-200">
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <Link href="/"><Logo /></Link>
        <h1 className="mt-8 text-3xl font-semibold">Privacy policy</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated {POLICY_UPDATED}</p>

        <div className="mt-8 space-y-8 leading-relaxed [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p+p]:mt-3 [&_ul]:space-y-1 [&_table]:w-full [&_table]:text-sm [&_td]:border-t [&_td]:border-slate-200 [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top [&_th]:pb-2 [&_th]:pr-3 [&_th]:text-left [&_th]:font-semibold dark:[&_td]:border-slate-800">
          <section>
            <p>
              Schema (schematrace.app) is a collaborative whiteboard for architecture and design studios. This page explains what
              Schema stores about you, why, on what legal basis, who else processes it, and the rights you have over it.
            </p>
          </section>

          <section>
            <h2>Who is responsible</h2>
            <p>
              Schema is run by {OPERATOR}, who is the controller of your personal data under the EU General Data Protection
              Regulation (GDPR). For anything about your data, write to{" "}
              <a className={a} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </p>
            <p>
              Inside a workspace, the workspace decides what goes on its boards and who joins. When a studio uses Schema for
              its team, Schema processes the studio&apos;s boards to provide the service to it.
            </p>
          </section>

          <section>
            <h2>What we store</h2>
            <ul>
              <li><strong>Your account:</strong> your name, email address, a color for your cursor, and a profile picture if you add one. If you sign up with a password, only a salted hash of it is kept.</li>
              <li><strong>Your work:</strong> the workspaces, teams, boards and folders you create or join, everything on those boards (notes, shapes, drawings, text, documents, comments, links), and saved board versions.</li>
              <li><strong>Files you upload:</strong> pictures, PDFs, videos and other files you add to boards.</li>
              <li><strong>Board chat:</strong> the messages and voice messages you send in a board&apos;s chat. Voice and video calls go directly between the people in the call (or through a relay when a direct connection isn&apos;t possible) and are not recorded or stored.</li>
              <li><strong>Invitations:</strong> the email addresses you invite and which workspace or team they are for.</li>
              <li><strong>Workspace activity:</strong> a log of actions such as sign-ins and membership changes, with the IP address they came from, visible to workspace admins.</li>
              <li><strong>Connected apps:</strong> if you connect Miro, Keystone or Magnific, the access token or API key for that connection, encrypted, so Schema can act for you there. You can disconnect at any time.</li>
              <li><strong>Technical logs:</strong> our host keeps short-lived request logs (such as the IP address, time and page requested) to keep the service running and secure.</li>
            </ul>
          </section>

          <section>
            <h2>Why we use it, and the legal basis</h2>
            <table>
              <thead><tr><th>What we do</th><th>Legal basis (GDPR art. 6)</th></tr></thead>
              <tbody>
                <tr><td>Create and run your account; store and sync your boards, files, comments and chats; show your boards to the people you share them with; send the emails the service needs (email confirmation, invitations, password resets)</td><td>Performance of our contract with you (6(1)(b)): this is the service you signed up for</td></tr>
                <tr><td>Run the AI features, AI renders, calls, imports and connected apps when you use them</td><td>Performance of our contract with you (6(1)(b)), at your request</td></tr>
                <tr><td>Keep the service secure: the workspace activity log, request logs, preventing abuse</td><td>Our legitimate interest in a safe, reliable service (6(1)(f))</td></tr>
                <tr><td>Keep records the law requires, or answer lawful requests from authorities</td><td>Legal obligation (6(1)(c))</td></tr>
              </tbody>
            </table>
            <p className="mt-3">
              Schema has no ads, no analytics or third-party tracking, sends no marketing emails, does not sell or share your data
              for marketing, and does not use your boards to train AI models. If that ever changes, we will ask for your consent first.
            </p>
          </section>

          <section>
            <h2>Signing in with Google or SSO</h2>
            <p>
              If you choose “Continue with Google”, Google shares your basic profile with Schema: your name, email address and
              profile picture, plus an account identifier. Schema uses the name and email to create or find your account, and keeps
              the identifier to recognize you next time. It does not store your Google picture, and it does not get access to your
              Gmail, Drive, contacts or anything else in your Google account. Signing in with your company&apos;s SSO works the same
              way with your company&apos;s identity provider.
            </p>
          </section>

          <section>
            <h2>AI features</h2>
            <p>
              When you use an AI feature on a board, such as summarizing or clustering notes, the content you selected for it, or the
              request you typed, is sent to Anthropic, which runs the Claude model, to produce the result. Nothing is sent to Anthropic unless you use
              one of these features. Anthropic processes it under its{" "}
              <a className={a} href="https://www.anthropic.com/legal/commercial-terms" target="_blank" rel="noreferrer">commercial terms</a>{" "}
              and does not train its models on it.
            </p>
            <p>
              When you use the AI render plug-in, a picture of what you selected on the board (at most 1536 pixels across), the prompt you
              typed and, if you add one, a reference picture are sent to Magnific (or, on some installations, fal.ai), which runs the image
              models, to make the new pictures. When you upscale a picture, that picture is sent. The pictures that come back are stored with the
              board like any other upload.
            </p>
          </section>

          <section>
            <h2>Who else processes it</h2>
            <p>These service providers process data for us, only to run Schema, under data processing terms:</p>
            <ul>
              <li><strong>Cloudflare</strong> hosts the app and the live board connection, sends our emails, and relays voice and video calls when people can&apos;t connect directly.</li>
              <li><strong>Neon</strong> hosts the database that stores accounts, boards, chats and uploaded files, on servers in Frankfurt, Germany.</li>
              <li><strong>Anthropic</strong>, only for the AI features above.</li>
              <li><strong>Magnific</strong> (Freepik) or <strong>fal.ai</strong>, only for AI renders.</li>
              <li><strong>Google</strong>, only if you sign in with Google.</li>
            </ul>
            <h3>Services you choose to use from a board</h3>
            <p>These receive data only when you use the feature, and handle it under their own privacy policies:</p>
            <ul>
              <li><strong>Miro</strong>: when you connect Miro or import a Miro board, Schema reads that board from Miro with your access.</li>
              <li><strong>Keystone</strong>: when you connect Keystone and send items to it.</li>
              <li><strong>OpenStreetMap</strong>: the Site analysis plug-in sends the address you search for to OpenStreetMap&apos;s Nominatim, and your browser loads map tiles from OpenStreetMap (satellite pictures from Esri&apos;s World Imagery) when you place a site map or pan and zoom inside one.</li>
              <li><strong>Links and embeds</strong>: when you add a link, Schema fetches the page to show a preview card, and your browser may load its preview picture from that site. When you open a YouTube, Vimeo, Loom or Figma embed, it loads from that service, which may set its own cookies.</li>
            </ul>
          </section>

          <section>
            <h2>Transfers outside the EU</h2>
            <p>
              Some of these providers are based in the United States or process data outside the European Economic Area. Where
              they do, the transfer is covered by the EU-U.S. Data Privacy Framework or the European Commission&apos;s standard
              contractual clauses.
            </p>
          </section>

          <section>
            <h2>Cookies and storage on your device</h2>
            <p>Schema only uses cookies and storage it needs to work, or that remember a choice you made. None of them track you.</p>
            <table>
              <thead><tr><th>Name</th><th>What it does</th><th>How long</th></tr></thead>
              <tbody>
                <tr><td><code>mr_session</code></td><td>Keeps you signed in</td><td>30 days</td></tr>
                <tr><td><code>schema_oidc</code></td><td>Completes sign-in with Google or SSO</td><td>10 minutes</td></tr>
                <tr><td><code>schema_miro_oauth</code>, <code>schema_keystone_connect</code></td><td>Complete connecting Miro or Keystone</td><td>15 minutes</td></tr>
                <tr><td><code>schema_sidebar</code></td><td>Remembers whether you left the sidebar open or closed</td><td>1 year</td></tr>
                <tr><td>Local storage</td><td>Remembers your preferences in this browser only: dark mode, board view settings, image quality, recent stickers, starred and recent templates, which chat messages you&apos;ve read, and a Miro token if you chose to remember it</td><td>Until you clear it</td></tr>
              </tbody>
            </table>
            <p className="mt-3">Because these are all strictly necessary or set by your own choice, Schema does not show a cookie banner.</p>
          </section>

          <section>
            <h2>How long we keep it</h2>
            <p>
              Your account and work are kept while your account exists. You can delete boards and files at any time; deleting a board
              removes its content, chat and files. When your account is deleted, everything only you own is removed. Request logs are
              kept for a few days, and the workspace activity log for as long as the workspace exists.
            </p>
          </section>

          <section>
            <h2>Your rights</h2>
            <p>
              You can ask to access, correct, delete or receive a copy of your personal data, to restrict how it is used, and object
              to processing based on legitimate interest. To use any of these rights, or to have your account deleted, write to{" "}
              <a className={a} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>; we answer within one month. The owner of your
              workspace can also remove you from it.
            </p>
            <p>
              You can also complain to a data protection authority, for example the one where you live or work.
            </p>
          </section>

          <section>
            <h2>Children</h2>
            <p>Schema is not meant for children under 16, and we do not knowingly collect their data.</p>
          </section>

          <section>
            <h2>Changes</h2>
            <p>
              If this policy changes, the date at the top changes with it. If a change affects how we use data you already gave us,
              we will tell you by email or in the app before it applies.
            </p>
          </section>
        </div>

        <p className="mt-12 text-sm">
          <Link href="/terms" className={a}>Terms</Link> · <Link href="/login" className={a}>Back to Schema</Link>
        </p>
      </div>
    </div>
  );
}
