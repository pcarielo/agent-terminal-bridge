import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AGENT_MESSAGE_END,
  AGENT_MESSAGE_START,
  formatAgentMessage,
  parseAgentMessage,
} from '../src/agent-message.ts';
import {
  bookmarkCommand,
  buildTmuxCommand,
  captureCommand,
  defaultLogPath,
  inferWaitingForInput,
  normalizeTranscript,
  resolveAgentConfig,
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

test('resolveAgentConfig routes msg send through registry target', () => {
  const resolved = resolveAgentConfig(config, 'jarbas', {
    jarbas: {
      host: undefined,
      tmux: '/usr/bin/tmux',
      socket: '/home/carielo/.jarbas/jarbas.tmux.sock',
      target: 'jarbas',
      logPath: '/home/carielo/.jarbas/jarbas.raw.log',
    },
  });
  assert.equal(resolved.host, undefined);
  assert.equal(resolved.tmux, '/usr/bin/tmux');
  assert.equal(resolved.socket, '/home/carielo/.jarbas/jarbas.tmux.sock');
  assert.equal(resolved.target, 'jarbas');
  assert.equal(resolved.logPath, '/home/carielo/.jarbas/jarbas.raw.log');
});

test('resolveAgentConfig falls back to current config for unknown agents', () => {
  assert.deepEqual(resolveAgentConfig(config, 'unknown', {}), config);
});

test('formatAgentMessage creates a one-line structured inter-agent envelope', () => {
  const message = formatAgentMessage({
    from: 'jarbas',
    to: 'dinho',
    body: 'Oi Kelly\nconfirma ACK',
    expects: 'ack',
    id: 'msg-1',
    kind: 'handoff',
    timestamp: new Date('2026-06-12T23:30:00.000Z'),
  });
  assert.match(message, new RegExp(`^${AGENT_MESSAGE_START} `));
  assert.match(message, new RegExp(`\\n${AGENT_MESSAGE_END}$`));
  assert.match(message, /"from":"jarbas"/);
  assert.match(message, /"to":"dinho"/);
  assert.match(message, /"expects":"ack"/);
  assert.match(message, /"body":"Oi Kelly\\nconfirma ACK"/);
});

test('parseAgentMessage round-trips escaped body and expiration', () => {
  const message = formatAgentMessage({
    from: 'dinho',
    to: 'kelly',
    body: 'aspas "duplas", single quote, sentinel ⟦ and newline\nnext',
    expires: new Date('2026-06-13T00:00:00.000Z'),
    timestamp: new Date('2026-06-12T23:30:00.000Z'),
  });
  const parsed = parseAgentMessage(message, new Date('2026-06-12T23:59:00.000Z'));
  assert.ok(parsed);
  assert.equal(parsed.expired, false);
  assert.equal(parsed.envelope.from, 'dinho');
  assert.equal(parsed.envelope.to, 'kelly');
  assert.equal(parsed.envelope.body, 'aspas "duplas", single quote, sentinel ⟦ and newline\nnext');
});

test('parseAgentMessage returns null for invalid envelopes and flags expired messages', () => {
  assert.equal(parseAgentMessage('not an envelope'), null);
  assert.equal(parseAgentMessage(`${AGENT_MESSAGE_START} {bad json}\n${AGENT_MESSAGE_END}`), null);
  const expired = parseAgentMessage(formatAgentMessage({
    from: 'jarbas',
    to: 'dinho',
    body: 'old',
    expires: new Date('2026-06-12T10:00:00.000Z'),
  }), new Date('2026-06-12T11:00:00.000Z'));
  assert.equal(expired?.expired, true);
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
