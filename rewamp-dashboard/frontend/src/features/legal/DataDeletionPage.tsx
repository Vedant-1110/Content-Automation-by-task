import { Mail } from 'lucide-react';
import { LegalPageLayout, type TocItem } from './LegalPageLayout';

const TOC: TocItem[] = [
  { id: 'disconnect', label: 'Disconnect your account' },
  { id: 'request-deletion', label: 'Request deletion' },
  { id: 'what-happens-next', label: 'What happens next' },
  { id: 'contact', label: 'Contact and grievances' },
];

const DELETION_MAILTO = (() => {
  const subject = encodeURIComponent('Crevo Data Deletion Request');
  const body = encodeURIComponent(
    [
      'Registered email address:',
      'Connected platform:',
      'Account identifier (if applicable):',
      'Deletion requested: Connected-platform data / Entire Crevo account',
    ].join('\n')
  );
  return `mailto:info@rewampdigital.com?subject=${subject}&body=${body}`;
})();

export function DataDeletionPage() {
  return (
    <LegalPageLayout
      title="Crevo User Data Deletion Instructions"
      pageTitle="Data Deletion"
      effectiveDate="December 31, 2026"
      toc={TOC}
    >
      <p>
        Rewamp Digital operates Crevo (Meta app: social media content 1). You can request deletion of information held
        by the application.
      </p>

      <section id="disconnect" className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Disconnect your account</h2>
        <p>
          Remove Crevo from your Facebook or Instagram account&apos;s authorized apps or business integrations in the
          relevant platform settings. Where available, also disconnect the account inside Crevo. This stops future
          authorized access but may not immediately remove data already stored. To disconnect Google or YouTube, use
          Crevo&apos;s disconnection controls or{' '}
          <a
            href="https://myaccount.google.com/permissions"
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 dark:text-indigo-400 underline"
          >
            Google Security Settings
          </a>
          .
        </p>
      </section>

      <section id="request-deletion" className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Request deletion</h2>
        <p>We accept deletion requests by email.</p>
        <ol className="list-decimal pl-6 space-y-1.5">
          <li>
            Send an email to{' '}
            <a href={DELETION_MAILTO} className="text-indigo-600 dark:text-indigo-400 underline">
              info@rewampdigital.com
            </a>{' '}
            with the subject <strong>Crevo Data Deletion Request</strong>.
          </li>
          <li>
            Include your registered email address, the connected platform and account identifier if applicable, and
            specify whether you want your connected-platform data or your entire Crevo account deleted.
          </li>
          <li>Do not include passwords, access tokens or other secret credentials.</li>
        </ol>

        <div className="pt-2">
          <a
            href={DELETION_MAILTO}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors"
          >
            <Mail className="h-4 w-4" />
            Request Data Deletion
          </a>
        </div>
      </section>

      <section id="what-happens-next" className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">What happens next</h2>
        <p>
          We will verify your identity and request, process eligible deletion as soon as reasonably possible, remove
          relevant stored information and credentials subject to lawful retention exceptions, and provide a response.
          Deleting data from Crevo does not automatically remove posts or messages already published or sent on external
          platforms.
        </p>
        <p>
          For YouTube API data, when you request deletion or revoke authorization directly within Crevo, applicable
          stored data must be deleted as soon as possible and within 7 calendar days. When you revoke access through
          Google Security Settings, the applicable API data must be deleted as soon as possible and within 30 calendar
          days of revocation. Deletion from Crevo does not delete data held by YouTube itself; use YouTube or an
          authorized application that supports deletion to remove it there.
        </p>
      </section>

      <section id="contact" className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Contact and grievances</h2>
        <div className="space-y-1">
          <p>Rewamp Digital</p>
          <p>Vatika Bunglows, Vasna Road, Vadodara, Gujarat 390015, India</p>
          <p>
            <a href="mailto:info@rewampdigital.com" className="text-indigo-600 dark:text-indigo-400 underline">
              info@rewampdigital.com
            </a>
          </p>
        </div>
        <p>Please also refer to the Crevo Privacy Policy. For any privacy grievance, contact the email address above.</p>
      </section>
    </LegalPageLayout>
  );
}
