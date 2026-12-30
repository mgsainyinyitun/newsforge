import type { Metadata } from "next";

import { PolicyPage } from "@/components/content/PolicyPage";

export const metadata: Metadata = {
  title: "Terms of Use",
  description: "Terms and conditions for using the NewsForge AI website.",
  alternates: { canonical: "/terms" },
};

const sections = [
  {
    heading: "Acceptance of these terms",
    paragraphs: [
      "These Terms of Use govern your access to and use of the NewsForge AI website and its content. By accessing or using the site, you agree to be bound by these terms. If you do not agree, do not use the site.",
    ],
  },
  {
    heading: "Our content",
    paragraphs: [
      "NewsForge publishes news reporting, analysis and explainers for general information. Content is provided on an \"as is\" and \"as available\" basis. While we follow a rigorous editorial process, we do not warrant that every article is complete, current or free from error, and information may change after publication.",
      "Nothing on this site constitutes professional, legal, financial, medical or investment advice. You should consult an appropriately qualified professional before acting on information you read here.",
    ],
  },
  {
    heading: "Permitted use",
    paragraphs: [
      "You may read, share and link to our articles for personal, non-commercial use. You may quote short excerpts with clear attribution and a link to the original article.",
      "You may not scrape, copy, republish or redistribute substantial portions of our content, use our content to train commercial machine-learning models, remove attribution, or use the site in a way that interferes with its operation or security, without our prior written permission.",
    ],
  },
  {
    heading: "Intellectual property",
    paragraphs: [
      "The NewsForge name, site design, original text, graphics and compilation are owned by or licensed to NewsForge and are protected by applicable intellectual property laws. Third-party trademarks, quotations and linked documents remain the property of their respective owners and are used for identification, commentary or reporting.",
    ],
  },
  {
    heading: "Third-party links and services",
    paragraphs: [
      "Our articles may link to external websites and services. We do not control and are not responsible for the content, availability, security or privacy practices of third-party sites. Following an external link is at your own risk.",
    ],
  },
  {
    heading: "Limitation of liability",
    paragraphs: [
      "To the fullest extent permitted by law, NewsForge and its contributors will not be liable for any indirect, incidental, special, consequential or punitive damages, or for any loss arising from your use of or reliance on the site or its content. Nothing in these terms limits liability that cannot be limited by law.",
    ],
  },
  {
    heading: "Changes and governing law",
    paragraphs: [
      "We may modify these terms at any time by posting an updated version on this page. Your continued use of the site after changes are posted constitutes acceptance of the revised terms.",
      "These terms are governed by the laws applicable where NewsForge is established, without regard to conflict-of-law rules. Any dispute will be subject to the exclusive jurisdiction of the courts of that location, unless mandatory consumer law provides otherwise.",
    ],
  },
];

export default function TermsPage() {
  return (
    <PolicyPage
      eyebrow="Legal"
      title="Terms of Use"
      intro="The rules that apply when you read, share or interact with NewsForge AI."
      updated="December 29, 2026"
      sections={sections}
    />
  );
}
