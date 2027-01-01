import { LegalPageLayout, type TocItem } from './LegalPageLayout';

const TOC: TocItem[] = [
  { id: 'section-1', label: '1. Information we collect' },
  { id: 'section-2', label: '2. How we use information' },
  { id: 'section-3', label: '3. Facebook and Instagram' },
  { id: 'section-4', label: '4. Google and YouTube API Services' },
  { id: 'section-5', label: '5. AI assistance and service providers' },
  { id: 'section-6', label: '6. Security and retention' },
  { id: 'section-7', label: '7. User data deletion instructions and privacy rights' },
  { id: 'section-8', label: '8. Cookies and browser storage' },
  { id: 'section-9', label: '9. Eligibility and updates' },
  { id: 'section-10', label: '10. Contact and grievance redressal' },
];

export function PrivacyPolicyPage() {
  return (
    <LegalPageLayout title="Crevo Privacy Policy" pageTitle="Privacy Policy" effectiveDate="December 31, 2026" toc={TOC}>
      <p>
        Rewamp Digital operates Crevo, a social media content automation application (registered in the Meta Developer
        Dashboard as social media content 1). This policy explains how information is handled when you use Crevo,
        connect your social media accounts, or interact with a connected business account.
      </p>

      <section id="section-1" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">1. Information we collect</h2>
        <p>Depending on the features used and permissions granted, we may process:</p>
        <ul className="list-disc pl-6 space-y-1.5">
          <li>
            Account information and preferences, including name, email address, account identifiers, interests, niche,
            language and settings.
          </li>
          <li>
            User-created or uploaded content, including scripts, captions, thumbnails, media, drafts, publishing
            schedules and history.
          </li>
          <li>
            Authorized connected-account information, including Facebook Pages, Instagram professional accounts, YouTube
            channels and other supported social accounts, profile identifiers, permissions and access tokens.
          </li>
          <li>
            Permitted posts, reels, captions, comments, messages, timestamps, engagement and analytics metrics, including
            information about people interacting with connected accounts.
          </li>
          <li>
            Permitted public trend-discovery information and technical information needed for authentication, operation,
            diagnostics and security.
          </li>
        </ul>
      </section>

      <section id="section-2" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">2. How we use information</h2>
        <p>
          We use information to authenticate users, maintain authorized connections, synchronize permitted data, discover
          trends, personalize content ideas, assist with script and caption generation, save drafts, schedule and publish
          content as directed, display analytics, manage audience interactions and send configured replies within
          applicable platform rules. We also use necessary information to maintain service reliability, detect abuse and
          comply with applicable obligations.
        </p>
      </section>

      <section id="section-3" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">3. Facebook and Instagram</h2>
        <p>
          Crevo uses authorized Meta APIs to connect eligible Facebook Pages and Instagram professional accounts. Access
          depends on user authorization and applicable Meta permissions. We do not request users&apos; Facebook or
          Instagram passwords.
        </p>
        <p>
          Meta Platform Data, including identifiers, tokens, content, messages, comments and related data, is used only
          for authorized and permitted application purposes. We do not sell it, supply it to data brokers, use it for
          unauthorized surveillance, profiling or advertising, or use it for unauthorized AI training. We do not
          circumvent platform access restrictions.
        </p>
        <p>
          You may revoke access in the relevant social platform&apos;s settings. Revocation stops further authorized
          access but may not delete information already held by Crevo. See the data deletion instructions below.
        </p>
      </section>

      <section id="section-4" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">4. Google and YouTube API Services</h2>
        <p>
          Crevo uses Google OAuth and YouTube API Services to connect authorized YouTube channels. Depending on the
          permissions you grant, Crevo may access Google account identifiers, channel information, video titles,
          descriptions, thumbnails, comments, publishing status, engagement and analytics data, and authorization tokens.
          This information supports connected-account management, content discovery, publishing, synchronization,
          analytics and permitted audience management. Publicly available YouTube information may also be retrieved
          through authorized API access for trend discovery.
        </p>
        <p>
          Use of YouTube through Crevo is subject to the{' '}
          <a
            href="https://www.youtube.com/t/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 dark:text-indigo-400 underline"
          >
            YouTube Terms of Service
          </a>
          . Google&apos;s handling of information is described in the{' '}
          <a
            href="https://policies.google.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 dark:text-indigo-400 underline"
          >
            Google Privacy Policy
          </a>
          .
        </p>
        <p>
          <strong>Limited Use:</strong> Crevo&apos;s use and transfer of information received from Google APIs will
          adhere to the{' '}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 dark:text-indigo-400 underline"
          >
            Google API Services User Data Policy
          </a>
          , including its Limited Use requirements, and applicable YouTube API policies. Google user data is used only to
          provide or improve prominently available, authorized user-facing features. Crevo does not sell Google user data,
          use it for targeted advertising, transfer it to data brokers, or use it to train or improve generalized AI or
          machine-learning models. Transfers and human access are restricted to purposes and circumstances permitted by
          the policies, applicable law and user authorization. Service providers must not use restricted Google user data
          for independent purposes or generalized model training.
        </p>
        <p>
          Users may disconnect YouTube in Crevo or revoke access through{' '}
          <a
            href="https://myaccount.google.com/permissions"
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 dark:text-indigo-400 underline"
          >
            Google Security Settings
          </a>
          . Revocation ends authorized access; see Sections 6 and 7 for the applicable deletion and retention
          procedures.
        </p>
      </section>

      <section id="section-5" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">5. AI assistance and service providers</h2>
        <p>
          Crevo uses AI services for user-requested content generation, Smart Inbox replies, configured automated replies
          and reference analysis. Depending on the feature, the material submitted for processing may include user
          prompts, script preferences, commenter or sender names, comment and direct-message text, and video titles,
          captions or descriptions. Such material is processed to generate the requested answer, script, analysis or
          related content, not for independent monitoring or profiling. Social-platform data may be transferred to AI
          services only when that specific transfer is permitted by the originating platform&apos;s terms, necessary for
          the authorized user-facing feature and supported by applicable consent or other lawful authority. A user&apos;s
          request alone does not override platform restrictions. Restricted platform data must not be used for
          generalized model training.
        </p>
        <p>Service providers supporting Crevo may include:</p>
        <ul className="list-disc pl-6 space-y-1.5">
          <li>
            <strong>Google Gemini:</strong> AI-assisted script generation, reference analysis and Smart Inbox replies,
            which may involve the input material described above when permitted.
          </li>
          <li>
            <strong>Cloudflare Workers AI:</strong> AI processing for supported features, limited to permitted inputs.
          </li>
          <li>
            <strong>Cloudinary:</strong> Storage and delivery of authorized uploaded media and thumbnails.
          </li>
          <li>
            <strong>Brevo:</strong> Email delivery and service communications, using relevant email addresses and necessary
            message information.
          </li>
          <li>
            <strong>Neon PostgreSQL:</strong> Database hosting for necessary account, application, connected-account and
            content records.
          </li>
          <li>
            <strong>SerpAPI:</strong> Search data retrieval, Google Trends discovery, and script grounding using
            topic-related search queries and regional parameters.
          </li>
          <li>
            <strong>Vercel:</strong> Frontend application hosting and delivery, including processing of technical
            information necessary for application operation and security.
          </li>
          <li>
            <strong>Render:</strong> Backend application hosting and processing of information necessary to provide,
            maintain, and secure Crevo&apos;s services.
          </li>
        </ul>
        <p>
          Other infrastructure providers may process necessary data on our behalf to host, deliver, maintain and secure
          the service. Providers may operate in other countries; all processing is subject to applicable legal,
          contractual and platform restrictions. We restrict provider access to necessary data and permitted purposes.
          We may disclose information where required by law or to address legitimate security threats, subject to
          applicable restrictions.
        </p>
      </section>

      <section id="section-6" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">6. Security and retention</h2>
        <p>
          We take reasonable administrative, technical and organizational measures designed to protect information and
          restrict access to authorized personnel and systems. No online service can guarantee absolute security.
        </p>
        <p>
          We retain information only as long as necessary for permitted purposes and applicable obligations. Retention
          varies by data category. Meta Platform Data is deleted when no longer needed for a permitted purpose, when
          required by Meta or law, when an eligible deletion request is verified, or when the relevant account is
          closed, subject to lawful retention exceptions. Access to retained data is restricted where required, and data
          is removed when the exception ends.
        </p>
        <p>
          For YouTube API data, we must refresh or delete stored data within 30 calendar days where required by the
          YouTube API Developer Policies. Authorized statistics may be retained longer only when permitted, with
          authorization and relevant content status rechecked at least every 30 days. Authorization tokens are retained
          only while necessary and authorized. We revoke tokens and delete associated authorized data within the required
          time limits when access is withdrawn.
        </p>
      </section>

      <section id="section-7" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          7. User data deletion instructions and privacy rights
        </h2>
        <p>
          You may request access to, correction of, or deletion of your information, and exercise other rights available
          under applicable law.
        </p>
        <ol className="list-decimal pl-6 space-y-1.5">
          <li>
            To stop future access, disconnect the account within Crevo where available and remove the app or business
            integration in Facebook or Instagram settings. For Google or YouTube, disconnect in Crevo or use{' '}
            <a
              href="https://myaccount.google.com/permissions"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-600 dark:text-indigo-400 underline"
            >
              Google Security Settings
            </a>
            .
          </li>
          <li>
            To request deletion of data held by Crevo, email{' '}
            <a
              href="mailto:info@rewampdigital.com?subject=Crevo%20Data%20Deletion%20Request"
              className="text-indigo-600 dark:text-indigo-400 underline"
            >
              info@rewampdigital.com
            </a>{' '}
            with the subject <strong>Crevo Data Deletion Request</strong>.
          </li>
          <li>
            Include your registered email, connected platform and account identifier if applicable, and indicate whether
            you want connected-platform data or your entire Crevo account deleted. Never send passwords or access
            tokens.
          </li>
        </ol>
        <p>
          We will verify your identity and request, process eligible deletion as soon as reasonably possible, remove
          relevant stored information and credentials subject to lawful retention exceptions, and provide a response.
          Deletion from Crevo does not automatically remove posts or messages already published or sent on external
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

      <section id="section-8" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">8. Cookies and browser storage</h2>
        <p>
          Crevo uses one essential HTTP-only authentication cookie, auth_token, for maintaining authenticated sessions.
          Browser localStorage and sessionStorage may store session-related information and interface preferences. Crevo
          does not use advertising or third-party tracking cookies. You can clear browser storage or cookies using your
          browser settings, but doing so may sign you out or reset preferences.
        </p>
      </section>

      <section id="section-9" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">9. Eligibility and updates</h2>
        <p>
          The application is intended for users who meet the applicable minimum age and platform eligibility
          requirements. We will address reports of improperly collected children&apos;s information in accordance with
          applicable law. We may update this policy to reflect changes to the service, applicable law or platform
          requirements. The current version will be published on our website.
        </p>
      </section>

      <section id="section-10" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">10. Contact and grievance redressal</h2>
        <div className="space-y-1">
          <p>Rewamp Digital</p>
          <p>Vatika Bunglows, Vasna Road, Vadodara, Gujarat 390015, India</p>
          <p>
            Email:{' '}
            <a href="mailto:info@rewampdigital.com" className="text-indigo-600 dark:text-indigo-400 underline">
              info@rewampdigital.com
            </a>
          </p>
          <p>
            Website:{' '}
            <a
              href="https://www.rewampdigital.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-600 dark:text-indigo-400 underline"
            >
              www.rewampdigital.com
            </a>
          </p>
        </div>
        <p>
          For privacy questions, rights requests or grievances, contact Rewamp Digital through the privacy and grievance
          contact at{' '}
          <a href="mailto:info@rewampdigital.com" className="text-indigo-600 dark:text-indigo-400 underline">
            info@rewampdigital.com
          </a>
          . We will acknowledge and address grievances in accordance with applicable law.
        </p>
      </section>
    </LegalPageLayout>
  );
}
