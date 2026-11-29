import {
  Ban,
  FileCheck2,
  FileCode2,
  Files,
  Handshake,
  HardDrive,
  Lock,
  MessageCircleQuestion,
  PenLine,
  Scale,
  ScanEye,
  Settings2,
  ShieldCheck,
  UserCheck,
  UserX,
} from 'lucide-react';
import { LegalDocPage } from './LegalDocPage.jsx';

const sections = [
  {
    id: 'agreement',
    title: 'Agreement to these terms',
    icon: Handshake,
    summary:
      'Using the site or starting a conversion means you accept these terms and the Privacy Policy.',
    body: [
      'These Terms & Conditions govern your use of FazalDataConverter. By visiting the site or starting a conversion, you agree to these terms and to the Privacy Policy. If you do not agree, do not use the service.',
      'Before your first conversion, you must accept the Privacy Policy and these terms. The accepted version and time are recorded for the session or account.',
    ],
  },
  {
    id: 'the-service',
    title: 'The service',
    icon: Files,
    summary:
      'Supported files up to 50 MB convert in documented formats; macros and dynamic code are never executed.',
    body: [
      'FazalDataConverter converts supported Excel workbooks (.xlsx, .xls, .xlsm) to Normal or Workbook JSON, converts JSON to Excel, and works with BSON and static JavaScript data. Each file is limited to 50 MB.',
      'Supported output elements are checked for values, structure, and supported metadata before delivery. Features outside the documented format support, such as macros or dynamically generated code, are not part of the service and are never executed.',
    ],
  },
  {
    id: 'accounts-and-access',
    title: 'Accounts and access',
    icon: UserCheck,
    summary:
      'Keep your sign-in secure and use your own session; misuse can lead to suspension or deletion.',
    body: [
      'Conversions can be performed as a guest or with a registered account. Signing in may use email credentials or Google sign-in.',
      'You are responsible for keeping your sign-in credentials secure and for activity performed through your session. Accounts that violate these terms may be suspended or permanently deleted by the administrator. Account deletion is also available to you from the account settings page after re-authentication and confirmation.',
    ],
  },
  {
    id: 'acceptable-use',
    title: 'Acceptable use',
    icon: Ban,
    summary:
      'Upload only data you have the right to process, and never attack, bypass, or reach into another user’s data.',
    body: ['You agree not to:'],
    pointsTone: 'caution',
    points: [
      'Upload files you do not have the right to process, or content that is unlawful.',
      'Upload malware, exploit files, or material intended to compromise the service or other users.',
      'Attempt to bypass the 50 MB limit, authentication, ownership checks, rate limits, or other security controls.',
      'Access, probe, download, edit, or delete another user’s files, outputs, or history.',
      'Interfere with the availability or integrity of the service, including through automated abuse.',
    ],
  },
  {
    id: 'your-content',
    title: 'Your content',
    icon: Lock,
    summary:
      'You own your files and output; we receive only the permission needed to process, store, and deliver them.',
    body: [
      'You keep ownership of the files you upload and the outputs you generate. You grant only the permission needed to process, store, verify, and deliver that content so the service can perform the conversion and, when signed in, maintain your history.',
      'You confirm that you have the rights required to upload the data you submit. Deleting files or your account is described in the Privacy Policy and is available through the product interface.',
    ],
  },
  {
    id: 'data-only-processing',
    title: 'Data-only processing',
    icon: FileCode2,
    summary:
      'Files are read as data, never run as code, and invalid input is rejected instead of guessed.',
    body: [
      'Workbooks are treated as data. Macros, embedded scripts, and dynamic code are not run at any stage. Invalid, corrupt, or unsupported files are rejected with a validation report rather than converted with guessed values.',
      'You should review converted output before relying on it for critical decisions.',
    ],
  },
  {
    id: 'availability-and-changes',
    title: 'Availability and changes',
    icon: Settings2,
    summary:
      'The service can change or pause for maintenance, so uninterrupted availability is not guaranteed.',
    body: [
      'The service may be updated, limited, or temporarily unavailable, including during maintenance mode or infrastructure work. Features may be added, changed, or removed as the product evolves.',
      'We do not guarantee uninterrupted availability, and scheduled or emergency maintenance may interrupt conversions.',
    ],
  },
  {
    id: 'disclaimers',
    title: 'Disclaimers',
    icon: ScanEye,
    summary:
      'Output is provided as is; review every result before you rely on it for critical work.',
    body: [
      'The service and its output are provided on an “as is” and “as available” basis to the extent permitted by law. While supported elements are verified, conversion results may still be affected by the source file, unsupported features, or data outside the documented formats.',
      'You are responsible for validating converted output before using it in production or business decisions.',
    ],
  },
  {
    id: 'limitation-of-liability',
    title: 'Limitation of liability',
    icon: Scale,
    summary:
      'To the extent the law allows, we are not liable for indirect losses arising from your use of the service.',
    body: [
      'To the extent permitted by law, FazalDataConverter is not liable for indirect, incidental, special, or consequential damages, or for loss of data, profits, or business opportunity arising from your use of the service.',
      'This does not limit liability that cannot be limited by applicable law.',
    ],
  },
  {
    id: 'termination',
    title: 'Termination',
    icon: UserX,
    summary:
      'You can leave and delete your account anytime; we can suspend access for violations, security risks, or legal requirements.',
    body: [
      'You may stop using the service at any time and delete your account from the account settings page. We may suspend or terminate access for violations of these terms, security risks, or legal requirements.',
      'On termination, data is handled according to the retention and deletion rules in the Privacy Policy.',
    ],
  },
  {
    id: 'changes-to-these-terms',
    title: 'Changes to these terms',
    icon: PenLine,
    summary:
      'Updates are published here with a new effective date, and material changes require renewed consent.',
    body: [
      'We may update these terms as the service changes. The current version and effective date are published on this page. Material changes require renewed consent before your next conversion.',
    ],
  },
  {
    id: 'questions',
    title: 'Questions',
    icon: MessageCircleQuestion,
    summary:
      'Questions about these terms can be raised through the support options listed on the About page.',
    body: [
      'Questions about these terms can be raised through the support options listed on the About page.',
    ],
  },
];

const highlights = [
  { icon: HardDrive, label: '50 MB per file' },
  { icon: FileCode2, label: 'Data only — code never runs' },
  { icon: UserCheck, label: 'You keep ownership' },
  { icon: FileCheck2, label: 'Verify before you rely' },
];

const takeaways = {
  title: 'Before you upload',
  body: 'Four rules that cover most of what these terms ask of you.',
  items: [
    {
      icon: HardDrive,
      title: 'Stay within 50 MB',
      body: 'Larger files are rejected with a validation report before conversion starts.',
    },
    {
      icon: ShieldCheck,
      title: 'Use data you have rights to',
      body: 'You must be allowed to process whatever you upload and convert.',
    },
    {
      icon: FileCheck2,
      title: 'Check the output',
      body: 'Verify converted files before relying on them in production or business decisions.',
    },
    {
      icon: UserX,
      title: 'Leave whenever you want',
      body: 'Delete your account from settings after re-authentication; data is removed as described in the policy.',
    },
  ],
};

const doc = {
  kind: 'Terms',
  title: 'Terms & Conditions',
  effective: '29 November 2026',
  summary:
    'The rules for using FazalDataConverter, the files you bring, and the output you generate — organised so you can read the parts that matter to you.',
  crossLink: { label: 'Read Privacy Policy', to: '/privacy' },
  heroIcon: Scale,
  heroOverlay: 'bg-gradient-to-tr from-accent-pink/25 via-transparent to-brand-secondary/20',
  highlights,
  sections,
  takeaways,
  cta: {
    title: 'Use the converter fairly — and verify the result',
    body: 'These terms apply from your first conversion. The Privacy Policy explains exactly how your files are handled.',
    primary: { label: 'Open Converter', to: '/converter' },
    secondary: { label: 'Read Privacy Policy', to: '/privacy' },
  },
};

export function TermsPage() {
  return <LegalDocPage doc={doc} />;
}