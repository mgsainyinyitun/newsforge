import type { Metadata } from "next";
import Link from "next/link";
import { Mail, MessageSquare, Rss } from "lucide-react";

import { PolicyPage } from "@/components/content/PolicyPage";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact the NewsForge AI editorial team.",
  alternates: { canonical: "/contact" },
};

const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "contact@newsforge.example";

const sections = [
  {
    heading: "Editorial corrections and feedback",
    paragraphs: [
      "If you believe an article contains an error, has missed important context or needs a correction, contact our editorial team. Please include the article URL and, if possible, a link to supporting evidence so we can review the claim quickly.",
      "We review correction requests and update articles when a material error is confirmed. Significant changes are noted in the article.",
    ],
  },
  {
    heading: "News tips and press releases",
    paragraphs: [
      "We welcome tips about technology, science, business and world affairs that are supported by documents or on-the-record information. Please describe the story and include any relevant primary materials or links. We cannot guarantee coverage of every submission.",
    ],
  },
  {
    heading: "Privacy and legal inquiries",
    paragraphs: [
      "For privacy requests, intellectual property concerns or other legal correspondence, contact us by email with \"Privacy\" or \"Legal\" in the subject line. We will respond as required by applicable law.",
    ],
  },
];

export default function ContactPage() {
  return (
    <div>
      <PolicyPage
        eyebrow="Get in touch"
        title="Contact NewsForge"
        intro="Corrections, story tips, feedback and partnership inquiries are handled by our editorial team."
        sections={sections}
      />
      <div className="mx-auto -mt-2 max-w-3xl px-4 pb-10 sm:px-6 lg:px-8">
        <div className="grid gap-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-3">
          <div className="flex items-start gap-3">
            <Mail className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Email</p>
              <a
                href={`mailto:${contactEmail}`}
                className="mt-1 block break-all text-sm text-blue-700 underline underline-offset-2"
              >
                {contactEmail}
              </a>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <MessageSquare className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Corrections</p>
              <a
                href={`mailto:${contactEmail}?subject=Correction%20request`}
                className="mt-1 block text-sm text-slate-600 hover:text-blue-700"
              >
                Send a correction request
              </a>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Rss className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Follow updates</p>
              <Link
                href="/rss.xml"
                className="mt-1 block text-sm text-slate-600 hover:text-blue-700"
              >
                Subscribe to our RSS feed
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
