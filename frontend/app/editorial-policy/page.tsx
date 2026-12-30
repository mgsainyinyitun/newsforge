import type { Metadata } from "next";

import { PolicyPage } from "@/components/content/PolicyPage";

export const metadata: Metadata = {
  title: "Editorial Policy",
  description:
    "NewsForge AI editorial standards: sourcing, fact-checking, use of AI, human approval, corrections and advertising independence.",
  alternates: { canonical: "/editorial-policy" },
};

const sections = [
  {
    heading: "Our mission and values",
    paragraphs: [
      "NewsForge AI exists to help readers understand the world through accurate, useful and clearly sourced journalism. Our editorial decisions are guided by accuracy, fairness, transparency and independence.",
      "We cover technology, artificial intelligence, business, science, health and world affairs. We aim to explain how events and technologies affect people and to distinguish verified facts from claims, predictions and opinions.",
    ],
  },
  {
    heading: "Sourcing and attribution",
    paragraphs: [
      "Every material factual claim should be supported by evidence that a reader can check. We prefer primary sources such as official documentation, court filings, regulatory notices, company statements and original research, alongside reputable reporting where primary sources are unavailable.",
      "We identify sources clearly. Quotations are attributed to named people or organisations, and we label information that comes from a company's own account when it has not been independently verified. Links to sources are included so readers can review the underlying material.",
    ],
  },
  {
    heading: "Fact-checking and verification",
    paragraphs: [
      "Before publication, a dedicated fact-checking stage tests the core claims in each draft against the evidence gathered during research. Claims are marked as verified, unsupported, contradicted or insufficiently evidenced. If material claims cannot be supported, the story is sent back for additional research or corrections, or it is rejected.",
      "We do not treat repetition by other outlets as proof. When sources conflict on numbers, dates or names, we report the conflict and explain what remains uncertain rather than blending conflicting figures into a single authoritative claim.",
    ],
  },
  {
    heading: "Use of AI and human responsibility",
    paragraphs: [
      "NewsForge uses AI agents to assist with research, fact-checking, drafting, search-engine metadata and editorial review. AI tools are not authors with independent authority: they operate inside a controlled workflow that enforces stage-by-stage permissions.",
      "No AI agent can approve or publish an article on its own. Every article requires explicit human approval before publication, and the human editor can approve, reject or request revisions. The Editor-in-Chief role is advisory and cannot bypass fact-checking or override human approval.",
    ],
  },
  {
    heading: "Editorial quality standards",
    paragraphs: [
      "We aim for clear, readable prose without clickbait, fabricated statistics, sensationalism or misleading framing. Headlines and summaries must be supported by the article. We avoid claims of certainty when the evidence is incomplete and we disclose significant limitations or unresolved questions.",
      "We respect privacy and avoid publishing personal information without a legitimate public-interest justification. We also follow applicable law and platform advertising policies, and we do not publish content that promotes hate, harassment, illegal activity or dangerous health misinformation.",
    ],
  },
  {
    heading: "Corrections",
    paragraphs: [
      "We correct factual errors promptly. If a correction materially changes a story, we update the article and add a note explaining what changed. Readers who believe an article contains an error can contact our editorial team using the details on our contact page.",
    ],
  },
  {
    heading: "Independence and advertising",
    paragraphs: [
      "Editorial decisions are not for sale. If NewsForge displays advertising in the future, advertising will be clearly distinguished from editorial content, and advertisers will not be permitted to influence reporting, headlines, rankings or fact-checking decisions.",
      "We do not publish sponsored content disguised as news. Any future sponsored or affiliate content will be clearly labelled and separated from our independent editorial work.",
    ],
  },
];

export default function EditorialPolicyPage() {
  return (
    <PolicyPage
      eyebrow="Standards"
      title="Editorial Policy"
      intro="These standards govern how NewsForge AI gathers, checks, writes, reviews and corrects its journalism."
      updated="December 29, 2026"
      sections={sections}
    />
  );
}
