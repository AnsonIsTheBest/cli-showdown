import chalk from 'chalk';
import { renderHtml } from './htmlRender.js';

const RANK_COLORS = {
  '~': chalk.redBright,
  '&': chalk.red,
  '#': chalk.yellow,
  '@': chalk.green,
  '%': chalk.cyan,
  '*': chalk.blue,
  '+': chalk.gray,
};

function ts(t = Date.now()) {
  const d = new Date(t);
  return chalk.dim(
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
      d.getSeconds(),
    ).padStart(2, '0')}`,
  );
}

function tag(label, color = chalk.magenta) {
  return color(`[${label}]`);
}

function formatUser(user) {
  const rank = user[0];
  const color = RANK_COLORS[rank] || chalk.white;
  if (RANK_COLORS[rank]) {
    return color.bold(rank) + chalk.bold(user.slice(1));
  }
  return chalk.bold(user);
}

export function line(text) {
  console.log(text);
}

export function system(msg) {
  console.log(`${ts()} ${tag('sys', chalk.gray)} ${chalk.gray(msg)}`);
}

export function errorLine(msg) {
  console.log(`${ts()} ${tag('err', chalk.red)} ${chalk.red(msg)}`);
}

export function chat({ room, user, message, ts: t }) {
  console.log(`${ts(t)} ${tag('#' + room, chalk.cyan)} ${formatUser(user)}${chalk.dim(':')} ${message}`);
}

export function pm({ from, to, message, outgoing }) {
  const label = outgoing ? `-> ${to}` : `<- ${from}`;
  console.log(`${ts()} ${tag('pm', chalk.yellow)} ${chalk.bold(label)}${chalk.dim(':')} ${message}`);
}

export function joinLeave(kind, { room, user }) {
  const verb = kind === 'join' ? '+joined' : '-left';
  const color = kind === 'join' ? chalk.green : chalk.red;
  console.log(`${ts()} ${tag('#' + room, chalk.cyan)} ${color(verb)} ${formatUser(user)}`);
}

export function raw({ room, html }) {
  const lines = renderHtml(html);
  if (!lines.length) return;
  console.log(`${ts()} ${tag('#' + room, chalk.cyan)}`);
  for (const l of lines) console.log('  ' + l);
}

export function banner() {
  console.log(chalk.bold.green('┌──────────────────────────────────────────┐'));
  console.log(chalk.bold.green('│') + chalk.bold.white('  ps-chat-cli  —  showdown chat, dev-style ') + chalk.bold.green('│'));
  console.log(chalk.bold.green('└──────────────────────────────────────────┘'));
  console.log(chalk.dim('type /help for commands\n'));
}

export function help() {
  const rows = [
    ['/login <user> [pass]', 'log in (omit pass for guest name)'],
    ['/join <room>', 'join a chat room'],
    ['/leave [room]', 'leave a room (default: active)'],
    ['/room <room>', 'switch active room for typing'],
    ['/rooms', 'list joined rooms'],
    ['/users [room]', 'list users in a room'],
    ['/msg <user> <text>', 'send a private message'],
    ['/raw <text>', 'send a raw protocol/PS command'],
    ['/help', 'show this message'],
    ['/quit', 'disconnect and exit'],
    ['<text>', 'send chat to the active room'],
  ];
  console.log(chalk.bold('\ncommands:'));
  for (const [cmd, desc] of rows) {
    console.log(`  ${chalk.cyan(cmd.padEnd(22))} ${chalk.dim(desc)}`);
  }
  console.log('');
}

export function prompt(activeRoom, loggedInAs) {
  const user = loggedInAs ? chalk.green(loggedInAs) : chalk.gray('guest');
  const room = activeRoom ? chalk.cyan(activeRoom) : chalk.gray('none');
  return `${chalk.dim('dev@showdown')}:${room} (${user})${chalk.bold('$')} `;
}
