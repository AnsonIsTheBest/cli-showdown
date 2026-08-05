# ps-chat-cli

A dev-console-styled CLI client for Pokemon Showdown — **chat, rooms, and
login only**. No battling, no team builder, on purpose.

Connects directly to the official server (`wss://sim3.psim.us/showdown/websocket`)
over WebSocket, using the same login handshake as the real client
(`|challstr|` → POST to `play.pokemonshowdown.com/action.php` → `/trn`).

## Setup

```bash
npm install
```

## Run

```bash
# Guest, joins lobby by default room omitted (just /join manually)
node bin/ps-chat.js

# Guest with a custom name
node bin/ps-chat.js --name MyCoolName

# Registered account, auto-joins a room after login
node bin/ps-chat.js --name MyUsername --pass MyPassword --room lobby
```

Or link it as a global command:

```bash
npm link
ps-chat --name MyUsername --pass MyPassword --room lobby
```

## Commands (once running)

```
/login <user> [pass]   log in (omit pass for a guest name)
/join <room>            join a chat room
/leave [room]           leave a room (default: active)
/room <room>             switch which room your typed text goes to
/rooms                   list joined rooms
/users [room]            list users in a room
/msg <user> <text>      send a private message
/raw <text>              send a raw protocol/PS command (e.g. /raw /me waves)
/help                    show commands
/quit                    disconnect and exit
<text>                   (no leading /) sends chat to the active room
```

Anything you type starting with `/` that isn't one of the client-level
commands above (`/help`, `/join`, etc.) can be sent straight to the server
via `/raw`, e.g. `/raw /me waves` sends the real PS `/me` command.

## Design notes

- **Chat-only by design.** The protocol parser (`src/protocol.js`) drops
  every battle-only message type (`|request|`, `|turn|`, `|move|`, damage/
  status messages, etc.) and never tracks a room whose `|init|` says
  `battle`. Even if someone challenges your account to a battle, the
  client won't render or track it.
- **Files:**
  - `src/protocol.js` — raw text → structured event parser
  - `src/connection.js` — WebSocket + login handshake, room/user state
  - `src/ui.js` — terminal rendering (the "dev console" look)
  - `src/repl.js` — readline REPL wiring commands to the connection
  - `bin/ps-chat.js` — CLI entrypoint / arg parsing
- **No battling/teambuilder code exists at all** — not stubbed, not
  hidden behind a flag. Extending this to battles would need a fair
  amount of new protocol handling (`|request|` JSON, choice validation,
  etc.) that's deliberately out of scope here.

## A note on testing

I couldn't verify live connectivity from the sandbox this was built in —
its network egress allowlist doesn't include `psim.us` / `pokemonshowdown.com`.
The protocol parser is unit-tested against real sample frames (including a
guard test that battle frames produce zero events), but you'll want to run
`node bin/ps-chat.js` yourself the first time to confirm the live login/join/chat
flow end-to-end. If something in the login handshake breaks against the real
server, the most likely culprit is the login response shape — ping me with
the raw error and I can adjust `connection.js`'s `login()` method.
