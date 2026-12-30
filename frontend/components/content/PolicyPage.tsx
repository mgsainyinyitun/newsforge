interface PolicySection {
  heading?: string;
  paragraphs: string[];
  bullets?: string[];
}

interface PolicyPageProps {
  eyebrow: string;
  title: string;
  intro: string;
  updated?: string;
  sections: PolicySection[];
}

export function PolicyPage({ eyebrow, title, intro, updated, sections }: PolicyPageProps) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
          {eyebrow}
        </p>
        <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 text-lg leading-8 text-slate-600">{intro}</p>
        {updated ? (
          <p className="mt-3 text-sm text-slate-500">Last updated: {updated}</p>
        ) : null}
      </header>

      <div className="mt-8 space-y-8">
        {sections.map((section, index) => (
          <section key={section.heading ?? index}>
            {section.heading ? (
              <h2 className="font-serif text-2xl font-bold tracking-tight text-slate-950">
                {section.heading}
              </h2>
            ) : null}
            <div className="mt-3 space-y-4 text-base leading-7 text-slate-700">
              {section.paragraphs.map((paragraph, paragraphIndex) => (
                <p key={paragraphIndex}>{paragraph}</p>
              ))}
              {section.bullets && section.bullets.length > 0 ? (
                <ul className="list-disc space-y-2 pl-6">
                  {section.bullets.map((bullet, bulletIndex) => (
                    <li key={bulletIndex}>{bullet}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
