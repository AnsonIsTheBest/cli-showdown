#!/usr/bin/env node
import { startRepl } from '../src/repl.js';

function parseArgs(argv) {
  const args = { username: null, password: null, room: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--name' || a === '-n') args.username = argv[++i];
    else if (a === '--pass' || a === '-p') args.password = argv[++i];
    else if (a === '--room' || a === '-r') args.room = argv[++i];
    else if (a === '--help' || a === '-h') {
      printHelp();
      process.exit(0);
    }
  }
  return args;
}

function printHelp() {
  console.log(`
ps-chat-cli — Pokemon Showdown chat client (chat/rooms/login only)

Usage:
  ps-chat [--name USER] [--pass PASS] [--room ROOMID]

Options:
  -n, --name  <user>   Username to log in as (omit --pass for a guest name)
  -p, --pass  <pass>   Password for a registered account
  -r, --room  <room>   Room to auto-join once logged in (e.g. lobby)
  -h, --help            Show this help

You can also /login, /join, etc. once the client is running — see /help.
`);
}

const args = parseArgs(process.argv.slice(2));
startRepl(args);
