import React from 'react';

/** Lightweight markdown → React (fences, inline code, bold). No HTML injection. */
function formatInline(line: string, keyBase: number): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let rest = line;
  let k = 0;
  while (rest.length) {
    const code = rest.match(/^`([^`]+)`/);
    if (code) {
      out.push(
        <code key={`${keyBase}-${k++}`} className="md-inline-code">
          {code[1]}
        </code>
      );
      rest = rest.slice(code[0].length);
      continue;
    }
    const bold = rest.match(/^\*\*([^*]+)\*\*/);
    if (bold) {
      out.push(
        <strong key={`${keyBase}-${k++}`}>
          {bold[1]}
        </strong>
      );
      rest = rest.slice(bold[0].length);
      continue;
    }
    const nextSpecial = rest.search(/`|(\*\*)/);
    const chunk = nextSpecial === -1 ? rest : rest.slice(0, nextSpecial);
    if (chunk) out.push(chunk);
    rest = nextSpecial === -1 ? '' : rest.slice(nextSpecial);
  }
  return out.length ? out : [line];
}

export function MarkdownContent({ text }: { text: string }) {
  const src = String(text || '');
  const nodes: React.ReactNode[] = [];
  const lines = src.split('\n');
  let inFence = false;
  let fence: string[] = [];
  let nk = 0;

  const flushFence = () => {
    if (!fence.length) {
      nodes.push(
        <pre key={`f-${nk++}`} className="md-pre">
          <code />
        </pre>
      );
    } else {
      nodes.push(
        <pre key={`f-${nk++}`} className="md-pre">
          <code>{fence.join('\n')}</code>
        </pre>
      );
    }
    fence = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith('```')) {
      if (inFence) {
        flushFence();
        inFence = false;
      } else {
        inFence = true;
        fence = [];
      }
      continue;
    }
    if (inFence) {
      fence.push(line);
      continue;
    }
    if (!line && i === lines.length - 1 && !inFence) continue;
    nodes.push(
      <span key={`l-${nk++}`} className="md-line">
        {formatInline(line, nk)}
        {i < lines.length - 1 ? <br /> : null}
      </span>
    );
  }
  if (inFence) flushFence();

  return <div className="md-root">{nodes}</div>;
}