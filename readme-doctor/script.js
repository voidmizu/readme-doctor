/**
 * README Doctor
 *
 * Analyzes README Markdown entirely in the browser. The file has two parts:
 *   1. Pure functions (parse, analyze, buildTemplate) with no DOM access.
 *   2. A small UI layer, only started when a document exists.
 */
'use strict';

/** Marker for template placeholders. Lines containing it never earn points. */
const PLACEHOLDER = 'TODO:';

/** True for an unfilled template line. A `TODO:` in inline code is just text. */
const isPlaceholder = (line) => line.replace(/`[^`\n]*`/g, '').includes(PLACEHOLDER);

/**
 * The checked sections, in the order a README usually presents them.
 * `weight` values add up to 100.
 */
const SECTIONS = [
  {
    id: 'description', name: 'Project Description', weight: 20,
    heading: /\b(description|about|overview|introduction|what is)\b/,
    missing: 'Add two or three sentences under the title: what the project does, who it is for and why it is useful.',
    weak: 'Expand the description to at least 20 words so a visitor understands the project without reading code.',
    template: () => `## Description\n\n${PLACEHOLDER} Explain what this project does, who it is for and what problem it solves.`
  },
  {
    id: 'features', name: 'Features', weight: 10,
    heading: /\b(features?|highlights|capabilities|what it does)\b/,
    missing: 'List the main capabilities as short bullet points.',
    weak: 'List at least two features, one bullet each.',
    template: () => `## Features\n\n- ${PLACEHOLDER} First key feature\n- ${PLACEHOLDER} Second key feature`
  },
  {
    id: 'screenshots', name: 'Screenshots', weight: 10,
    heading: /\b(screenshots?|screens|demo|preview)\b/,
    missing: 'Show the project in action with a screenshot, GIF or live demo link.',
    weak: 'The section has no image or link yet. Add a screenshot or demo URL.',
    template: () => `## Screenshots\n\n<!-- ${PLACEHOLDER} add an image: ![Main screen](docs/screenshot.png) -->\n\n${PLACEHOLDER} Add a screenshot or demo link.`
  },
  {
    id: 'installation', name: 'Installation', weight: 20,
    heading: /\b(install|installation|installing|setup|set up|getting started)\b/,
    missing: 'Give copy-pasteable setup steps, including prerequisites.',
    weak: 'Include the actual install commands in a fenced code block.',
    template: (ctx) => `## Installation\n\n\`\`\`bash\n# ${PLACEHOLDER} check these commands\ngit clone https://github.com/YOUR_USERNAME/${ctx.slug}.git\ncd ${ctx.slug}\n${ctx.stack.install}\n\`\`\``
  },
  {
    id: 'usage', name: 'Usage', weight: 20,
    heading: /\b(usage|how to use|using|quick ?start|examples?|running|how to run)\b/,
    missing: 'Show the most common way to run or call the project, with an example.',
    weak: 'Add a concrete example, ideally a fenced code block with expected output.',
    template: (ctx) => `## Usage\n\n\`\`\`bash\n# ${PLACEHOLDER} replace with a real example\n${ctx.stack.run}\n\`\`\``
  },
  {
    id: 'contributing', name: 'Contributing', weight: 10,
    heading: /\b(contributing|contribution|contributions|contribute)\b/,
    missing: 'Tell people how to report bugs and propose changes.',
    weak: 'Explain the steps to contribute, or link to CONTRIBUTING.md.',
    template: () => `## Contributing\n\n${PLACEHOLDER} Explain how to report bugs and open pull requests.`
  },
  {
    id: 'license', name: 'License', weight: 10,
    heading: /\b(license|licence|licensing)\b/,
    missing: 'State the license. Without one, others have no clear right to reuse your code.',
    weak: 'Name the license (for example MIT) or link to the LICENSE file.',
    template: () => `## License\n\n${PLACEHOLDER} Name your license and add a matching LICENSE file.`
  }
];

const BADGE_URL = /shields\.io|badgen\.net|badge\.fury|\/badge(s)?[./?]|\/badge\b|badge\.svg/i;
const LICENSE_NAMES = /\b(MIT|Apache|GPL|LGPL|AGPL|BSD|MPL|Mozilla Public|ISC|Unlicense|CC0|CC[ -]BY|public domain|proprietary)\b/i;

/* ---------------------------------------------------------------- Parsing */

/**
 * Splits Markdown into lines and flags those inside fenced code blocks, so
 * that "# comment" in a shell snippet is not mistaken for a heading.
 */
function scanLines(markdown) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let fence = null;      // the opening fence while inside a block
  let inComment = false; // inside <!-- -->

  return lines.map((raw) => {
    if (fence) {
      const close = raw.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) {
        fence = null;
        return { raw, text: '', fenceEdge: true, code: false };
      }
      return { raw, text: raw, code: true };
    }

    // Remove HTML comments (they are invisible on GitHub).
    let text = raw;
    if (inComment) {
      const end = text.indexOf('-->');
      if (end === -1) return { raw, text: '', code: false };
      text = text.slice(end + 3);
      inComment = false;
    }
    text = text.replace(/<!--.*?-->/g, '');
    const start = text.indexOf('<!--');
    if (start !== -1) {
      text = text.slice(0, start);
      inComment = true;
    }

    const open = text.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (open) {
      fence = open[1];
      return { raw, text: '', fenceEdge: true, code: false, lang: open[2].trim() };
    }
    return { raw, text, code: false };
  });
}

/** Reduces heading text to lowercase words (drops emoji, links, numbering). */
function normalizeHeading(text) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Finds ATX (#), Setext (=== / ---) and HTML (<h1>) headings. */
function findHeadings(lines) {
  const headings = [];
  lines.forEach((line, i) => {
    if (line.code || line.fenceEdge) return;
    const atx = line.text.match(/^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/);
    const html = line.text.match(/<h([1-6])[^>]*>(.*?)<\/h\1>/i);
    const next = lines[i + 1];
    const setext = next && !next.code && next.text.match(/^ {0,3}(=+|-{2,})\s*$/);

    if (atx) {
      headings.push({ level: atx[1].length, title: atx[2], start: i, bodyStart: i + 1 });
    } else if (html) {
      headings.push({ level: Number(html[1]), title: html[2], start: i, bodyStart: i + 1 });
    } else if (setext && line.text.trim() && !/^\s*([-*+>|<]|\d+[.)])/.test(line.text)) {
      headings.push({ level: setext[1][0] === '=' ? 1 : 2, title: line.text.trim(), start: i, bodyStart: i + 2 });
    }
  });

  // A section runs until the next heading of the same or a higher level.
  headings.forEach((h, i) => {
    const nextPeer = headings.slice(i + 1).find((o) => o.level <= h.level);
    h.end = nextPeer ? nextPeer.start : lines.length;
    h.key = normalizeHeading(h.title);
  });
  return headings;
}

/** Returns image URLs from Markdown and HTML syntax, excluding badges. */
function findImages(text) {
  const refs = new Map(
    [...text.matchAll(/^ {0,3}\[([^\]]+)\]:\s*(\S+)/gm)].map((m) => [m[1].toLowerCase(), m[2]])
  );
  const urls = [
    ...[...text.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g)].map((m) => m[1]),
    ...[...text.matchAll(/!\[([^\]]*)\]\[([^\]]*)\]/g)].map((m) => refs.get((m[2] || m[1]).toLowerCase())),
    ...[...text.matchAll(/<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1])
  ];
  return urls.filter((url) => url && !BADGE_URL.test(url));
}

/** Counts readable words, ignoring images, link targets, HTML and placeholders. */
function countWords(text) {
  const cleaned = text
    .split('\n')
    .filter((l) => !isPlaceholder(l) && !/^ {0,3}(#{1,6}\s|\[[^\]]+\]:)/.test(l))
    .join(' ')
    .replace(/!\[[^\]]*\](\([^)]*\)|\[[^\]]*\])/g, ' ')
    .replace(/\[([^\]]*)\](\([^)]*\)|\[[^\]]*\])/g, '$1')
    .replace(/<[^>]+>|https?:\/\/\S+/g, ' ');
  return (cleaned.match(/[\p{L}\p{N}]+/gu) || []).length;
}

/** Summarizes what a range of lines contains. */
function describeBody(lines) {
  const prose = lines.filter((l) => !l.code && !l.fenceEdge).map((l) => l.text).join('\n');

  // A code block counts only if it has a real command and no placeholder.
  const blocks = [];
  let current = [];
  lines.concat({ code: false }).forEach((l) => {
    if (l.code) {
      current.push(l.text);
    } else if (current.length) {
      blocks.push(current.join('\n'));
      current = [];
    }
  });
  const code = blocks.filter((b) => b.trim() && !b.includes(PLACEHOLDER)).join('\n');

  const listItems = prose.split('\n')
    .filter((l) => /^\s*([-*+]|\d+[.)])\s+\S/.test(l) && !isPlaceholder(l)).length;

  return {
    prose,
    code,
    words: countWords(prose),
    listItems,
    images: findImages(prose),
    links: (prose.match(/\]\(\s*[^)\s]+|<a\s[^>]*href|https?:\/\/\S+/gi) || []).length
  };
}

/* --------------------------------------------------------------- Analysis */

/** Decides whether a section that has a heading is complete enough. */
const IS_COMPLETE = {
  description: (b) => b.words >= 20,
  features: (b) => b.listItems >= 2 || b.words >= 15,
  screenshots: (b) => b.images.length > 0 || b.links > 0,
  installation: (b) => b.code !== '' || b.words >= 15,
  usage: (b) => b.code !== '' || b.words >= 20,
  contributing: (b) => b.words >= 8 || b.links > 0,
  license: (b) => LICENSE_NAMES.test(b.prose.split('\n').filter((l) => !isPlaceholder(l)).join('\n')) || b.links > 0
};

/** Evidence that counts when there is no matching heading. */
function findUnheaded(id, lines, headings, whole) {
  if (id === 'description') {
    // Intro text between the title and the first section heading.
    const firstSection = headings.find((h, i) => !(i === 0 && h.level === 1));
    const intro = describeBody(lines.slice(0, firstSection ? firstSection.start : lines.length));
    if (intro.words >= 20) return 'present';
    return intro.words >= 5 ? 'weak' : 'missing';
  }
  if (id === 'screenshots' && whole.images.length) return 'present';
  if (id === 'installation' && /\b(npm (i|install|ci)\b|yarn add|pnpm (add|install)|pip3? install|cargo (add|install)|go (get|install)|gem install|composer require|docker (pull|compose)|git clone|brew install)/.test(whole.code)) return 'weak';
  if (id === 'license' && /\b(licensed under|released under|distributed under)\b/i.test(whole.prose)) return 'weak';
  return 'missing';
}

/** Extra advice that does not change the score. */
function qualityTips(lines, headings) {
  const tips = [];
  const prose = lines.filter((l) => !l.code && !l.fenceEdge).map((l) => l.text).join('\n');

  if (!headings.some((h) => h.level === 1)) {
    tips.push('Add a level-1 title (# Project Name) at the top.');
  }
  if (/!\[\s*\]\(|<img\b(?![^>]*\balt\s*=\s*["'][^"']+["'])[^>]*>/i.test(prose)) {
    tips.push('Some images have no alt text. Describe them for screen reader users.');
  }
  let inBlock = false;
  let untagged = false;
  lines.forEach((l) => {
    if (!l.fenceEdge) return;
    if (!inBlock && !l.lang) untagged = true;
    inBlock = !inBlock;
  });
  if (untagged) tips.push('Tag code blocks with a language (for example ```bash) to get syntax highlighting.');
  if (inBlock) tips.push('A code block is never closed. Everything after it renders as code.');
  if (lines.some((l) => isPlaceholder(l.raw))) {
    tips.push(`Replace the remaining "${PLACEHOLDER}" placeholders. They do not count toward your score.`);
  }
  return tips;
}

/**
 * Scores a README. Complete sections earn full weight, thin ones half.
 * @returns {{score:number, results:object[], tips:string[]}}
 */
function analyze(markdown) {
  const lines = scanLines(markdown);
  const headings = findHeadings(lines);
  const whole = describeBody(lines);

  const results = SECTIONS.map((section) => {
    const matches = headings.filter((h) => section.heading.test(h.key));
    let status;
    let untouched = false; // only template placeholders, nothing real
    if (matches.length) {
      const bodies = matches.map((h) => lines.slice(h.bodyStart, h.end));
      const facts = bodies.map(describeBody);
      status = facts.some(IS_COMPLETE[section.id]) ? 'present' : 'weak';
      untouched = bodies.some((body) => body.some((l) => isPlaceholder(l.raw))) &&
        facts.every((f) => !f.words && !f.code && !f.images.length && !f.links);
    } else {
      status = 'missing';
    }
    // Headingless evidence can still raise the result.
    if (status !== 'present') {
      const fallback = findUnheaded(section.id, lines, headings, whole);
      if (fallback === 'present' || status === 'missing') {
        status = fallback;
        untouched = false;
      }
    }
    const factor = untouched ? 0 : { present: 1, weak: 0.5, missing: 0 }[status];
    return { id: section.id, name: section.name, status, points: section.weight * factor, weight: section.weight };
  });

  return {
    score: results.reduce((sum, r) => sum + r.points, 0),
    results,
    tips: qualityTips(lines, headings)
  };
}

/* --------------------------------------------------------------- Template */

/** Guesses the toolchain from commands already in the README. */
function detectStack(markdown) {
  const stacks = [
    [/\b(npm|npx|yarn|pnpm)\b|package\.json/i, 'npm install', 'npm start'],
    [/\bpip3?\b|requirements\.txt|\bpython3?\b/i, 'pip install -r requirements.txt', 'python main.py'],
    [/\bcargo\b/i, 'cargo build --release', 'cargo run'],
    [/\bgo (run|build|get|mod)\b/i, 'go build ./...', 'go run .']
  ];
  const found = stacks.find(([pattern]) => pattern.test(markdown));
  return found
    ? { install: found[1], run: found[2] }
    : { install: `# ${PLACEHOLDER} add your install command`, run: `# ${PLACEHOLDER} add your run command` };
}

/** Builds the context used by section templates. */
function templateContext(markdown) {
  const h1 = findHeadings(scanLines(markdown)).find((h) => h.level === 1);
  const title = h1
    ? h1.title.replace(/!?\[([^\]]*)\]\([^)]*\)|<[^>]+>/g, '$1').replace(/\$1/g, '').trim()
    : '';
  const slug = normalizeHeading(title).replace(/ /g, '-') || 'your-project';
  return { title: title || 'Project Name', hasTitle: Boolean(h1), slug, stack: detectStack(markdown) };
}

/**
 * Generates a README.
 * mode "blank": a fresh skeleton.
 * mode "complete": the user's text, unchanged, with missing sections inserted.
 */
function buildTemplate(markdown, mode = 'complete') {
  const ctx = templateContext(mode === 'blank' ? '' : markdown);

  if (mode === 'blank' || !markdown.trim()) {
    return [`# ${ctx.title}`, ...SECTIONS.map((s) => s.template(ctx))].join('\n\n') + '\n';
  }

  const { results } = analyze(markdown);
  const lines = scanLines(markdown);
  const headings = findHeadings(lines);
  const raw = lines.map((l) => l.raw);
  const insertions = new Map(); // line index -> blocks to insert before it

  SECTIONS.forEach((section, order) => {
    if (results[order].status !== 'missing') return;
    // Insert before the first existing section that belongs later.
    const later = headings.find((h) =>
      h.level === 2 && SECTIONS.some((s, i) => i > order && s.heading.test(h.key)));
    let at = later ? later.start : raw.length;
    // The description goes directly above the first section.
    if (section.id === 'description') {
      const first = headings.find((h) => h.level >= 2);
      at = first ? first.start : raw.length;
    }
    insertions.set(at, [...(insertions.get(at) || []), section.template(ctx)]);
  });

  const out = ctx.hasTitle ? [] : [`# ${ctx.title}`, ''];
  for (let i = 0; i <= raw.length; i += 1) {
    if (insertions.has(i)) {
      if (out.length && out[out.length - 1].trim()) out.push('');
      out.push(insertions.get(i).join('\n\n'), '');
    }
    if (i < raw.length) out.push(raw[i]);
  }
  return out.join('\n').replace(/\n*$/, '\n');
}

/* --------------------------------------------------------------------- UI */

const SAMPLE = `# Weather CLI

A tiny command line tool that prints the forecast.

## Installation

\`\`\`bash
npm install -g weather-cli
\`\`\`

## Usage

\`\`\`bash
weather Rawalpindi
\`\`\`
`;

const STATUS_UI = {
  present: { icon: '✓', label: 'Complete', tone: 'tone-good' },
  weak: { icon: '!', label: 'Needs work', tone: 'tone-warn' },
  missing: { icon: '✕', label: 'Missing', tone: 'tone-bad' }
};

const MAX_FILE_BYTES = 1024 * 1024;

function initUI() {
  const $ = (id) => document.getElementById(id);
  const input = $('markdown-input');
  const output = $('template-output');
  let analyzed = null; // Markdown behind the visible results
  let mode = 'complete';

  /** Creates an element; textContent keeps pasted content from becoming HTML. */
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function updateStats() {
    const text = input.value;
    const lines = text ? text.split('\n').length : 0;
    const words = (text.match(/\S+/g) || []).length;
    $('input-stats').textContent = `${lines} lines · ${words} words`;
    $('stale').hidden = analyzed === null || analyzed === text;
  }

  function renderTemplate() {
    output.value = buildTemplate(analyzed, mode);
    $('mode-complete').setAttribute('aria-pressed', String(mode === 'complete'));
    $('mode-blank').setAttribute('aria-pressed', String(mode === 'blank'));
    $('template-note').textContent = mode === 'complete'
      ? `Your text is kept as written and missing sections are added. Fill in every "${PLACEHOLDER}" line. Thin sections are not rewritten.`
      : `A fresh skeleton. Fill in every "${PLACEHOLDER}" line.`;
  }

  function render({ score, results, tips }) {
    const [grade, tone] = score >= 85 ? ['Healthy', 'tone-good']
      : score >= 60 ? ['Needs attention', 'tone-warn']
      : ['Critical', 'tone-bad'];
    const missing = results.filter((r) => r.status === 'missing');
    const complete = results.filter((r) => r.status === 'present').length;

    $('results').className = tone;
    $('score-number').textContent = score;
    $('score-grade').textContent = grade;
    $('score-summary').textContent =
      `Score ${score} out of 100. ${complete} of ${results.length} sections complete.`;
    $('ring-value').style.strokeDashoffset = 100 - score;
    $('ring-value').style.opacity = score ? 1 : 0;

    $('checklist').replaceChildren(...results.map((r) => {
      const ui = STATUS_UI[r.status];
      const item = el('li', ui.tone);
      const icon = el('span', 'icon', ui.icon);
      icon.setAttribute('aria-hidden', 'true');
      item.append(icon, el('span', '', r.name), el('span', 'state', ui.label),
        el('span', 'points', `${r.points}/${r.weight}`));
      return item;
    }));

    $('missing-list').replaceChildren(...(missing.length
      ? missing.map((r) => el('li', 'tone-bad', r.name))
      : [el('li', 'tone-good', 'None')]));

    // Biggest point gains first.
    const fixes = results
      .filter((r) => r.status !== 'present')
      .sort((a, b) => (b.weight - b.points) - (a.weight - a.points))
      .map((r) => {
        const section = SECTIONS.find((s) => s.id === r.id);
        const item = el('li', STATUS_UI[r.status].tone);
        item.append(el('strong', '', `${r.name} (+${r.weight - r.points} points)`),
          el('span', '', section[r.status]));
        return item;
      });
    const extras = tips.map((tip) => el('li', '', tip));
    const all = [...fixes, ...extras];
    $('suggestions').replaceChildren(...(all.length ? all : [el('li', 'tone-good', 'No suggestions. Nicely done.')]));
  }

  function runAnalysis() {
    const text = input.value;
    if (!text.trim()) {
      $('notice').textContent = 'Paste some Markdown first, or select Load sample.';
      input.focus();
      return;
    }
    $('notice').textContent = '';
    analyzed = text;
    render(analyze(text));
    renderTemplate();
    $('empty-state').hidden = true;
    $('results').hidden = false;
    $('template-panel').hidden = false;
    $('stale').hidden = true;
    if (window.matchMedia('(max-width: 860px)').matches) {
      $('results').focus({ preventScroll: true });
      $('results').scrollIntoView({ block: 'start' });
    }
  }

  function setText(text) {
    input.value = text;
    $('notice').textContent = '';
    updateStats();
  }

  function loadFile(file) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      $('notice').textContent = 'That file is larger than 1 MB. Is it really a README?';
      return;
    }
    file.text().then(setText, () => { $('notice').textContent = 'Could not read that file.'; });
  }

  async function copyTemplate() {
    const button = $('copy-btn');
    let copied = false;
    try {
      await navigator.clipboard.writeText(output.value);
      copied = true;
    } catch {
      // Fallback for browsers that block the Clipboard API (e.g. some file:// pages).
      output.select();
      copied = document.execCommand('copy');
    }
    button.textContent = copied ? 'Copied ✓' : 'Press Ctrl+C to copy';
    setTimeout(() => { button.textContent = 'Copy template'; }, 2000);
  }

  $('analyze-btn').addEventListener('click', runAnalysis);
  $('copy-btn').addEventListener('click', copyTemplate);
  $('sample-btn').addEventListener('click', () => setText(SAMPLE));
  $('clear-btn').addEventListener('click', () => {
    analyzed = null;
    setText('');
    $('results').hidden = true;
    $('template-panel').hidden = true;
    $('empty-state').hidden = false;
    input.focus();
  });
  ['complete', 'blank'].forEach((name) => {
    $(`mode-${name}`).addEventListener('click', () => { mode = name; renderTemplate(); });
  });

  input.addEventListener('input', updateStats);
  input.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') runAnalysis();
  });
  input.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    input.classList.add('is-dragging');
  });
  input.addEventListener('dragleave', () => input.classList.remove('is-dragging'));
  input.addEventListener('drop', (e) => {
    input.classList.remove('is-dragging');
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    loadFile(e.dataTransfer.files[0]);
  });
  $('file-input').addEventListener('change', (e) => {
    loadFile(e.target.files[0]);
    e.target.value = ''; // allow re-opening the same file
  });

  updateStats();
}

if (typeof document !== 'undefined') initUI();
if (typeof module !== 'undefined') module.exports = { SECTIONS, analyze, buildTemplate };
