import type { ReactNode } from "react";

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function renderBlocks(blocks: unknown, keyPrefix: string): ReactNode[] {
  if (!Array.isArray(blocks)) return [];
  const nodes: ReactNode[] = [];

  blocks.forEach((block, index) => {
    if (!isRecord(block)) return;
    const key = `${keyPrefix}-${index}`;
    const type = typeof block.type === "string" ? block.type : "";

    if (type === "heading") {
      const text = typeof block.text === "string" ? block.text : "";
      if (!text) return;
      const level = typeof block.level === "number" ? block.level : 2;
      if (level <= 2) {
        nodes.push(
          <h2 key={key} className="mt-9 font-serif text-2xl font-bold tracking-tight text-slate-950 first:mt-0">
            {text}
          </h2>
        );
      } else {
        nodes.push(
          <h3 key={key} className="mt-7 text-xl font-semibold tracking-tight text-slate-900">
            {text}
          </h3>
        );
      }
      return;
    }

    if (type === "paragraph") {
      const text = typeof block.text === "string" ? block.text : "";
      if (!text) return;
      nodes.push(<p key={key}>{text}</p>);
      return;
    }

    if (type === "list") {
      const items = asStringArray(block.items);
      if (items.length === 0) return;
      nodes.push(
        <ul key={key} className="mt-5 list-disc space-y-2 pl-6 text-[1.05rem] leading-8 text-slate-700">
          {items.map((item, itemIndex) => (
            <li key={`${key}-${itemIndex}`}>{item}</li>
          ))}
        </ul>
      );
      return;
    }

    if (type === "quote") {
      const text = typeof block.text === "string" ? block.text : "";
      if (!text) return;
      const attribution =
        typeof block.attribution === "string" ? block.attribution : "";
      nodes.push(
        <blockquote
          key={key}
          className="mt-6 border-l-4 border-blue-600 bg-blue-50/60 px-5 py-4 font-serif text-xl leading-8 text-slate-800"
        >
          <p className="!mt-0 !text-xl !leading-8 !text-slate-800">{text}</p>
          {attribution ? (
            <footer className="mt-2 text-sm font-sans text-slate-600">— {attribution}</footer>
          ) : null}
        </blockquote>
      );
    }
  });

  return nodes;
}

function renderSections(sections: unknown, keyPrefix: string): ReactNode[] {
  if (!Array.isArray(sections)) return [];
  const nodes: ReactNode[] = [];

  sections.forEach((section, index) => {
    if (!isRecord(section)) return;
    const key = `${keyPrefix}-${index}`;
    const heading = typeof section.heading === "string" ? section.heading.trim() : "";
    const paragraphs = asStringArray(section.paragraphs);

    if (heading) {
      nodes.push(
        <h2 key={`${key}-heading`} className="mt-9 font-serif text-2xl font-bold tracking-tight text-slate-950 first:mt-0">
          {heading}
        </h2>
      );
    }

    paragraphs.forEach((paragraph, paragraphIndex) => {
      nodes.push(<p key={`${key}-p-${paragraphIndex}`}>{paragraph}</p>);
    });
  });

  return nodes;
}

export function ArticleBody({ content }: { content: unknown }) {
  let nodes: ReactNode[] = [];

  if (Array.isArray(content)) {
    nodes = renderBlocks(content, "block");
  } else if (isRecord(content)) {
    nodes = [
      ...renderSections(content.sections, "section"),
      ...renderBlocks(content.blocks, "block"),
    ];
    if (nodes.length === 0 && Array.isArray(content.content)) {
      nodes = renderBlocks(content.content, "content");
    }
  }

  if (nodes.length === 0) {
    return (
      <p className="text-slate-600">
        The full text of this article is not available yet.
      </p>
    );
  }

  return <div className="article-prose">{nodes}</div>;
}
