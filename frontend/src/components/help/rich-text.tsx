import React from "react";

function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  let remaining = text;
  let key = 0;

  const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/;
  const boldRegex = /\*\*([^*]+)\*\*/;
  const codeRegex = /`([^`]+)`/;

  while (remaining.length > 0) {
    const linkMatch = remaining.match(linkRegex);
    const boldMatch = remaining.match(boldRegex);
    const codeMatch = remaining.match(codeRegex);

    const matches = [
      linkMatch ? { match: linkMatch, type: "link" as const, index: linkMatch.index! } : null,
      boldMatch ? { match: boldMatch, type: "bold" as const, index: boldMatch.index! } : null,
      codeMatch ? { match: codeMatch, type: "code" as const, index: codeMatch.index! } : null,
    ].filter(Boolean).sort((a, b) => a!.index - b!.index);

    if (matches.length === 0) {
      tokens.push(<span key={key++}>{remaining}</span>);
      break;
    }

    const first = matches[0]!;

    if (first.index > 0) {
      tokens.push(<span key={key++}>{remaining.slice(0, first.index)}</span>);
    }

    if (first.type === "link") {
      tokens.push(
        <a
          key={key++}
          href={first.match![2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline hover:no-underline"
        >
          {first.match![1]}
        </a>
      );
      remaining = remaining.slice(first.index + first.match![0].length);
    } else if (first.type === "bold") {
      tokens.push(<strong key={key++}>{first.match![1]}</strong>);
      remaining = remaining.slice(first.index + first.match![0].length);
    } else if (first.type === "code") {
      tokens.push(
        <code
          key={key++}
          className="bg-muted px-1 py-0.5 rounded text-xs font-mono text-foreground/80"
        >
          {first.match![1]}
        </code>
      );
      remaining = remaining.slice(first.index + first.match![0].length);
    }
  }

  return tokens;
}

export function renderRichText(text: string): React.ReactNode[] {
  const lines = text.split("\n");
  const result: React.ReactNode[] = [];
  let key = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith("## ")) {
      result.push(
        <h3 key={key++} className="text-sm font-medium text-foreground mb-1.5">
          {renderInline(line.slice(3).trim())}
        </h3>
      );
      i++;
      continue;
    }

    if (line.startsWith("- ")) {
      const items: string[] = [];
      while (i < lines.length && lines[i].startsWith("- ")) {
        items.push(lines[i].slice(2));
        i++;
      }
      result.push(
        <ul key={key++} className="list-disc pl-5 space-y-1 mb-2">
          {items.map((item, j) => (
            <li key={j} className="text-sm text-muted-foreground leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s/, ""));
        i++;
      }
      result.push(
        <ol key={key++} className="list-decimal pl-5 space-y-1 mb-2">
          {items.map((item, j) => (
            <li key={j} className="text-sm text-muted-foreground leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    if (line.trim() === "") {
      i++;
      continue;
    }

    result.push(
      <p key={key++} className="text-sm text-muted-foreground leading-relaxed">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return result;
}
