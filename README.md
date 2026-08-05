# ps-chat-cli

mvp 100% by claude because im lazi

todo(that will prob never be done by myself so more like wishlist):

battling support

better formating

styles switching(like ones that pretend you are actually working or installing sth, with some button that changes to the installing mode where it flushes some install logs to switch out the original mode, kind of like boss key)



everything below done by claude



A dev-console-styled CLI client for Pokemon Showdown — **chat, rooms, and
login only**. No battling and team builder YET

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
