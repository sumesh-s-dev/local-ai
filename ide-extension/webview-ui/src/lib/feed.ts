export function toolDisplayText(it: {
  label?: string;
  output?: string;
  status?: string;
  name?: string;
}): string {
  const label = String(it.label || '').trim();
  const out = String(it.output || it.status || 'done').trim();
  if (it.name === 'edit_file' || it.name === 'write_file') return label || out;
  if (!label) return out;
  if (!out || out === label || label.includes(out) || out.includes(label)) return label;
  return `${label} · ${out}`;
}

export function fileChangesFromItems(
  items: { kind?: string; status?: string; path?: string; added?: unknown[]; removed?: unknown[] }[] | null
) {
  const map = new Map<string, { path: string; added: number; removed: number }>();
  for (const it of items || []) {
    if (it.kind !== 'file_edit' || it.status !== 'ok' || !it.path) continue;
    const prev = map.get(it.path) || { path: it.path, added: 0, removed: 0 };
    prev.added += (it.added || []).length;
    prev.removed += (it.removed || []).length;
    map.set(it.path, prev);
  }
  return [...map.values()];
}

export function chunkFeedItems(items: unknown[]) {
  const blocks: unknown[] = [];
  let toolBuf: unknown[] = [];
  const flushTools = () => {
    if (!toolBuf.length) return;
    blocks.push({ kind: 'tool_group', tools: toolBuf });
    toolBuf = [];
  };
  for (let i = 0; i < items.length; i++) {
    const it = items[i] as {
      kind?: string;
      name?: string;
      _i?: number;
      [key: string]: unknown;
    };
    if (it.kind === 'tool') {
      const next = items[i + 1] as { kind?: string };
      if (
        (it.name === 'edit_file' || it.name === 'write_file') &&
        next?.kind === 'file_edit'
      ) {
        continue;
      }
      toolBuf.push({ ...it, _i: i });
      continue;
    }
    if (it.kind === 'file_edit') {
      flushTools();
      const edits = [{ ...it, _i: i }];
      while ((items[i + 1] as { kind?: string })?.kind === 'file_edit') {
        i += 1;
        edits.push({ ...(items[i] as object), _i: i });
      }
      if (edits.length === 1) {
        blocks.push(edits[0]);
      } else {
        blocks.push({ kind: 'file_edit_group', edits, _i: edits[0]._i });
      }
      continue;
    }
    flushTools();
    blocks.push({ ...it, _i: i });
  }
  flushTools();
  return blocks;
}