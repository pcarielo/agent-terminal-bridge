import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bookmarkCommand,
  buildTmuxCommand,
  captureCommand,
  defaultLogPath,
  inferWaitingForInput,
  normalizeTranscript,
  sendTextCommand,
  setupCommands,
  shellQuote,
  statusCommand,
  stripAnsi,
  tailLogCommand,
  type TerminalBridgeConfig,
} from '../src/terminal-bridge.ts';

const config: TerminalBridgeConfig = {
  host: 'mac-mini',
  tmux: '/opt/homebrew/bin/tmux',
  socket: '/Users/carielo/.claude/channels.tmux.sock',
  target: 'channels',
  logPath: '/Users/carielo/.claude/channels-logs/channels-20260611.raw.log',
};

test('shellQuote safely quotes single quotes', () => {
  assert.equal(shellQuote("a'b"), `'a'"'"'b'`);
});

test('buildTmuxCommand builds ssh-wrapped tmux command', () => {
  const command = buildTmuxCommand(config, ['capture-pane', '-t', 'channels', '-p']);
  assert.match(command, /^ssh 'mac-mini' /);
  assert.match(command, /channels\.tmux\.sock/);
  assert.match(command, /capture-pane/);
});

test('captureCommand requests whole history when lines is zero', () => {
  const command = captureCommand(config, 0);
  assert.match(command, /capture-pane/);
  assert.match(command, /-S/);
  assert.match(command, /'\-J'/);
});

test('setupCommands sets high history and pipe-pane log', () => {
  const commands = setupCommands(config, 200000, 180, 60).join('\n');
  assert.match(commands, /history-limit/);
  assert.match(commands, /200000/);
  assert.match(commands, /pipe-pane/);
  assert.match(commands, /channels-20260611\.raw\.log/);
});

test('sendTextCommand uses tmux buffer instead of keystroke typing', () => {
  const command = sendTextCommand(config, 'olá\nDinho', true);
  assert.match(command, /set-buffer/);
  assert.match(command, /paste-buffer/);
  assert.match(command, /send-keys/);
  assert.match(command, /Enter/);
});

test('statusCommand includes operational fields', () => {
  const command = statusCommand(config);
  assert.match(command, /history_limit=/);
  assert.match(command, /pane_size=/);
  assert.match(command, /history_size=/);
  assert.match(command, /pane_pipe=/);
  assert.match(command, /pane_current_command=/);
});

test('tailLogCommand and bookmarkCommand target the raw log', () => {
  assert.match(tailLogCommand(config, 42), /tail -n 42/);
  assert.match(bookmarkCommand(config, 'before brainstorm', new Date('2026-06-11T22:00:00Z')), /ATB BOOKMARK 2026-06-11T22:00:00.000Z before brainstorm/);
});

test('stripAnsi and normalizeTranscript clean terminal redraw noise', () => {
  const raw = '\u001b[31mred\u001b[0m   \n\n\nnext   ';
  assert.equal(stripAnsi(raw), 'red   \n\n\nnext   ');
  assert.equal(normalizeTranscript(raw), 'red\n\nnext');
});

test('inferWaitingForInput detects Claude prompt tail', () => {
  assert.equal(inferWaitingForInput('foo\n❯ '), true);
  assert.equal(inferWaitingForInput('still thinking…'), false);
});

test('defaultLogPath uses channels date convention', () => {
  assert.equal(defaultLogPath(new Date('2026-06-11T12:00:00-03:00')), '/Users/carielo/.claude/channels-logs/channels-20260611.raw.log');
});
