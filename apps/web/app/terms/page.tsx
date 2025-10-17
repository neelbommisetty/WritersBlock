import type { Metadata } from 'next';

export const dynamic = 'force-static';

const LAST_UPDATED = 'October 17, 2025';

export const metadata: Metadata = {
  title: 'Terms & Conditions | WritersBlock',
  description:
    'Review the terms and conditions that govern your access to WritersBlock and its creative writing tools.',
};

const sections: ReadonlyArray<{ readonly title: string; readonly body: ReadonlyArray<string> }> = [
  {
    title: '1. Acceptance of terms',
    body: [
      'By accessing or using WritersBlock you agree to be bound by these Terms & Conditions. If you do not agree with any part of the terms, you must discontinue using the service.',
    ],
  },
  {
    title: '2. Eligibility',
    body: [
      'You must be at least 13 years old or the age of majority in your jurisdiction to use WritersBlock. By using the service, you represent and warrant that you meet this requirement.',
    ],
  },
  {
    title: '3. User accounts',
    body: [
      'You are responsible for maintaining the confidentiality of your account credentials and for all activities that occur under your account. Notify us immediately of any unauthorized use or security breach.',
    ],
  },
  {
    title: '4. Acceptable use',
    body: [
      'You agree not to misuse WritersBlock by attempting to gain unauthorized access, interfering with the service, or using it for any unlawful purpose. We may suspend or terminate access if we believe you have violated these terms.',
    ],
  },
  {
    title: '5. Intellectual property',
    body: [
      'All content, features, and functionality of WritersBlock—including prompts, design assets, and code—are owned by WritersBlock or its licensors and are protected by intellectual property laws.',
      'You retain ownership of the original works you create using the prompts provided. WritersBlock does not claim rights to your personal creations.',
    ],
  },
  {
    title: '6. Third-party services',
    body: [
      'WritersBlock may integrate third-party services for authentication, analytics, or AI-generated content. These services are subject to their own terms and privacy policies, and we encourage you to review them.',
    ],
  },
  {
    title: '7. Disclaimer of warranties',
    body: [
      'WritersBlock is provided on an "as is" and "as available" basis without warranties of any kind, whether express or implied. We do not guarantee that the service will be uninterrupted, error-free, or that prompts will meet your expectations.',
    ],
  },
  {
    title: '8. Limitation of liability',
    body: [
      'To the fullest extent permitted by law, WritersBlock shall not be liable for any indirect, incidental, special, or consequential damages resulting from your use of or inability to use the service.',
    ],
  },
  {
    title: '9. Modifications to the service',
    body: [
      'We may modify, suspend, or discontinue WritersBlock at any time without prior notice. When material changes are made to these terms, we will update the Last Updated date above.',
    ],
  },
  {
    title: '10. Governing law',
    body: [
      'These terms are governed by the laws of the jurisdiction in which WritersBlock operates, without regard to conflict of law principles.',
    ],
  },
  {
    title: '11. Contact',
    body: [
      'For questions about these terms, contact the WritersBlock team at support@writersblock.app.',
    ],
  },
];

export default function TermsPage() {
  return (
    <div className="space-y-12">
      <header className="space-y-3">
        <p className="text-sm uppercase tracking-widest text-foreground/70">Legal</p>
        <h1 className="font-display text-4xl sm:text-5xl">Terms &amp; Conditions</h1>
        <p className="text-sm text-foreground/70">Last updated: {LAST_UPDATED}</p>
        <p className="max-w-2xl text-base text-foreground/70">
          These Terms &amp; Conditions outline the rules and guidelines that govern your access to and use of WritersBlock. Please
          read them carefully before using the service.
        </p>
      </header>

      <section className="space-y-10">
        {sections.map((section) => (
          <article key={section.title} className="space-y-3">
            <h2 className="text-xl font-semibold">{section.title}</h2>
            {section.body.map((paragraph, index) => (
              <p key={`${section.title}-${index}`} className="text-base leading-relaxed text-foreground/80">
                {paragraph}
              </p>
            ))}
          </article>
        ))}
      </section>
    </div>
  );
}
