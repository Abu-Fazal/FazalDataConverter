const sections = [
  {
    title: 'Agreement to these terms',
    body: [
      'These Terms & Conditions govern your use of FazalDataConverter. By visiting the site or starting a conversion, you agree to these terms and to the Privacy Policy. If you do not agree, do not use the service.',
      'Before your first conversion, you must accept the Privacy Policy and these terms. The accepted version and time are recorded for the session or account.',
    ],
  },
  {
    title: 'The service',
    body: [
      'FazalDataConverter converts supported Excel workbooks (.xlsx, .xls, .xlsm) to Normal or Workbook JSON, converts JSON to Excel, and works with BSON and static JavaScript data. Each file is limited to 50 MB.',
      'Supported output elements are checked for values, structure, and supported metadata before delivery. Features outside the documented format support, such as macros or dynamically generated code, are not part of the service and are never executed.',
    ],
  },
  {
    title: 'Accounts and access',
    body: [
      'Conversions can be performed as a guest or with a registered account. Signing in may use email credentials or Google sign-in.',
      'You are responsible for keeping your sign-in credentials secure and for activity performed through your session. Accounts that violate these terms may be suspended or permanently deleted by the administrator. Account deletion is also available to you from the account settings page after re-authentication and confirmation.',
    ],
  },
  {
    title: 'Acceptable use',
    body: ['You agree not to:'],
    points: [
      'Upload files you do not have the right to process, or content that is unlawful.',
      'Upload malware, exploit files, or material intended to compromise the service or other users.',
      'Attempt to bypass the 50 MB limit, authentication, ownership checks, rate limits, or other security controls.',
      'Access, probe, download, edit, or delete another user’s files, outputs, or history.',
      'Interfere with the availability or integrity of the service, including through automated abuse.',
    ],
  },
  {
    title: 'Your content',
    body: [
      'You keep ownership of the files you upload and the outputs you generate. You grant only the permission needed to process, store, verify, and deliver that content so the service can perform the conversion and, when signed in, maintain your history.',
      'You confirm that you have the rights required to upload the data you submit. Deleting files or your account is described in the Privacy Policy and is available through the product interface.',
    ],
  },
  {
    title: 'Data-only processing',
    body: [
      'Workbooks are treated as data. Macros, embedded scripts, and dynamic code are not run at any stage. Invalid, corrupt, or unsupported files are rejected with a validation report rather than converted with guessed values.',
      'You should review converted output before relying on it for critical decisions.',
    ],
  },
  {
    title: 'Availability and changes',
    body: [
      'The service may be updated, limited, or temporarily unavailable, including during maintenance mode or infrastructure work. Features may be added, changed, or removed as the product evolves.',
      'We do not guarantee uninterrupted availability, and scheduled or emergency maintenance may interrupt conversions.',
    ],
  },
  {
    title: 'Disclaimers',
    body: [
      'The service and its output are provided on an “as is” and “as available” basis to the extent permitted by law. While supported elements are verified, conversion results may still be affected by the source file, unsupported features, or data outside the documented formats.',
      'You are responsible for validating converted output before using it in production or business decisions.',
    ],
  },
  {
    title: 'Limitation of liability',
    body: [
      'To the extent permitted by law, FazalDataConverter is not liable for indirect, incidental, special, or consequential damages, or for loss of data, profits, or business opportunity arising from your use of the service.',
      'This does not limit liability that cannot be limited by applicable law.',
    ],
  },
  {
    title: 'Termination',
    body: [
      'You may stop using the service at any time and delete your account from the account settings page. We may suspend or terminate access for violations of these terms, security risks, or legal requirements.',
      'On termination, data is handled according to the retention and deletion rules in the Privacy Policy.',
    ],
  },
  {
    title: 'Changes to these terms',
    body: [
      'We may update these terms as the service changes. The current version and effective date are published on this page. Material changes require renewed consent before your next conversion.',
    ],
  },
  {
    title: 'Questions',
    body: [
      'Questions about these terms can be raised through the support options listed on the About page.',
    ],
  },
];

export function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <header className="text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-brand-primary-surface bg-brand-primary-soft px-3 py-1 text-label-sm uppercase tracking-wider text-brand-primary">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-primary" aria-hidden="true" />
          Legal
        </span>
        <h1 className="mt-4 text-display-lg-mobile tracking-tight text-text-primary md:text-display-lg">
          Terms &amp; Conditions
        </h1>
        <p className="mt-3 text-body-md text-text-muted">Effective 29 November 2026</p>
        <p className="mx-auto mt-4 max-w-2xl text-body-lg leading-relaxed text-text-secondary">
          The rules for using FazalDataConverter, the files you bring, and the output you generate.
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