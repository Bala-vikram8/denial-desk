// Word-level diff between the model draft and the human final text.
const tokenize = (text) => (text || "").match(/\S+|\s+/g) || [];

export function wordDiff(before, after) {
  const a = tokenize(before);
  const b = tokenize(after);
  if (a.length * b.length > 400000) {
    return [
      { type: "del", text: before || "" },
      { type: "add", text: after || "" },
    ];
  }

  const rows = a.length + 1;
  const cols = b.length + 1;
  const lcs = new Uint16Array(rows * cols);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lcs[i * cols + j] =
        a[i] === b[j]
          ? lcs[(i + 1) * cols + (j + 1)] + 1
          : Math.max(lcs[(i + 1) * cols + j], lcs[i * cols + (j + 1)]);
    }
  }

  const out = [];
  let i = 0;
  let j = 0;
  const push = (type, text) => {
    const last = out[out.length - 1];
    if (last && last.type === type) last.text += text;
    else out.push({ type, text });
  };
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push("same", a[i]);
      i += 1;
      j += 1;
    } else if (lcs[(i + 1) * cols + j] >= lcs[i * cols + (j + 1)]) {
      push("del", a[i]);
      i += 1;
    } else {
      push("add", b[j]);
      j += 1;
    }
  }
  while (i < a.length) {
    push("del", a[i]);
    i += 1;
  }
  while (j < b.length) {
    push("add", b[j]);
    j += 1;
  }
  return out;
}

export function editRatio(before, after) {
  const segments = wordDiff(before, after).filter((s) => s.type !== "same");
  const changed = segments.reduce((sum, s) => sum + tokenize(s.text).length, 0);
  const total = Math.max(tokenize(before).length, 1);
  return Math.min(100, Math.round((changed / total) * 100));
}

export function editSummary(before, after) {
  const segments = wordDiff(before, after);
  const added = segments.filter((s) => s.type === "add").reduce((n, s) => n + tokenize(s.text).length, 0);
  const removed = segments.filter((s) => s.type === "del").reduce((n, s) => n + tokenize(s.text).length, 0);
  if (!added && !removed) return "Approved without changes";
  return `${removed} words removed, ${added} added by reviewer`;
}