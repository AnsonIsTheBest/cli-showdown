// Parses raw Pokemon Showdown protocol text into structured events.
// Only chat/room/login concerns are handled — anything battle-only
// (|request|, |turn|, |move|, |switch|, |win|, etc.) is intentionally
// dropped, since this client never joins battle-* rooms.

const BATTLE_ONLY = new Set([
  'request', 'player', 'teamsize', 'gametype', 'gen', 'tier', 'rated',
  'rule', 'clearpoke', 'poke', 'teampreview', 'start', 'move', 'switch',
  'drag', 'detailschange', 'replace', 'swap', 'cant', 'faint', 'turn',
  'win', 'tie', 'upkeep', 'weather', 'field', 'sidestart', 'sideend',
  '-damage', '-heal', '-status', '-curestatus', '-boost', '-unboost',
  '-fail', '-miss', '-crit', '-supereffective', '-resisted', '-immune',
]);

/**
 * Split a raw websocket frame into per-room blocks.
 * A frame can contain multiple rooms, each optionally introduced by a
 * line like ">roomid" — lines before the first ">" belong to global/lobby.
 */
function splitByRoom(raw) {
  const blocks = [];
  let currentRoom = 'lobby';
  let currentLines = [];

  for (const line of raw.split('\n')) {
    if (line.startsWith('>')) {
      if (currentLines.length) blocks.push({ room: currentRoom, lines: currentLines });
      currentRoom = line.slice(1).trim() || 'lobby';
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  if (currentLines.length) blocks.push({ room: currentRoom, lines: currentLines });
  return blocks;
}

/**
 * Parse one protocol line (already stripped of leading '|') into an event.
 * Returns null for lines we intentionally ignore.
 */
function parseLine(room, line) {
  if (!line) return null;
  const parts = line.split('|');
  const type = parts[0];

  if (BATTLE_ONLY.has(type) || type.startsWith('-')) return null;

  switch (type) {
    case 'challstr':
      return { kind: 'challstr', challstr: parts.slice(1).join('|') };

    case 'updateuser': {
      const [, name, named, avatar] = parts;
      return { kind: 'updateuser', name, named: named === '1', avatar };
    }

    case 'init':
      if (parts[1] === 'battle') return null; // never track battle rooms — chat only
      return { kind: 'init', room, roomType: parts[1] };

    case 'deinit':
      return { kind: 'deinit', room };

    case 'title':
      return { kind: 'title', room, title: parts[1] };

    case 'users':
      return { kind: 'users', room, userList: parts[1] ? parts[1].split(',').slice(1) : [] };

    case 'c:': {
      const [, ts, user, ...rest] = parts;
      return { kind: 'chat', room, ts: Number(ts) * 1000, user, message: rest.join('|') };
    }

    case 'c': {
      const [, user, ...rest] = parts;
      return { kind: 'chat', room, ts: Date.now(), user, message: rest.join('|') };
    }

    case 'pm': {
      const [, from, to, ...rest] = parts;
      return { kind: 'pm', from, to, message: rest.join('|') };
    }

    case 'j':
    case 'J':
      return { kind: 'join', room, user: parts[1] };

    case 'l':
    case 'L':
      return { kind: 'leave', room, user: parts[1] };

    case 'n':
    case 'N': {
      const [, user, oldid] = parts;
      return { kind: 'rename', room, user, oldid };
    }

    case 'raw':
      return { kind: 'raw', room, html: parts.slice(1).join('|') };

    case 'html':
      return { kind: 'html', room, html: parts.slice(1).join('|') };

    case 'popup':
      return { kind: 'popup', message: parts.slice(1).join('|') };

    case 'nametaken':
      return { kind: 'nametaken', name: parts[1], message: parts[2] };

    case 'noinit':
      return { kind: 'noinit', room, reason: parts[1], message: parts[2] };

    case 'updatesearch':
    case 'updatechallenges':
    case 'formats':
    case 'queryresponse':
      return null; // battle/team-builder adjacent, not needed for chat

    default:
      return { kind: 'unknown', room, type, raw: line };
  }
}

/**
 * Parse a full raw websocket frame into a list of structured events.
 */
export function parseFrame(raw) {
  const events = [];
  for (const { room, lines } of splitByRoom(raw)) {
    for (const line of lines) {
      if (!line.startsWith('|')) continue;
      const event = parseLine(room, line.slice(1));
      if (event) events.push(event);
    }
  }
  return events;
}

export function stripHtml(html) {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}
