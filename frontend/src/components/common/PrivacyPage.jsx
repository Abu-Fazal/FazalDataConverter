const sections = [
  {
    title: 'Overview',
    body: [
      'This Privacy Policy explains what FazalDataConverter processes when you visit the site, convert Excel, JSON, BSON, or static JavaScript data, save conversion history, or sign in to an account. It applies to the converter, saved history, account features, and the admin console.',
      'By using the service you confirm that you have read this policy. Consent is requested before your first conversion and is recorded for the session or account.',
    ],
  },
  {
    title: 'Data we process',
    body: ['Depending on how you use the service, we process the following categories of data:'],
    points: [
      'Files you select and their contents, along with file name, size, format, and the converted output.',
      'Account details such as name, email address, profile identifier from Google sign-in, and account role.',
      'Conversion metadata such as conversion type, JSON mode, status, timestamps, and failure category.',
      'Operational and security data such as session identifiers, sign-in events, failed attempts, and admin audit entries.',
      'Consent records including the accepted policy version and the time of acceptance.',
    ],
  },
  {
    title: 'Guest conversions',
    body: [
      'You can convert supported files without creating an account. Guest work is associated with a temporary guest session rather than a permanent profile.',
    ],
    points: [
      'Temporary processing files are deleted after the conversion completes, fails, or is cancelled.',
      'Guest conversions are not saved to a personal conversion history.',
      'Guest consent is recorded against the temporary session.',
    ],
  },
  {
    title: 'Registered accounts',
    body: ['When you sign in, additional features become available and additional data is retained:'],
    points: [
      'Original uploads and converted outputs you choose to keep remain stored until you delete them. No automatic 24-hour, 7-day, or 30-day expiry applies.',
      'Deleting an original file does not delete its converted output, and deleting an output does not delete the original.',
      'When a file is deleted, its history metadata remains, but the download option for that file is no longer available.',
      'You can permanently delete your account after re-authentication and explicit confirmation.',
    ],
  },
  {
    title: 'How we use data',
    body: ['We process data only to operate and protect the service:'],
    points: [
      'Performing the conversion you requested and verifying supported output elements.',
      'Storing and displaying your conversion history when you are signed in.',
      'Authenticating sessions, enforcing file limits, and applying account isolation.',
      'Diagnosing failures, maintaining security logs, and investigating abuse.',
      'Meeting legal obligations and enforcing our Terms & Conditions.',
      'We do not sell your data and do not use uploaded files or converted content for advertising.',
    ],
  },
  {
    title: 'Retention and deletion',
    body: [
      'Retention depends on whether a conversion belongs to a guest session or a registered account.',
    ],
    points: [
      'Guest temporary files are removed automatically after completion, failure, or cancellation.',
      'Registered temporary processing files are removed after the conversion and its permanent storage step.',
      'Saved originals and outputs remain until you delete them from your history.',
      'Account deletion permanently removes the account, conversion history, original uploads, and converted outputs.',
      'Deleted data in backup copies is removed according to the backup cleanup cycle.',
      'Required security and audit records may be retained under their separate retention policy, such as one year for security logs.',
    ],
  },
  {
    title: 'Data isolation and security',
    body: ['Access to user data is restricted by design:'],
    points: [
      'A registered user can access only their own uploads, outputs, and history. One user cannot view, download, edit, or delete another user’s data.',
      'Every read, download, update, and delete request is checked on the server for ownership before it is allowed.',
      'Administrators can review conversion metadata but cannot open original files or converted content.',
      'Files are processed as data only. Macros, embedded scripts, and dynamic code are never executed.',
      'Unsupported, corrupt, or invalid files are rejected and reported instead of being guessed at.',
    ],
  },
  {
    title: 'Sharing and service providers',
    body: [
      'User files and converted content are not shared with third parties, except for the service processing needed to run the product and where required by law.',
      'This includes the authentication provider used for Google sign-in, the managed database that stores accounts and history metadata, the cloud object storage used for saved files, and the hosting infrastructure that serves the application. These providers process data only to deliver those functions.',
    ],
  },
  {
    title: 'Cookies and browser storage',
    body: [
      'A session cookie keeps you signed in. The application may also store session-scoped information in your browser’s session storage so that the interface can show the correct account and return you to the page you were using. These are functional, not advertising, cookies or storage entries.',
      'Clearing cookies or session storage may sign you out or reset in-progress interface state.',
    ],
  },
  {
    title: 'Your choices',
    body: ['You control how your data is handled in the following ways:'],
    points: [
      'Convert as a guest if you do not want conversion history attached to an account.',
      'Delete individual originals or converted outputs from your history at any time.',
      'Delete your account to permanently remove your account, history, and stored files.',
      'Stop using the service at any time; guest temporary files are cleaned up automatically.',
    ],
  },
  {
    title: 'Changes to this policy',
    body: [
      'We may update this policy as the service changes. The current version and its effective date are always published on this page. If a change is material, updated consent will be requested before your next conversion.',
    ],
  },
];

export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <header className="text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-brand-primary-surface bg-brand-primary-soft px-3 py-1 text-label-sm uppercase tracking-wider text-brand-primary">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-primary" aria-hidden="true" />
          Legal
        </span>
        <h1 className="mt-4 text-display-lg-mobile tracking-tight text-text-primary md:text-display-lg">
          Privacy Policy
        </h1>
        <p className="mt-3 text-body-md text-text-muted">Effective 29 November 2026</p>
        <p className="mx-auto mt-4 max-w-2xl text-body-lg leading-relaxed text-text-secondary">
          How FazalDataConverter processes, isolates, retains, and deletes the data you bring to the
          converter.
        </p>
      </header>

      <div className="mt-10 space-y-5">
        {sections.map((section) => (
          <section
            key={section.title}
            className="rounded-xl border border-border-subtle bg-surface-primary p-6 shadow-card"
          >
            <h2 className="text-headline-sm text-text-primary">{section.title}</h2>
            {section.body.map((paragraph) => (
              <p
                key={paragraph}
                className="mt-2 text-body-md leading-relaxed text-text-secondary"
              >
                {paragraph}
              </p>
            ))}
            {section.points ? (
              <ul className="mt-3 list-disc space-y-2 pl-5 text-body-md leading-relaxed text-text-secondary">
                {section.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>
    </div>
  );
}