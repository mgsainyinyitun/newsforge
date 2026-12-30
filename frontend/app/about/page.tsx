import type { Metadata } from "next";

import { PolicyPage } from "@/components/content/PolicyPage";

export const metadata: Metadata = {
  title: "About",
  description:
    "Learn how NewsForge AI researches, fact-checks, writes and reviews independent technology, science and world news.",
  alternates: { canonical: "/about" },
};

const sections = [
  {
    heading: "What NewsForge is",
    paragraphs: [
      "NewsForge AI is an independent news publication covering technology, artificial intelligence, business, science, health and world affairs. Our goal is to help readers understand what happened, why it matters and what remains uncertain — without hype or sensationalism.",
      "We combine structured research tools with a multi-stage editorial workflow. Every story is built from primary documents and credible reporting, checked against its sources, and reviewed by human editors before it is published.",
    ],
  },
  {
    heading: "How our newsroom works",
    paragraphs: [
      "Our process is deliberately conservative. A story does not appear on this website just because it is being discussed online. It must pass through several stages:",
    ],
    bullets: [
      "Discovery and prioritisation of newsworthy stories from trusted feeds and original tips.",
      "Research using primary documents, official statements and reputable reporting, with evidence archived in our editorial system.",
      "Independent fact-checking that tests each material claim against its cited evidence.",
      "Drafting by our AI-assisted editorial team using a structured article format and clear attribution.",
      "Editorial quality review for accuracy, fairness, readability, privacy, legal risk and advertising-policy compliance.",
      "Final Editor-in-Chief review and mandatory human approval before publication.",
    ],
  },
  {
    heading: "What we publish",
    paragraphs: [
      "We publish original explainers, news analysis and reported summaries that add context beyond a headline. We clearly attribute quotations and facts to their sources, link readers to primary material where possible, and disclose when a claim relies on a company's own account rather than independent verification.",
      "We do not publish articles automatically. The publishing system is designed so that no AI agent can approve or publish a story on its own. A human editor must review and approve each article, and can reject it or send it back for revision.",
    ],
  },
  {
    heading: "Corrections and transparency",
    paragraphs: [
      "Accuracy matters more than speed. When we make a mistake, we correct it promptly and note significant changes in the article. Read our editorial policy for the full standards we apply, and contact us if you believe a story needs correction.",
    ],
  },
];

export default function AboutPage() {
  return (
    <PolicyPage
      eyebrow="About NewsForge AI"
      title="Independent news, researched and explained"
      intro="NewsForge AI is built around a simple idea: readers deserve clear, verified reporting that separates what is known from what is claimed."
      sections={sections}
    />
  );
}
