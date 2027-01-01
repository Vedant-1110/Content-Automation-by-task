import { LegalPageLayout, type TocItem } from './LegalPageLayout';

const TOC: TocItem[] = [
  { id: 'section-1', label: '1. Eligibility and account security' },
  { id: 'section-2', label: '2. Description of the Service' },
  { id: 'section-3', label: '3. Connected social media accounts' },
  { id: 'section-4', label: '4. Content ownership and permission' },
  { id: 'section-5', label: '5. AI-assisted content and review' },
  { id: 'section-6', label: '6. Publishing and automation' },
  { id: 'section-7', label: '7. Acceptable use' },
  { id: 'section-8', label: '8. Privacy and data deletion' },
  { id: 'section-9', label: '9. Fees and subscriptions' },
  { id: 'section-10', label: '10. Availability and disclaimers' },
  { id: 'section-11', label: '11. Liability' },
  { id: 'section-12', label: '12. Suspension and termination' },
  { id: 'section-13', label: '13. Changes to these Terms' },
  { id: 'section-14', label: '14. Governing law and disputes' },
  { id: 'section-15', label: '15. Contact' },
];

export function TermsOfServicePage() {
  return (
    <LegalPageLayout title="Crevo Terms of Service" pageTitle="Terms of Service" effectiveDate="December 31, 2026" toc={TOC}>
      <p>
        These Terms of Service govern access to and use of Crevo, a social media content automation application operated
        by Rewamp Digital and registered with Meta under the app name social media content 1 (the &quot;Service&quot;).
        By accepting these Terms and using the Service, you agree to comply with them. If you act for an organization,
        you must have authority to act on its behalf.
      </p>

      <section id="section-1" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">1. Eligibility and account security</h2>
        <p>
          You must be legally eligible to enter into these Terms and meet the eligibility requirements of any connected
          social media platform. Provide accurate account information and protect your login credentials. You are
          responsible for activity you authorize through your account. Notify us promptly if you suspect unauthorized
          access. Do not share credentials or access tokens with unauthorized persons.
        </p>
      </section>

      <section id="section-2" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">2. Description of the Service</h2>
        <p>
          Crevo provides tools for social media trend discovery, content planning, AI-assisted ideation and script
          generation, thumbnail preparation, content scheduling and publishing, analytics, and management of audience
          interactions, including configured automated replies. Features depend on availability, account eligibility,
          user authorization, applicable API permissions and platform limitations. We may modify or discontinue features
          subject to applicable law and agreed service commitments.
        </p>
      </section>

      <section id="section-3" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">3. Connected social media accounts</h2>
        <p>
          You may connect Facebook Pages, Instagram professional accounts, YouTube channels and other supported accounts
          only if you have the necessary permissions. You authorize Crevo to carry out actions you expressly request or
          configure within the scope of permissions you grant. You may revoke access at any time through the relevant
          platform settings or available disconnection controls.
        </p>
        <p>
          Third-party platforms operate independently and their own terms, policies, permissions, quotas and restrictions
          apply. Crevo is not affiliated with, endorsed by, or a substitute for Meta, Google or other third-party
          platform operators. We do not guarantee access to any specific platform feature, API permission or integration.
        </p>
        <p>
          By using Crevo, you also agree to be bound by the{' '}
          <a
            href="https://www.youtube.com/t/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 dark:text-indigo-400 underline"
          >
            YouTube Terms of Service
          </a>{' '}
          when using YouTube API Services through Crevo. For Google data handling, consult the{' '}
          <a
            href="https://policies.google.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 dark:text-indigo-400 underline"
          >
            Google Privacy Policy
          </a>{' '}
          and the Crevo Privacy Policy. You can revoke Google permissions through{' '}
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

      <section id="section-4" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">4. Content ownership and permission</h2>
        <p>
          You retain any rights you hold in content you upload or create. You grant Rewamp Digital a limited,
          non-exclusive permission to store, process, display, adapt as instructed and transmit that content solely as
          necessary to provide the Service, subject to the Privacy Policy, applicable law and platform restrictions.
          This permission lasts only as needed for those purposes and does not transfer ownership to us.
        </p>
        <p>
          You must obtain all necessary rights, licenses, consents and permissions for content you upload, create,
          publish or send, including third-party images, trademarks, music, personal information and other protected
          material. All rights in the Service and its software, branding and original materials remain with Rewamp
          Digital or its licensors.
        </p>
      </section>

      <section id="section-5" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">5. AI-assisted content and review</h2>
        <p>
          AI-generated ideas, scripts, captions and visual prompts may be inaccurate, incomplete, misleading, non-unique
          or unsuitable for your intended audience. Review and verify content before using or publishing it, including
          factual claims, intellectual property rights and applicable advertising disclosures. AI output is not a
          substitute for professional advice. Crevo does not guarantee the originality, legality, performance or
          suitability of generated content.
        </p>
      </section>

      <section id="section-6" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">6. Publishing and automation</h2>
        <p>
          You are responsible for selecting the appropriate account, content, schedule, visibility and automation rule.
          Review and verify publishing actions and automated replies before enabling them. Automation must comply with
          platform policies, applicable messaging windows and recipients&apos; privacy and consent requirements. Do not
          use the Service for unsolicited bulk messages, spam, impersonation, deceptive engagement or unauthorized
          commercial communications.
        </p>
        <p>
          Scheduled posts, analytics updates and automated replies may be delayed, rejected or interrupted by platform
          limits, outages, expired credentials or other technical issues. Verify important publishing results directly on
          the relevant platform.
        </p>
      </section>

      <section id="section-7" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">7. Acceptable use</h2>
        <p>You must not use the Service to:</p>
        <ul className="list-disc pl-6 space-y-1.5">
          <li>Violate applicable laws, platform terms, privacy rights or intellectual property rights.</li>
          <li>
            Publish or distribute fraud, malware, unlawful threats, harassment, deceptive promotions or other unlawful
            material.
          </li>
          <li>
            Access accounts, systems or information without authorization, or bypass security controls, permissions,
            quotas or platform restrictions.
          </li>
          <li>
            Manipulate engagement artificially, send spam, collect personal data unlawfully or misuse comments and
            messages.
          </li>
          <li>
            Sell or improperly distribute restricted platform data, use it for unauthorized surveillance or profiling, or
            use it for unauthorized AI training.
          </li>
          <li>
            Interfere with service availability, attempt to compromise the system or use the Service in a way that harms
            other users.
          </li>
        </ul>
      </section>

      <section id="section-8" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">8. Privacy and data deletion</h2>
        <p>
          Our handling of personal information and connected-account data is described in our separate Privacy Policy
          and User Data Deletion Instructions. To request deletion, contact{' '}
          <a
            href="mailto:info@rewampdigital.com?subject=Crevo%20Data%20Deletion%20Request"
            className="text-indigo-600 dark:text-indigo-400 underline"
          >
            info@rewampdigital.com
          </a>{' '}
          with the subject &quot;Crevo Data Deletion Request&quot;. Never include passwords or access tokens.
          Disconnection or deletion within Crevo does not automatically remove content previously published on
          third-party platforms.
        </p>
      </section>

      <section id="section-9" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">9. Fees and subscriptions</h2>
        <p>
          If paid features are introduced or offered, the applicable prices, billing arrangements, renewal conditions,
          taxes and cancellation or refund terms must be disclosed before purchase. No payment or subscription
          obligation arises under this section alone. Any mandatory consumer rights remain unaffected.
        </p>
      </section>

      <section id="section-10" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">10. Availability and disclaimers</h2>
        <p>
          We aim to provide a reliable Service, but do not guarantee uninterrupted availability, error-free operation,
          complete analytics, particular engagement results, revenue or business growth. Third-party services may
          change or become unavailable independently of us. To the extent permitted by applicable law, the Service is
          provided on an as-available basis. Nothing in these Terms excludes warranties, remedies or obligations that
          cannot lawfully be excluded.
        </p>
      </section>

      <section id="section-11" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">11. Liability</h2>
        <p>
          To the extent permitted by applicable law, each party is responsible for loss caused by its own breach,
          negligence or unlawful conduct. Rewamp Digital is not responsible for losses resulting solely from
          unauthorized instructions, user-supplied content or independent third-party platform decisions beyond its
          reasonable control. Nothing in these Terms limits liability for fraud, wilful misconduct, or any other
          liability that cannot lawfully be limited or excluded.
        </p>
      </section>

      <section id="section-12" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">12. Suspension and termination</h2>
        <p>
          We may restrict or suspend access where reasonably necessary to protect users, comply with law or platform
          requirements, investigate security incidents or address material violations of these Terms. Where practicable
          and permitted, we will notify affected users and allow appropriate remediation. You may stop using the Service
          and request account closure or data deletion. On termination, applicable provisions concerning retained rights,
          privacy and dispute resolution continue as necessary.
        </p>
      </section>

      <section id="section-13" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">13. Changes to these Terms</h2>
        <p>
          We may update these Terms to reflect changes to the Service, applicable law or platform requirements. We will
          communicate material changes and seek renewed acceptance where legally required. Changes will not remove
          rights or remedies that apply under mandatory law.
        </p>
      </section>

      <section id="section-14" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">14. Governing law and disputes</h2>
        <p>
          These Terms are governed by the laws of India, subject to mandatory protections applicable to users. Please
          contact us first to try to resolve any concern. Unresolved disputes may be brought before the competent courts
          or other legally authorized dispute-resolution bodies. Nothing in these Terms prevents a user from exercising
          statutory consumer, privacy or other non-waivable rights.
        </p>
      </section>

      <section id="section-15" className="space-y-3 scroll-mt-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">15. Contact</h2>
        <div className="space-y-1">
          <p>Rewamp Digital</p>
          <p>Vatika Bunglows, Vasna Road, Vadodara, Gujarat 390015, India</p>
          <p>
            Email:{' '}
            <a href="mailto:info@rewampdigital.com" className="text-indigo-600 dark:text-indigo-400 underline">
              info@rewampdigital.com
            </a>
          </p>
        </div>
      </section>
    </LegalPageLayout>
  );
}
