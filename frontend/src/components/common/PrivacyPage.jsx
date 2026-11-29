import {
  BookOpen,
  Cookie,
  Database,
  EyeOff,
  FolderLock,
  Handshake,
  PenLine,
  Settings2,
  ShieldCheck,
  Target,
  Timer,
  Trash2,
  UserCheck,
  UserRound,
} from 'lucide-react';
import { LegalDocPage } from './LegalDocPage.jsx';

const sections = [
  {
    id: 'overview',
    title: 'Overview',
    icon: BookOpen,
    summary:
      'This page explains what data is processed when you use the converter, history, account, and admin features — and the controls you have over it.',
    body: [
      'This Privacy Policy explains what FazalDataConverter processes when you visit the site, convert Excel, JSON, BSON, or static JavaScript data, save conversion history, or sign in to an account. It applies to the converter, saved history, account features, and the admin console.',
      'By using the service you confirm that you have read this policy. Consent is requested before your first conversion and is recorded for the session or account.',
    ],
  },
  {
    id: 'data-we-process',
    title: 'Data we process',
    icon: Database,
    summary:
      'We handle only the files you choose, basic account details, conversion records, security logs, and consent records.',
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
    id: 'guest-conversions',
    title: 'Guest conversions',
    icon: UserRound,
    summary:
      'You can convert without an account; temporary files are deleted automatically and nothing is saved to personal history.',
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
    id: 'registered-accounts',
    title: 'Registered accounts',
    icon: UserCheck,
    summary:
      'Saved files stay until you delete them — there is no automatic expiry — and account deletion removes everything.',
    body: ['When you sign in, additional features become available and additional data is retained:'],
    points: [
      'Original uploads and converted outputs you choose to keep remain stored until you delete them. No automatic 24-hour, 7-day, or 30-day expiry applies.',
      'Deleting an original file does not delete its converted output, and deleting an output does not delete the original.',
      'When a file is deleted, its history metadata remains, but the download option for that file is no longer available.',
      'You can permanently delete your account after re-authentication and explicit confirmation.',
    ],
  },
  {
    id: 'how-we-use-data',
    title: 'How we use data',
    icon: Target,
    summary:
      'Data is used only to run, verify, protect, and support the conversion service — never sold and never used for advertising.',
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
    id: 'retention-and-deletion',
    title: 'Retention and deletion',
    icon: Timer,
    summary:
      'Guest files are cleaned up automatically, saved files last until you delete them, and security logs follow their own retention policy.',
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
    id: 'data-isolation-and-security',
    title: 'Data isolation and security',
    icon: ShieldCheck,
    summary:
      'Only you can reach your files, administrators see metadata only, and macros or embedded code are never executed.',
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
    id: 'sharing-and-service-providers',
    title: 'Sharing and service providers',
    icon: Handshake,
    summary:
      'We do not share your files; only the infrastructure providers needed to run the service process data, and only for that purpose.',
    body: [
      'User files and converted content are not shared with third parties, except for the service processing needed to run the product and where required by law.',
      'This includes the authentication provider used for Google sign-in, the managed database that stores accounts and history metadata, the cloud object storage used for saved files, and the hosting infrastructure that serves the application. These providers process data only to deliver those functions.',
    ],
  },
  {
    id: 'cookies-and-browser-storage',
    title: 'Cookies and browser storage',
    icon: Cookie,
    summary:
      'Only functional cookies and session storage are used — to keep you signed in and preserve interface state. No advertising trackers.',
    body: [
      'A session cookie keeps you signed in. The application may also store session-scoped information in your browser’s session storage so that the interface can show the correct account and return you to the page you were using. These are functional, not advertising, cookies or storage entries.',
      'Clearing cookies or session storage may sign you out or reset in-progress interface state.',
    ],
  },
  {
    id: 'your-choices',
    title: 'Your choices',
    icon: Settings2,
    summary:
      'Convert as a guest, delete individual files, delete your account entirely, or simply stop using the service at any time.',
    body: ['You control how your data is handled in the following ways:'],
    points: [
      'Convert as a guest if you do not want conversion history attached to an account.',
      'Delete individual originals or converted outputs from your history at any time.',
      'Delete your account to permanently remove your account, history, and stored files.',
      'Stop using the service at any time; guest temporary files are cleaned up automatically.',
    ],
  },
  {
    id: 'changes-to-this-policy',
    title: 'Changes to this policy',
    icon: PenLine,
    summary:
      'Every update is published here with its effective date, and material changes ask for your consent again.',
    body: [
      'We may update this policy as the service changes. The current version and its effective date are always published on this page. If a change is material, updated consent will be requested before your next conversion.',
    ],
  },
];

const highlights = [
  { icon: ShieldCheck, label: 'Files are never sold' },
  { icon: FolderLock, label: 'Ownership checked on the server' },
  { icon: Trash2, label: 'Delete anytime' },
  { icon: EyeOff, label: 'No advertising trackers' },
];

const takeaways = {
  title: 'Your privacy in four points',
  body: 'The short version of everything above, before you start a conversion.',
  items: [
    {
      icon: UserRound,
      title: 'Guest mode stays private',
      body: 'Convert without an account; temporary files are deleted automatically after the job ends.',
    },
    {
      icon: FolderLock,
      title: 'Only you can open your files',
      body: 'Every read, download, update, and delete request is checked for ownership on the server.',
    },
    {
      icon: Trash2,
      title: 'You can delete anything',
      body: 'Remove individual files or your entire account at any time, with explicit confirmation.',
    },
    {
      icon: EyeOff,
      title: 'No ads, no selling',
      body: 'Uploaded files and converted content are never sold or used for advertising.',
    },
  ],
};

const doc = {
  kind: 'Privacy',
  title: 'Privacy Policy',
  effective: '29 November 2026',
  summary:
    'How FazalDataConverter processes, isolates, retains, and deletes the data you bring to the converter — written to be read once and understood.',
  crossLink: { label: 'Read Terms & Conditions', to: '/terms' },
  heroIcon: ShieldCheck,
  heroOverlay: 'bg-gradient-to-tr from-accent-blue/25 via-transparent to-accent-cyan/20',
  highlights,
  sections,
  takeaways,
  cta: {
    title: 'Read it, then convert with confidence',
    body: 'Consent is requested before your first conversion, and the full policy stays one click away in the footer.',
    primary: { label: 'Open Converter', to: '/converter' },
    secondary: { label: 'Read Terms & Conditions', to: '/terms' },
  },
};

export function PrivacyPage() {
  return <LegalDocPage doc={doc} />;
}