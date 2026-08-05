import chalk from 'chalk';

// --- tiny HTML tokenizer/parser -------------------------------------------
// PS only ever sends a sanitized whitelist subset of HTML in |raw|/|html|
// messages (tables, spans, b/i/u, font colors, links, etc.) — not arbitrary
// markup — so a small tolerant parser is enough; we don't need a full DOM.

function tokenize(html) {
  const tokens = [];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) {
      tokens.push({ type: 'text', text: decodeEntities(m[4]) });
    } else {
      tokens.push({ type: m[1] ? 'close' : 'open', tag: m[2].toLowerCase(), attrs: m[3] });
    }
  }
  return tokens;
}

function decodeEntities(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

const VOID_TAGS = new Set(['br', 'img', 'hr']);

function parse(tokens) {
  const root = { tag: 'root', children: [] };
  const stack = [root];
  for (const tok of tokens) {
    const top = () => stack[stack.length - 1];
    if (tok.type === 'text') {
      top().children.push({ tag: 'text', text: tok.text });
    } else if (tok.type === 'open') {
      const node = { tag: tok.tag, attrs: parseAttrs(tok.attrs), children: [] };
      top().children.push(node);
      if (!VOID_TAGS.has(tok.tag)) stack.push(node);
    } else if (tok.type === 'close') {
      // pop until we find a matching open tag (tolerant of malformed nesting)
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === tok.tag) {
          stack.length = i;
          break;
        }
      }
    }
  }
  return root;
}

function parseAttrs(attrStr) {
  const attrs = {};
  const re = /([a-zA-Z-]+)\s*=\s*("([^"]*)"|'([^']*)'|(\S+))/g;
  let m;
  while ((m = re.exec(attrStr || ''))) {
    attrs[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5];
  }
  return attrs;
}

function parseStyle(styleStr) {
  const style = {};
  for (const decl of (styleStr || '').split(';')) {
    const [k, v] = decl.split(':').map((s) => s && s.trim());
    if (k && v) style[k.toLowerCase()] = v.toLowerCase();
  }
  return style;
}

const NAMED_COLORS = {
  red: '#ff5555', blue: '#5555ff', green: '#55aa55', yellow: '#e5c100',
  orange: '#ff9955', purple: '#aa55d4', pink: '#ff9ecf', gray: '#999999',
  grey: '#999999', black: '#000000', white: '#ffffff', cyan: '#55d4d4',
  magenta: '#d455d4', brown: '#a5682a', gold: '#d4af37', silver: '#c0c0c0',
  navy: '#000080', teal: '#008080', maroon: '#800000', olive: '#808000',
  lime: '#00ff00', aqua: '#00ffff', darkred: '#8b0000', darkblue: '#00008b',
  darkgreen: '#006400',
};

function resolveColor(v) {
  if (!v) return null;
  v = v.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(v)) {
    return '#' + [...v.slice(1)].map((c) => c + c).join('');
  }
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (NAMED_COLORS[v]) return NAMED_COLORS[v];
  return null;
}

// --- style-aware rendering -------------------------------------------------

/** Apply a node's own tag/attrs styling (not children) to a chalk chain. */
function styleFor(node, base) {
  let c = base;
  const style = parseStyle(node.attrs && node.attrs.style);

  if (node.tag === 'b' || node.tag === 'strong' || style['font-weight'] === 'bold') c = c.bold;
  if (node.tag === 'i' || node.tag === 'em' || style['font-style'] === 'italic') c = c.italic;
  if (node.tag === 'u' || style['text-decoration'] === 'underline') c = c.underline;
  if (node.tag === 's' || node.tag === 'strike' || node.tag === 'del' || style['text-decoration'] === 'line-through') {
    c = c.strikethrough;
  }
  if (node.tag === 'code') c = c.bgGray ? c.bgGray.black : c;

  const fg = resolveColor(node.attrs && node.attrs.color) || resolveColor(style.color);
  if (fg) c = c.hex(fg);

  const bg = resolveColor(style.background || style['background-color']);
  if (bg) c = c.bgHex(bg);

  return c;
}

const ANSI_RE = /\x1b\[[0-9;]*m/g;
function visibleLength(s) {
  return s.replace(ANSI_RE, '').length;
}
function padVisible(s, width) {
  const pad = Math.max(0, width - visibleLength(s));
  return s + ' '.repeat(pad);
}

/** Render inline content (no block/table handling) to a single string. */
function renderInline(node, chalkChain) {
  if (node.tag === 'text') return node.text;
  if (node.tag === 'br') return '\n';
  if (node.tag === 'a') {
    const href = node.attrs && node.attrs.href;
    const inner = node.children.map((c) => renderInline(c, styleFor(node, chalkChain))).join('');
    return href ? `${inner} ${chalk.dim.underline('(' + href + ')')}` : inner;
  }

  const style = styleFor(node, chalkChain);
  const inner = node.children.map((c) => renderInline(c, style)).join('');
  if (!inner) return '';

  switch (node.tag) {
    case 'b':
    case 'strong':
    case 'i':
    case 'em':
    case 'u':
    case 's':
    case 'strike':
    case 'del':
    case 'code':
    case 'span':
    case 'font':
    case 'small':
    case 'big':
    case 'center':
      return style === chalkChain ? inner : style(inner);
    default:
      return style === chalkChain ? inner : style(inner);
  }
}

/** Render a <table> node into an array of box-drawn lines. */
function renderTable(tableNode, chalkChain) {
  const rows = [];
  const collectRows = (node) => {
    for (const child of node.children) {
      if (child.tag === 'tr') {
        rows.push(child.children.filter((c) => c.tag === 'td' || c.tag === 'th'));
      } else if (child.tag === 'thead' || child.tag === 'tbody' || child.tag === 'tfoot') {
        collectRows(child);
      }
    }
  };
  collectRows(tableNode);
  if (!rows.length) return [];

  const cellText = (cell) => {
    const style = styleFor(cell, cell.tag === 'th' ? chalkChain.bold : chalkChain);
    const raw = cell.children.map((c) => renderInline(c, style)).join('').replace(/\n/g, ' / ').trim();
    return raw || (style === chalkChain ? '' : style(''));
  };

  const grid = rows.map((cells) => cells.map(cellText));
  const colCount = Math.max(...grid.map((r) => r.length));
  const colWidths = Array.from({ length: colCount }, (_, i) =>
    Math.max(3, ...grid.map((r) => visibleLength(r[i] || ''))),
  );

  const border = chalk.dim;
  const hLine = (l, m, r) => border(l + colWidths.map((w) => '─'.repeat(w + 2)).join(m) + r);
  const rowLine = (cells) =>
    border('│') +
    colWidths.map((w, i) => ' ' + padVisible(cells[i] || '', w) + ' ').join(border('│')) +
    border('│');

  const lines = [hLine('┌', '┬', '┐')];
  grid.forEach((cells, i) => {
    lines.push(rowLine(cells));
    if (i === 0 && rows[0].some((c) => c.tag === 'th')) lines.push(hLine('├', '┼', '┤'));
  });
  lines.push(hLine('└', '┴', '┘'));
  return lines;
}

/** Render a parsed node tree into an array of terminal lines. */
function renderBlock(node, chalkChain, lines) {
  for (const child of node.children) {
    if (child.tag === 'table') {
      renderTable(child, chalkChain).forEach((l) => lines.push(l));
    } else if (child.tag === 'p' || child.tag === 'div') {
      const style = styleFor(child, chalkChain);
      renderBlock(child, style, lines);
    } else if (child.tag === 'br') {
      lines.push('');
    } else {
      const inline = renderInline(child, chalkChain);
      if (inline.includes('\n')) {
        inline.split('\n').forEach((l) => lines.push(l));
      } else if (inline) {
        if (!lines.length || lines[lines.length - 1].__block) lines.push(inline);
        else lines[lines.length - 1] = (lines[lines.length - 1] || '') + inline;
      }
    }
  }
}

/**
 * Render PS chat HTML into an array of terminal-ready lines (ANSI styled).
 * Falls back gracefully on malformed/unexpected markup.
 */
export function renderHtml(html) {
  try {
    const tree = parse(tokenize(html));
    const lines = [];
    renderBlock(tree, chalk, lines);
    const collapsed = lines.filter((l, i) => l !== '' || (i > 0 && lines[i - 1] !== ''));
    while (collapsed.length && collapsed[collapsed.length - 1] === '') collapsed.pop();
    while (collapsed.length && collapsed[0] === '') collapsed.shift();
    return collapsed;
  } catch {
    // never let a rendering bug take down the client — fall back to stripped text
    return [html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()];
  }
}
