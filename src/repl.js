import readline from 'node:readline';
import { ShowdownConnection } from './connection.js';
import * as ui from './ui.js';

export function startRepl({ username, password, room: initialRoom }) {
  const conn = new ShowdownConnection({ username, password });
  let activeRoom = initialRoom || null;
  const joinedRooms = new Set();

  ui.banner();

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const draw = () => rl.setPrompt(ui.prompt(activeRoom, conn.loggedInAs));
  draw();

  // Wraps any async output (incoming chat, join/leave, errors, ...) so it
  // never collides with whatever the user is mid-typing: clear the visual
  // input line, print, then redraw the prompt + the user's in-progress
  // text (readline keeps that in memory regardless of what's on screen).
  function emit(renderFn) {
    readline.clearLine(process.stdout, 0);
    readline.cursorTo(process.stdout, 0);
    renderFn();
    rl.prompt(true);
  }

  conn.on('connected', () => {
    emit(() => ui.system('connected to showdown'));
  });

  conn.on('challstr', () => {
    emit(() => ui.system(username ? `logging in as ${username}...` : 'connected as guest (use /login to sign in)'));
  });

  conn.on('updateuser', (e) => {
    if (e.named) {
      emit(() => {
        ui.system(`logged in as ${e.name}`);
        draw();
      });
      if (initialRoom) conn.joinRoom(initialRoom);
    }
  });

  conn.on('joinedRoom', (r) => {
    joinedRooms.add(r);
    if (!activeRoom) activeRoom = r;
    emit(() => {
      ui.system(`joined room: ${r}`);
      draw();
    });
  });

  conn.on('leftRoom', (r) => {
    joinedRooms.delete(r);
    if (activeRoom === r) activeRoom = [...joinedRooms][0] || null;
    emit(() => {
      ui.system(`left room: ${r}`);
      draw();
    });
  });

  conn.on('joinFailed', (e) => {
    emit(() => ui.errorLine(`could not join ${e.room}: ${e.message || e.reason}`));
  });

  conn.on('chat', (e) => {
    emit(() => ui.chat(e));
  });

  conn.on('pm', (e) => {
    emit(() => ui.pm({ ...e, outgoing: false }));
  });

  conn.on('userJoin', (e) => {
    emit(() => ui.joinLeave('join', e));
  });

  conn.on('userLeave', (e) => {
    emit(() => ui.joinLeave('leave', e));
  });

  conn.on('raw', (e) => {
    emit(() => ui.raw(e));
  });

  conn.on('html', (e) => {
    emit(() => ui.raw(e));
  });

  conn.on('popup', (e) => {
    emit(() => ui.system(`popup: ${e.message}`));
  });

  conn.on('nametaken', (e) => {
    emit(() => ui.errorLine(`name taken / login rejected: ${e.message}`));
  });

  conn.on('error', (err) => {
    emit(() => ui.errorLine(err.message || String(err)));
  });

  conn.on('disconnected', ({ code }) => {
    emit(() => ui.system(`disconnected (code ${code})`));
    rl.close();
  });

  rl.on('line', (input) => {
    handleLine(input.trim());
    rl.prompt();
  });

  rl.on('close', () => {
    console.log('\nbye.');
    process.exit(0);
  });

  function handleLine(input) {
    if (!input) return;

    if (!input.startsWith('/')) {
      if (!activeRoom) {
        ui.errorLine('no active room — /join a room first');
        return;
      }
      conn.sendChat(activeRoom, input);
      return;
    }

    const [cmd, ...rest] = input.slice(1).split(' ');
    const argstr = rest.join(' ');

    try {
      dispatch(cmd.toLowerCase(), rest, argstr);
    } catch (err) {
      ui.errorLine(err.message || String(err));
    }
  }

  function dispatch(cmd, rest, argstr) {
    switch (cmd) {
      case 'help':
        ui.help();
        break;

      case 'login': {
        const [user, ...passParts] = rest;
        if (!user) {
          ui.errorLine('usage: /login <user> [pass]');
          break;
        }
        if (!conn.lastChallstr) {
          ui.errorLine('no challstr yet — try again in a moment');
          break;
        }
        const pass = passParts.join(' ') || null;
        conn.username = user;
        conn.password = pass;
        ui.system(`logging in as ${user}...`);
        conn.login(user, pass, conn.lastChallstr).catch((err) => ui.errorLine(err.message));
        break;
      }

      case 'join':
        if (!argstr) {
          ui.errorLine('usage: /join <room>');
          break;
        }
        conn.joinRoom(argstr.trim());
        break;

      case 'leave': {
        const r = argstr.trim() || activeRoom;
        if (!r) {
          ui.errorLine('no room specified and no active room');
          break;
        }
        conn.leaveRoom(r);
        break;
      }

      case 'room':
        if (!argstr) {
          ui.errorLine('usage: /room <room>');
          break;
        }
        if (!joinedRooms.has(argstr.trim())) {
          ui.errorLine(`not in room "${argstr.trim()}" — /join it first`);
          break;
        }
        activeRoom = argstr.trim();
        draw();
        ui.system(`active room -> ${activeRoom}`);
        break;

      case 'rooms':
        ui.system(joinedRooms.size ? `joined rooms: ${[...joinedRooms].join(', ')}` : 'no rooms joined');
        break;

      case 'users': {
        const r = argstr.trim() || activeRoom;
        const roomData = conn.rooms.get(r);
        if (!roomData) {
          ui.errorLine(`not in room "${r}"`);
          break;
        }
        ui.system(`users in ${r} (${roomData.users.size}): ${[...roomData.users].slice(0, 40).join(', ')}`);
        break;
      }

      case 'msg':
      case 'pm': {
        const [user, ...msgParts] = rest;
        if (!user || !msgParts.length) {
          ui.errorLine('usage: /msg <user> <text>');
          break;
        }
        const message = msgParts.join(' ');
        conn.sendPM(user, message);
        ui.pm({ to: user, message, outgoing: true });
        break;
      }

      case 'raw':
        if (!argstr) {
          ui.errorLine('usage: /raw <text>');
          break;
        }
        conn.send(argstr);
        break;

      case 'quit':
      case 'exit':
        conn.close();
        rl.close();
        break;

      default: {
        // Not a client-level command — forward it as a real PS slash
        // command to the active room, same as typing it in the official
        // client (e.g. /me, /roomvoice, /modnote, /avatar, ...).
        if (!activeRoom) {
          ui.errorLine(`unknown client command: /${cmd} — and no active room to forward it to (try /help or /raw)`);
          break;
        }
        conn.sendChat(activeRoom, `/${cmd}${argstr ? ' ' + argstr : ''}`);
      }
    }
  }

  conn.connect();
  return { conn, rl };
}
