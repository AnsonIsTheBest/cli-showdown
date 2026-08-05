import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import { parseFrame } from './protocol.js';

const DEFAULT_WS_URL = 'wss://sim3.psim.us/showdown/websocket';
const LOGIN_SERVER = 'https://play.pokemonshowdown.com/action.php';

export class ShowdownConnection extends EventEmitter {
  constructor({ wsUrl = DEFAULT_WS_URL, username = null, password = null } = {}) {
    super();
    this.wsUrl = wsUrl;
    this.username = username;
    this.password = password;
    this.ws = null;
    this.rooms = new Map(); // roomid -> { title, users: Set }
    this.loggedInAs = null;
  }

  connect() {
    this.ws = new WebSocket(this.wsUrl);

    this.ws.on('open', () => this.emit('connected'));

    this.ws.on('message', (data) => {
      const raw = data.toString();
      const events = parseFrame(raw);
      for (const event of events) this._handleEvent(event);
    });

    this.ws.on('close', (code, reason) => {
      this.emit('disconnected', { code, reason: reason.toString() });
    });

    this.ws.on('error', (err) => this.emit('error', err));
  }

  async _handleEvent(event) {
    switch (event.kind) {
      case 'challstr':
        this.lastChallstr = event.challstr;
        this.emit('challstr', event.challstr);
        if (this.username) {
          try {
            await this.login(this.username, this.password, event.challstr);
          } catch (err) {
            this.emit('error', err);
          }
        }
        break;

      case 'updateuser':
        if (event.named) this.loggedInAs = event.name;
        this.emit('updateuser', event);
        break;

      case 'init':
        this.rooms.set(event.room, { title: event.room, users: new Set() });
        this.emit('joinedRoom', event.room);
        break;

      case 'deinit':
        this.rooms.delete(event.room);
        this.emit('leftRoom', event.room);
        break;

      case 'title': {
        const r = this.rooms.get(event.room);
        if (r) r.title = event.title;
        break;
      }

      case 'users': {
        const r = this.rooms.get(event.room);
        if (r) {
          r.users = new Set(event.userList.map((u) => u.replace(/^[+%@*#~&\s]+/, '')));
        }
        break;
      }

      case 'join': {
        const r = this.rooms.get(event.room);
        if (r) r.users.add(event.user.replace(/^[+%@*#~&\s]+/, ''));
        this.emit('userJoin', event);
        break;
      }

      case 'leave': {
        const r = this.rooms.get(event.room);
        if (r) r.users.delete(event.user.replace(/^[+%@*#~&\s]+/, ''));
        this.emit('userLeave', event);
        break;
      }

      case 'noinit':
        this.emit('joinFailed', event);
        break;

      default:
        this.emit(event.kind, event);
    }
  }

  /**
   * Log in via the PS login server, then send /trn to finalize.
   * Handles both registered (password given) and guest (custom name,
   * no password) flows.
   */
  async login(username, password, challstr) {
    let assertion;

    if (password) {
      const body = new URLSearchParams({
        act: 'login',
        name: username,
        pass: password,
        challstr,
      });
      const res = await fetch(LOGIN_SERVER, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      const text = await res.text();
      if (!text.startsWith(']')) {
        throw new Error(`Unexpected login response: ${text.slice(0, 200)}`);
      }
      const data = JSON.parse(text.slice(1));
      if (data.actionsuccess === false || !data.assertion) {
        throw new Error(data.error || 'Login failed: invalid credentials');
      }
      assertion = data.assertion;
    } else {
      const params = new URLSearchParams({
        act: 'getassertion',
        userid: username.toLowerCase().replace(/[^a-z0-9]/g, ''),
        challstr,
      });
      const res = await fetch(`${LOGIN_SERVER}?${params.toString()}`);
      assertion = (await res.text()).trim();
      if (assertion.startsWith(';')) {
        throw new Error('That name requires a password (it is registered).');
      }
    }

    this.send(`|/trn ${username},0,${assertion}`);
  }

  /** Send a raw line to the server, e.g. "|/join lobby" or "lobby|hi". */
  send(line) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Not connected');
    }
    this.ws.send(line);
  }

  joinRoom(roomid) {
    this.send(`|/join ${roomid}`);
  }

  leaveRoom(roomid) {
    this.send(`${roomid}|/leave`);
  }

  sendChat(roomid, message) {
    this.send(`${roomid}|${message}`);
  }

  sendPM(user, message) {
    this.send(`|/pm ${user}, ${message}`);
  }

  close() {
    if (this.ws) this.ws.close();
  }
}
