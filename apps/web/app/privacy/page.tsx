import type { Metadata } from '@/lib/next-metadata';

const LAST_UPDATED = 'January 2025';

export const metadata: Metadata = {
  title: 'Privacy Policy | WritersBlock',
  description:
    'Understand how WritersBlock collects, uses, and protects your data while you explore new storytelling prompts.',
};

const sections: ReadonlyArray<{
  readonly title: string;
  readonly body: ReadonlyArray<string>;
}> = [
  {
    title: '1. Information we collect',
    body: [
      'We collect information you provide directly, such as account details, saved story spark preferences, and favorite prompts. When you use Story Forge, we store your writing sessions, draft content (both rich text and plain text formats), and evaluation results.',
      'We also gather usage data like device information, session analytics, interaction patterns, and feature usage (such as story spark generation, writing sessions, and evaluation requests) to improve the experience and troubleshoot issues.',
    ],
  },
  {
    title: '2. How we use your information',
    body: [
      'We use your information to operate, maintain, and improve WritersBlock, personalize story spark recommendations, enable autosave and session management in Story Forge, and provide AI-powered evaluation features.',
      'Your draft content is processed through third-party AI providers (OpenAI, Anthropic, Google) solely for the purpose of generating story spark prompts and providing draft evaluation feedback when you request it. We do not use your writing content to train AI models or for any purpose other than providing the evaluation service you explicitly request.',
      'We also use your information to provide customer support, communicate updates or policy changes, and analyze usage patterns to enhance the product experience.',
    ],
  },
  {
    title: '3. Data sharing and disclosure',
    body: [
      'We do not sell your personal information or writing content. We may share limited data with trusted service providers who support authentication (Clerk), analytics (PostHog), AI services (OpenAI, Anthropic, Google for story spark generation and evaluations), and infrastructure (Neon for database hosting), subject to confidentiality obligations.',
      'When you request an evaluation of your draft, your content is temporarily transmitted to AI providers to generate feedback. This content is processed according to the AI provider\'s terms and is not retained by them for model training purposes.',
      'We may disclose information if required by law, to protect our rights, or to respond to lawful requests from authorities.',
    ],
  },
  {
    title: '4. Cookies and tracking',
    body: [
      'WritersBlock uses cookies and similar technologies to maintain sessions, remember preferences, and analyze site traffic. You can adjust your browser settings to refuse cookies, but some features may not function properly.',
    ],
  },
  {
    title: '5. Data retention',
    body: [
      'We retain personal information, story spark history, writing sessions, and draft content for as long as your account is active and for a reasonable period thereafter to enable you to resume work. You can delete your account and associated data at any time by contacting support@writersblock.app.',
      'Evaluation results are stored with your writing sessions to provide historical feedback and track your progress. When data is no longer needed or upon account deletion, we will delete or anonymize it in accordance with our data retention policies.',
    ],
  },
  {
    title: '6. Security',
    body: [
      'We implement reasonable technical and organizational measures to protect your information. However, no online service is completely secure, and we cannot guarantee absolute security.',
    ],
  },
  {
    title: '7. Your choices',
    body: [
      'You may update account information, adjust communication preferences, or request deletion of your data (including story spark history, writing sessions, and draft content) by contacting support@writersblock.app.',
      'You control when to request evaluations of your drafts. Draft content is only sent to AI services when you explicitly click the "Evaluate" button in Story Forge. You can also disable prompt adherence evaluation if you prefer next-step suggestions only.',
      'Writing sessions are automatically saved, but you can delete individual sessions or your entire account at any time. Additional privacy controls will be introduced as the product evolves.',
    ],
  },
  {
    title: '8. International transfers',
    body: [
      'If you access WritersBlock from outside the primary region where we operate, your information may be transferred and stored in jurisdictions with different data protection laws.',
    ],
  },
  {
    title: "9. Children's privacy",
    body: [
      'WritersBlock is not directed to children under 13. If we learn that we have collected personal information from a child without parental consent, we will take steps to delete it.',
    ],
  },
  {
    title: '10. Changes to this policy',
    body: [
      'We may update this Privacy Policy from time to time. When changes are significant, we will provide notice through the app or email and update the Last Updated date above.',
    ],
  },
  {
    title: '11. Contact',
    body: [
      'If you have questions or concerns about this policy, contact support@writersblock.app.',
    ],
  },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="space-y-12">
      <header className="space-y-3">
        <p className="text-sm uppercase tracking-widest text-foreground/70">Legal</p>
        <h1 className="font-display text-4xl sm:text-5xl">Privacy Policy</h1>
        <p className="text-sm text-foreground/70">Last updated: {LAST_UPDATED}</p>
        <p className="max-w-2xl text-base text-foreground/70">
          This Privacy Policy explains how WritersBlock collects, uses, and protects information when you use our creative tools and services,
          including story spark generation, Story Forge writing sessions, AI evaluations, and prompt history management.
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
