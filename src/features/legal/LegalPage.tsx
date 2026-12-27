import { Link } from 'react-router-dom'
import { Logo } from '../../components/Shared'
import { usePublicMetadata } from '../../app/usePublicMetadata'

export default function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  usePublicMetadata(
    kind === 'privacy'
      ? {
          title: 'Privacy | DearDaily',
          description:
            'Read how DearDaily handles browser-local guest writing, account information, public stories, exports and deletion requests.',
          path: '/privacy',
        }
      : {
          title: 'Terms | DearDaily',
          description:
            'Read the current terms for using DearDaily, keeping private writing, and choosing whether to publish a separate public story.',
          path: '/terms',
        },
  )
  return (
    <main id="main" tabIndex={-1} className="auth-layout legal-layout">
      <div className="auth-brand">
        <Logo />
        <Link to="/">Back home</Link>
      </div>
      <article className="legal-document">
        <p className="eyebrow">DearDaily / Beta · Updated December 19, 2026</p>
        <h1>
          {kind === 'privacy'
            ? 'Your privacy, plainly.'
            : 'A thoughtful space, shared responsibly.'}
        </h1>
        {kind === 'privacy' ? (
          <>
            <p>
              DearDaily is a personal journal with optional public storytelling,
              operated by its independent project owner. Contact{' '}
              <a href="mailto:deardailywebsite@gmail.com">
                deardailywebsite@gmail.com
              </a>{' '}
              about your data or this notice.
            </p>
            <h2>What we process</h2>
            <p>
              We process your account email, authentication information,
              optional display name, journal text, photos and voice notes,
              account preferences, and the stories and profile information you
              deliberately publish. Google sign-in requests basic name, email
              and profile information; it does not request Gmail, Drive or
              contacts access.
            </p>
            <h2>Private writing and public choices</h2>
            <p>
              Private journals and photos are restricted to their account
              through application permissions. Authorized infrastructure
              operators may have administrative access; DearDaily does not
              provide end-to-end encryption. Public stories are separate
              snapshots. Private edits do not automatically update them. A
              hidden byline hides your public identity from readers, not from
              the service operator.
            </p>
            <p>
              Only content you approve for publication is intended for public
              readers. Photos, voice notes and attached music require separate
              publication choices. Unpublishing removes application access to
              the public copy, but cannot recall screenshots, downloads or
              copies cached by other people.
            </p>
            <h2>Public story comments</h2>
            <p>
              Anyone can read visible comments. When comments are available, the
              editor preselects “Named or anonymous” for a new public story.
              Writers can require a visible profile, pause replies or turn
              comments off before or after publishing. Posting a comment
              requires a signed-in account. Named comments use the public
              profile shown when you post. Hiding or changing that profile
              removes the old public attribution. Choosing “Anonymous” hides
              your profile from readers, but the service privately retains the
              account association for abuse controls and your own export. Your
              private export warns that it connects your anonymous writing to
              your account. A block limits interactions through DearDaily but
              cannot prevent someone from reading a public story or material
              already copied elsewhere.
            </p>
            <p>
              DearDaily’s Activity inbox shows new comments on published
              stories, including the comment text and the attribution visible on
              that story. Activity is in-app only; DearDaily does not ask for
              browser push-notification permission. Reports are private to
              authorized reviewers. Deleting a comment erases its text and
              attribution from the live application database; a neutral
              placeholder may remain when other replies need their parent.
              Provider backups may retain prior database copies until their
              retention process removes them. DearDaily has not confirmed a
              current provider-backup retention period, so no immediate
              backup-erasure time is promised.
            </p>
            <h2>Services that help DearDaily work</h2>
            <p>
              Supabase provides account, database and media services. Netlify
              hosts the website. Brevo delivers account emails. Cloudflare
              Turnstile processes browser and network signals for abuse
              prevention. Google processes sign-in when you choose it. YouTube
              or Spotify may receive browser information when you open attached
              music. These providers process data under their own policies, and
              processing may occur outside your country.
            </p>
            <h2>Browser storage and security</h2>
            <p>
              Guest pages stay in the browser on that device and do not sync to
              an account. Clearing browser data can remove them. Your browser
              also stores authentication information, appearance preferences and
              limited local recovery copies for interrupted writing. Sign out
              and remove local recovery copies on shared devices. Private cloud
              entries are not deliberately stored as a complete offline browser
              journal archive. During first-time email account creation, you may
              explicitly ask DearDaily to copy the current local journal after
              that new account is verified. Signing in to an existing account,
              recovering a password or restoring a session never starts this
              copy. The original entries remain in the browser and become
              independent from the account copies; later edits or deletions on
              either side do not affect the other. Imported entries remain
              private and are never published by the copy. The copy can resume
              only for the account that reserved it. If browser data is cleared
              before completion, unsent writing or the local resume marker may
              be unavailable; no server copy can restore content that was never
              uploaded. On a shared device, other people using the same browser
              profile may be able to read local pages. Operational logs may
              include request, network and error information. If an account that
              reserved a local-journal copy is deleted, a minimal random device
              receipt remains so a different account cannot claim the same
              journal; it contains no journal text and the deleted account ID is
              cleared.
            </p>
            <h2>Your choices and deletion</h2>
            <p>
              You can edit or delete entries, unpublish stories, download a
              private export with available media, and choose whether to show a
              public profile. Account export and deletion requests are available
              when enabled in your account; you may also contact the address
              above from your registered email. Account deletion is manually
              handled during beta. We may request identity verification. No
              automatic completion time is promised. Backup retention is still
              being reviewed; deleting live data does not guarantee immediate
              removal from provider backups or security records.
            </p>
            <h2>Beta limitations</h2>
            <p>
              Keep your own copies of important writing. Existing cloud pages
              may be unavailable while offline; local recovery is limited and is
              not a substitute for a complete account export. Retention,
              recovery procedures and wider-launch policies are still being
              reviewed. This notice does not claim perfect security or legal
              compliance. Material changes will be reflected here.
            </p>
          </>
        ) : (
          <>
            <p>
              DearDaily is an evolving beta for private writing and deliberate
              public sharing. Contact{' '}
              <a href="mailto:deardailywebsite@gmail.com">
                deardailywebsite@gmail.com
              </a>{' '}
              for support or reports.
            </p>
            <h2>Your account and writing</h2>
            <p>
              Use an email or Google account you control, keep credentials
              private, and do not access another person's account. You retain
              ownership of your writing. You permit DearDaily and its service
              providers to process it to operate the features you choose,
              including displaying a story publicly when you publish it.
            </p>
            <h2>Publish with care</h2>
            <p>
              Only upload or publish material you have permission to use. Do not
              publish illegal content, threats, harassment, exploitation, other
              people's private information, or spam. Anonymous bylines do not
              remove responsibility for what you publish. Public stories can be
              reported and reviewed; authorized moderators may remove public
              material. Moderation does not grant ordinary moderators access to
              private journals.
            </p>
            <h2>Comments and community conduct</h2>
            <p>
              Story writers decide whether each public conversation is open,
              named only, paused or off. If comments are open, use plain text,
              protect private information, and do not post threats, harassment,
              hate, personal information about others or spam. You choose
              anonymous or named attribution for each post where the writer
              allows both. Anonymous is a public display choice; the service
              keeps a private account association for safety, account controls
              and your own export. You can report a comment, block its author
              from interactions through DearDaily, and erase your own comments
              from the live database. A writer can hide a comment on their
              story, and authorized moderators may remove a reported comment.
              These actions have different effects: a hidden or deleted parent
              may remain as a neutral placeholder when visible replies still
              depend on it. Blocking does not stop someone from reading a public
              story. New visible comments on your published stories appear in
              the in-app Activity inbox; DearDaily does not send comment emails
              or browser push alerts.
            </p>
            <h2>Availability and your choices</h2>
            <p>
              Features and availability may change during beta. Keep independent
              exports of important writing. You can stop using the service,
              unpublish stories, delete individual entries, or request account
              deletion. Unpublishing cannot remove copies already downloaded by
              others. No paid service is offered by these beta features.
            </p>
            <h2>Before joining</h2>
            <p>
              Read the <Link to="/privacy">privacy notice</Link> and use the
              service only where you are legally permitted to do so. Do not use
              DearDaily as emergency or medical support. These beta terms do not
              limit rights that applicable law does not allow us to limit.
            </p>
          </>
        )}
        <nav aria-label="Legal pages">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Beta terms</Link>
          <Link to="/auth/sign-in">Sign in</Link>
        </nav>
      </article>
    </main>
  )
}
