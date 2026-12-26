// Sends the editor only what changed in the continuous drawing: the score SVG
// is a flat list of elements inside `<g class="acorde-score">`, so an edit
// reuses almost all of them and posting the whole string (and parsing it
// again) on every keystroke is waste.
const OPEN = '<g class="acorde-score">';
const CLOSE = '</g></svg>';
// An element tag; quoted attribute values may contain ">".
const TAG = /<(\/?)[\w:-]+(?:"[^"]*"|'[^']*'|[^>"'])*?(\/?)>/g;

/** The `<svg …>` start, what precedes the score group, and the group's children. */
export function splitScore(svg) {
  const start = svg.indexOf(OPEN);
  if (start < 0 || !svg.endsWith(CLOSE)) return null;
  const body = svg.slice(start + OPEN.length, -CLOSE.length);
  const children = [];
  let depth = 0;
  let from = 0;
  TAG.lastIndex = 0;
  for (let match = TAG.exec(body); match; match = TAG.exec(body)) {
    const [, closing, selfClosing] = match;
    if (depth === 0 && !closing) from = match.index;
    if (closing) depth -= 1;
    else if (!selfClosing) depth += 1;
    if (depth === 0) children.push(body.slice(from, TAG.lastIndex));
  }
  return depth === 0 ? { head: svg.slice(0, start), children } : null;
}

/** Reused children as `[first, count]` runs, new ones as their markup. */
export function diffChildren(previous, next) {
  const available = new Map();
  for (let index = previous.length - 1; index >= 0; index -= 1) {
    const list = available.get(previous[index]);
    if (list) list.push(index);
    else available.set(previous[index], [index]);
  }
  const ops = [];
  let run = null;
  for (const child of next) {
    const list = available.get(child);
    // Identical neighbours stay in step with the run when they can.
    let index;
    if (run && previous[run[0] + run[1]] === child && list?.includes(run[0] + run[1])) {
      index = run[0] + run[1];
      list.splice(list.lastIndexOf(index), 1);
    } else index = list?.pop();
    if (index === undefined) {
      ops.push(child);
      run = null;
    } else if (run && index === run[0] + run[1]) run[1] += 1;
    else {
      run = [index, 1];
      ops.push(run);
    }
  }
  return ops;
}

/**
 * Turns each rendering into `{ revision, svg, count }` or, when `base` names
 * the rendering before, `{ revision, base, head, ops }`.
 */
export function createPatcher(firstRevision = 0) {
  let last = null;
  let revision = firstRevision;
  return function patch(svg, base) {
    const parts = splitScore(svg);
    revision += 1;
    const previous = last;
    last = parts && { revision, children: parts.children };
    if (!parts) return { revision, svg };
    if (!previous || base !== previous.revision) return { revision, svg, count: parts.children.length };
    return { revision, base, head: parts.head, ops: diffChildren(previous.children, parts.children) };
  };
}
