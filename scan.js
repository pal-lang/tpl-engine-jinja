/**
 * Reads one Jinja template from its text alone (tpl-engine contract 1): the templates it pulls in by name
 * (`extends`, `include`, `import`, `from … import`), and the requests its HTML makes (a form's `action`, a link's
 * `href`, a `fetch(...)` in a script or an attribute), each with its line and the `{% if %}` conditions written around
 * it. The Jinja syntax is masked here; the HTML is read by `@pal-lang/sdk/html`, the reader every HTML template engine shares.
 * Nothing is evaluated: a value written in a path (`{{ key.kid }}`, `${id}`) stands for one segment, and a path that
 * starts with a value or mixes text and a value in a segment is built at run time, unless the whole value names its
 * entry with `url_for` and a literal name (`{{ url_for('home') }}`): a request by the entry's name. A path built from one
 * printed value or a script's `${…}` at its start keeps that value as written and the segments after it (`based`).
 */
import { htmlLoads, htmlRequests, lineIndex, readPath, TAG, VALUE } from "@pal-lang/sdk/html";

/** The same length, newlines kept: what a masked span becomes. */
const blank = (text, fill = " ") => text.replace(/[^\n]/g, fill);

/**
 * The Jinja tags in order (`{% … %}` with their trim markers), and the text with comments and `{% raw %}` blocks
 * blanked, tags blanked and each `{{ … }}` written as values, so the HTML reads as HTML with the same offsets.
 */
function tokens(text) {
  const tags = [];
  const spans = [];
  let masked = "";
  let at = 0;
  const pattern = /\{#[\s\S]*?#\}|\{%-?\s*raw\s*-?%\}[\s\S]*?\{%-?\s*endraw\s*-?%\}|\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}/g;
  for (let match; (match = pattern.exec(text));) {
    masked += text.slice(at, match.index);
    const whole = match[0];
    if (whole.startsWith("{{")) {
      masked += blank(whole, VALUE);
      spans.push({ offset: match.index, text: whole });
    } else {
      masked += blank(whole, whole.startsWith("{%") ? TAG : " ");
      if (whole.startsWith("{%") && !/^\{%-?\s*raw\b/.test(whole)) {
        spans.push({ offset: match.index, text: whole });
        const inner = whole.replace(/^\{%[-+]?/, "").replace(/[-+]?%\}$/, "").trim();
        tags.push({ inner, offset: match.index });
      }
    }
    at = match.index + whole.length;
  }
  masked += text.slice(at);
  return { tags, spans, masked };
}

/** A string literal's text, `'…'` or `"…"`, or `null`. */
function quoted(text) {
  const found = /^\s*(["'])((?:\\.|(?!\1).)*)\1/s.exec(text);
  return found ? found[2] : null;
}

/** The pulls of one tag: `extends`, `include`, `import`, `from … import`. */
function pullOf(inner, line) {
  const head = /^(extends|include|import|from)\s+([\s\S]*)$/.exec(inner);
  if (!head) return null;
  const [, kind, rest] = head;
  // `{% from "x" import y %}` names x; `{% import "x" as y %}` and `{% include "x" ignore missing with context %}` too.
  const expression = kind === "from" ? rest.replace(/\s+import\s[\s\S]*$/, "") : kind === "import" ? rest.replace(/\s+as\s+\w+\s*$/, "")
    : rest.replace(/\s+(ignore\s+missing|with\s+context|without\s+context)\b[\s\S]*$/, "");
  const name = quoted(expression);
  const whole = name !== null && quoted(expression) !== null && /^\s*(["'])(?:\\.|(?!\1).)*\1\s*$/s.test(expression);
  return { kind: kind === "from" ? "import" : kind, name: whole ? name : null, text: expression.trim(), line };
}

/** The conditions open at each tag, as a stack of `if` blocks; other blocks are tracked only to close them in order. */
function conditionsAt(tags, lineOf) {
  const stack = [];
  const changes = [];
  const snapshot = () => stack.filter((entry) => entry.kind === "if").map(({ text, line }) => ({ text, line }));
  for (const tag of tags) {
    const word = /^(\w+)/.exec(tag.inner)?.[1] ?? "";
    const line = lineOf(tag.offset);
    if (word === "if") stack.push({ kind: "if", text: tag.inner.replace(/\s+/g, " "), first: tag.inner.replace(/\s+/g, " "), line });
    else if (word === "elif" || (word === "else" && stack.at(-1)?.kind === "if")) {
      const top = stack.at(-1);
      if (top?.kind === "if") {
        top.text = word === "elif" ? `${tag.inner.replace(/\s+/g, " ")} (after ${top.first})` : `else of ${top.first}`;
        top.line = line;
      }
    } else if (/^end(\w+)$/.test(word)) {
      const kind = word.slice(3);
      const at = stack.map((entry) => entry.kind).lastIndexOf(kind === "if" ? "if" : kind);
      if (at >= 0) stack.splice(at);
    } else if (["for", "block", "macro", "call", "filter", "with", "autoescape", "trans"].includes(word) || (word === "set" && !tag.inner.includes("="))) {
      stack.push({ kind: word, text: "", line });
    }
    changes.push({ offset: tag.offset, conditions: snapshot() });
  }
  return (offset) => {
    let found = [];
    for (const change of changes) {
      if (change.offset > offset) break;
      found = change.conditions;
    }
    return found;
  };
}

/** A value that is one Jinja call given a literal path (`{{ asset_url('/static/js/site.js') }}`): the call and the path. */
function through(value) {
  const found = /^\{\{\s*([\w.]+)\(\s*(["'])(\/[^"'{}]*)\2\s*\)\s*\}\}$/.exec(value);
  return found ? { name: found[1], path: found[3] } : null;
}

/** The entry's name a whole value names with `url_for` and a literal first argument (`{{ url_for('home', id=1) }}`), or `null`. */
function namedBy(value) {
  const found = /^\{\{\s*url_for\(\s*(["'])([^"'{}\\]+)\1\s*[,)][^{}]*\}\}$/.exec(value.trim());
  return found ? found[2] : null;
}

/**
 * The expression one printed value holds (`base_url` in `{{ base_url }}`, `settings.api|safe` kept as written): what a
 * request's address starts with (`based`). `null` for anything but one `{{ … }}`.
 */
function inner(value) {
  const found = /^\{\{-?\s*((?:(?!\}\}|\{\{)[\s\S])+?)\s*-?\}\}$/.exec(value.trim());
  return found ? found[1].trim() || null : null;
}

/** The scan of one template (tpl-engine contract 1). */
export function scan(_path, text) {
  const lineOf = lineIndex(text);
  const { tags, spans, masked } = tokens(text);
  const pulls = tags.flatMap((tag) => pullOf(tag.inner, lineOf(tag.offset)) ?? []);
  const around = conditionsAt(tags, lineOf);
  // Forms with an action, links with an href and fetches: the HTML, read with the Jinja syntax masked.
  const requests = htmlRequests(masked, text, { conditions: around, inner });
  // A literal path a macro is called with as `href` (`{% call button.link("primary", href="/login") %}`): a link as written.
  for (const span of spans) {
    for (const match of span.text.matchAll(/(?<![\w.])href\s*=\s*(["'])(\/[^"'\n]*)\1/g)) {
      const at = span.offset + match.index + match[0].indexOf(match[2]);
      const read = readPath(match[2]);
      if (read === null) continue;
      requests.push({ kind: "link", method: "GET", path: match[2], parts: read.parts, line: lineOf(at), conditions: around(at), offset: at });
    }
  }
  requests.sort((a, b) => a.offset - b.offset);
  // A request written by an entry's name: the whole value is `{{ url_for('name', ...) }}` with a literal name.
  for (const request of requests) {
    const name = request.parts === null ? namedBy(request.path) : null;
    if (name !== null) {
      request.name = name;
      delete request.based;
    }
  }
  // Scripts and stylesheets loaded by a literal path: `<script src="/x.js">`, `<link rel="stylesheet" href="/x.css">`.
  const loads = htmlLoads(masked, text, { conditions: around, through });
  return { pulls, requests: requests.map(({ offset: _offset, ...request }) => request), loads };
}
