#!/usr/bin/env node
import {
  bookmarkCommand,
  captureCommand,
  inferWaitingForInput,
  makeConfig,
  normalizeTranscript,
  runCommand,
  sendKeysCommand,
  sendTextCommand,
  setupBridge,
  statusCommand,
  tailLogCommand,
  type TerminalBridgeConfig,
} from './terminal-bridge.js';

interface ParsedArgs {
  command: string;
  opts: Record<string, string | boolean>;
  rest: string[];
}

function parseArgs(argv: string[]): ParsedArgs {
  const [command = 'help', ...args] = argv;
  const opts: Record<string, string | boolean> = {};
  const rest: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!arg.startsWith('--')) {
      rest.push(arg);
      continue;
    }
    const [rawKey, inline] = arg.slice(2).split('=', 2);
    if (inline !== undefined) {
      opts[rawKey] = inline;
    } else if (i + 1 < args.length && !args[i + 1].startsWith('--')) {
      opts[rawKey] = args[i + 1];
      i += 1;
    } else {
      opts[rawKey] = true;
    }
  }
  return { command, opts, rest };
}

function stringOpt(opts: Record<string, string | boolean>, key: string): string | undefined {
  const value = opts[key];
  return typeof value === 'string' ? value : undefined;
}

function boolOpt(opts: Record<string, string | boolean>, key: string): boolean {
  const value = opts[key];
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return !['0', 'false', 'no', 'off'].includes(value.toLowerCase());
  return false;
}

function intOpt(opts: Record<string, string | boolean>, key: string, fallback: number): number {
  const value = stringOpt(opts, key);
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function configFromOpts(opts: Record<string, string | boolean>): TerminalBridgeConfig {
  return makeConfig({
    host: stringOpt(opts, 'host'),
    tmux: stringOpt(opts, 'tmux'),
    socket: stringOpt(opts, 'socket'),
    target: stringOpt(opts, 'target'),
    logPath: stringOpt(opts, 'log'),
  });
}

function printHelp(): void {
  console.log(`Agent Terminal Bridge / PTY Recorder

Usage:
  terminal-bridge setup [--host mac-mini] [--socket PATH] [--target channels] [--log PATH] [--history 200000] [--width 180 --height 60]
  terminal-bridge status [--host mac-mini]
  terminal-bridge capture [--lines 300|--all] [--clean] [--json]
  terminal-bridge log [--lines 300] [--clean]
  terminal-bridge send --text "prompt" [--enter]
  terminal-bridge keys Enter|Down|Up|Ctrl-C ...
  terminal-bridge bookmark --label "before brainstorm"

Defaults come from ATB_HOST, ATB_SOCKET, ATB_TARGET, ATB_LOG, ATB_TMUX.
Current defaults target Dinho/Claude Channels on the Mac-mini.`);
}

function exitWith(result: ReturnType<typeof runCommand>, clean = false, json = false): never {
  const stdout = clean ? normalizeTranscript(result.stdout) : result.stdout;
  if (json) {
    console.log(JSON.stringify({ command: result.command, status: result.status, stdout, stderr: result.stderr }, null, 2));
  } else {
    if (stdout) process.stdout.write(stdout.endsWith('\n') ? stdout : `${stdout}\n`);
    if (result.stderr) process.stderr.write(result.stderr.endsWith('\n') ? result.stderr : `${result.stderr}\n`);
  }
  process.exit(result.status ?? 1);
}

async function main(): Promise<void> {
  const { command, opts, rest } = parseArgs(process.argv.slice(2));
  const config = configFromOpts(opts);
  const clean = boolOpt(opts, 'clean');
  const json = boolOpt(opts, 'json');

  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  if (command === 'setup') {
    const result = setupBridge(config, intOpt(opts, 'history', 200000), intOpt(opts, 'width', 0) || undefined, intOpt(opts, 'height', 0) || undefined);
    exitWith(result, clean, json);
  }

  if (command === 'status') {
    exitWith(runCommand(statusCommand(config)), clean, json);
  }

  if (command === 'capture') {
    const lines = boolOpt(opts, 'all') ? 0 : intOpt(opts, 'lines', 200);
    const result = runCommand(captureCommand(config, lines));
    const stdout = clean ? normalizeTranscript(result.stdout) : result.stdout;
    if (json) {
      console.log(JSON.stringify({ command: result.command, status: result.status, waiting: inferWaitingForInput(result.stdout), stdout, stderr: result.stderr }, null, 2));
      process.exit(result.status ?? 1);
    }
    if (stdout) process.stdout.write(stdout.endsWith('\n') ? stdout : `${stdout}\n`);
    if (result.stderr) process.stderr.write(result.stderr);
    process.exit(result.status ?? 1);
  }

  if (command === 'log') {
    exitWith(runCommand(tailLogCommand(config, intOpt(opts, 'lines', 200))), clean, json);
  }

  if (command === 'send') {
    const text = stringOpt(opts, 'text') ?? rest.join(' ');
    if (!text) throw new Error('send requires --text or positional text');
    exitWith(runCommand(sendTextCommand(config, text, boolOpt(opts, 'enter'))), clean, json);
  }

  if (command === 'keys') {
    exitWith(runCommand(sendKeysCommand(config, rest)), clean, json);
  }

  if (command === 'bookmark') {
    const label = (stringOpt(opts, 'label') ?? rest.join(' ')) || 'manual';
    exitWith(runCommand(bookmarkCommand(config, label)), clean, json);
  }

  throw new Error(`unknown command: ${command}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
