import type { Metadata } from "next";

import { PolicyPage } from "@/components/content/PolicyPage";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How NewsForge AI handles information when you visit and read our website.",
  alternates: { canonical: "/privacy" },
};

const sections = [
  {
    heading: "Overview",
    paragraphs: [
      "This Privacy Policy explains how NewsForge AI (\"NewsForge\", \"we\", \"us\") handles information when you visit our website or interact with our content. We aim to collect as little personal information as possible and to be transparent about what we do collect.",
      "By using this website, you agree to the practices described in this policy. If you do not agree, please do not use the site.",
    ],
  },
  {
    heading: "Information we receive",
    paragraphs: [
      "NewsForge is a news website. We do not require readers to create an account to read our articles. Depending on how you use the site, we may receive:",
    ],
    bullets: [
      "Standard technical data sent by your browser, such as IP address, browser type, device information, referring page, requested URL and timestamps. This is processed by our web servers and may be used for security, reliability and aggregate performance monitoring.",
      "Information you choose to send us, such as your email address and message when you contact us.",
      "If we introduce analytics or advertising tools in the future, information collected by those tools as described in an updated version of this policy and any applicable consent controls.",
    ],
  },
  {
    heading: "How information is used",
    paragraphs: [
      "We use technical data to operate, secure and improve the website, to diagnose errors and to understand aggregate traffic and readership. We use messages you send us to respond to your inquiry, correct errors or follow up on editorial feedback.",
      "We do not sell personal information. We do not use automated decision-making to make decisions about readers that produce legal or similarly significant effects.",
    ],
  },
  {
    heading: "Cookies and similar technologies",
    paragraphs: [
      "The website may use essential cookies or similar storage required for security and basic functionality. If we add analytics or advertising cookies later, we will update this policy and, where required by law, ask for consent before placing non-essential cookies.",
      "You can control cookies through your browser settings. Disabling essential storage may affect some site features.",
    ],
  },
  {
    heading: "Third-party links",
    paragraphs: [
      "Our articles link to external websites, including primary documents, company statements and other news organisations. We are not responsible for the privacy practices or content of those third-party sites. We encourage you to review their privacy policies before providing information to them.",
    ],
  },
  {
    heading: "Data retention and security",
    paragraphs: [
      "We retain server logs and correspondence only for as long as needed for the purposes described above, such as security, troubleshooting and responding to inquiries, unless a longer period is required by law.",
      "We use reasonable technical and organisational measures to protect information, but no internet transmission or storage system is completely secure. We cannot guarantee absolute security.",
    ],
  },
  {
    heading: "Your choices and rights",
    paragraphs: [
      "Depending on your location, you may have rights to access, correct, delete or restrict the processing of personal information we hold about you. To make a request, contact us using the details on our contact page. We will respond in accordance with applicable law and may need to verify your identity.",
    ],
  },
  {
    heading: "Changes to this policy",
    paragraphs: [
      "We may update this policy from time to time to reflect changes in our practices or the law. We will post the updated policy on this page and change the last updated date. Continued use of the website after an update means you accept the revised policy.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <PolicyPage
      eyebrow="Legal"
      title="Privacy Policy"
      intro="We collect minimal information and explain clearly how it is used."
      updated="December 29, 2026"
      sections={sections}
    />
  );
}
