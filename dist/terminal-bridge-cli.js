#!/usr/bin/env node
import { formatAgentMessage, parseAgentMessage, } from './agent-message.js';
import { bookmarkCommand, captureCommand, inferWaitingForInput, makeConfig, normalizeTranscript, loadAgentRegistry, resolveAgentConfig, runCommand, sendKeysCommand, sendTextCommand, setupBridge, statusCommand, tailLogCommand, } from './terminal-bridge.js';
function parseArgs(argv) {
    const [command = 'help', ...args] = argv;
    const opts = {};
    const rest = [];
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (!arg.startsWith('--')) {
            rest.push(arg);
            continue;
        }
        const [rawKey, inline] = arg.slice(2).split('=', 2);
        if (inline !== undefined) {
            opts[rawKey] = inline;
        }
        else if (i + 1 < args.length && !args[i + 1].startsWith('--')) {
            opts[rawKey] = args[i + 1];
            i += 1;
        }
        else {
            opts[rawKey] = true;
        }
    }
    return { command, opts, rest };
}
function stringOpt(opts, key) {
    const value = opts[key];
    return typeof value === 'string' ? value : undefined;
}
function boolOpt(opts, key) {
    const value = opts[key];
    if (typeof value === 'boolean')
        return value;
    if (typeof value === 'string')
        return !['0', 'false', 'no', 'off'].includes(value.toLowerCase());
    return false;
}
function intOpt(opts, key, fallback) {
    const value = stringOpt(opts, key);
    if (!value)
        return fallback;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : fallback;
}
function configFromOpts(opts) {
    return makeConfig({
        host: stringOpt(opts, 'host'),
        tmux: stringOpt(opts, 'tmux'),
        socket: stringOpt(opts, 'socket'),
        target: stringOpt(opts, 'target'),
        logPath: stringOpt(opts, 'log'),
    });
}
function printHelp() {
    console.log(`Agent Terminal Bridge / PTY Recorder

Usage:
  terminal-bridge setup [--host mac-mini] [--socket PATH] [--target channels] [--log PATH] [--history 200000] [--width 180 --height 60]
  terminal-bridge status [--host mac-mini]
  terminal-bridge capture [--lines 300|--all] [--clean] [--json]
  terminal-bridge log [--lines 300] [--clean]
  terminal-bridge send --text "prompt" [--enter]
  terminal-bridge msg format --from jarbas --to dinho --text "prompt" [--expect-ack]
  terminal-bridge msg send --from jarbas --to dinho --text "prompt" [--expect-ack] [--enter] [--registry ~/.atb/agents.json]
  terminal-bridge msg parse --text "⟦AGENT-MSG⟧ ..." [--json]
  terminal-bridge keys Enter|Down|Up|Ctrl-C ...
  terminal-bridge bookmark --label "before brainstorm"

Defaults come from ATB_HOST, ATB_SOCKET, ATB_TARGET, ATB_LOG, ATB_TMUX.
Current defaults target Dinho/Claude Channels on the Mac-mini.`);
}
function exitWith(result, clean = false, json = false) {
    const stdout = clean ? normalizeTranscript(result.stdout) : result.stdout;
    if (json) {
        console.log(JSON.stringify({ command: result.command, status: result.status, stdout, stderr: result.stderr }, null, 2));
    }
    else {
        if (stdout)
            process.stdout.write(stdout.endsWith('\n') ? stdout : `${stdout}\n`);
        if (result.stderr)
            process.stderr.write(result.stderr.endsWith('\n') ? result.stderr : `${result.stderr}\n`);
    }
    process.exit(result.status ?? 1);
}
async function main() {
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
        if (stdout)
            process.stdout.write(stdout.endsWith('\n') ? stdout : `${stdout}\n`);
        if (result.stderr)
            process.stderr.write(result.stderr);
        process.exit(result.status ?? 1);
    }
    if (command === 'log') {
        exitWith(runCommand(tailLogCommand(config, intOpt(opts, 'lines', 200))), clean, json);
    }
    if (command === 'send') {
        const text = stringOpt(opts, 'text') ?? rest.join(' ');
        if (!text)
            throw new Error('send requires --text or positional text');
        exitWith(runCommand(sendTextCommand(config, text, boolOpt(opts, 'enter'))), clean, json);
    }
    if (command === 'msg') {
        const subcommand = rest.shift() ?? 'help';
        if (subcommand === 'help') {
            console.log('Usage: atb msg format|send|parse --from NAME --to NAME --text TEXT [--expect-ack]');
            return;
        }
        if (subcommand === 'parse') {
            const text = stringOpt(opts, 'text') ?? rest.join(' ');
            if (!text)
                throw new Error('msg parse requires --text or positional text');
            const parsed = parseAgentMessage(text);
            if (json) {
                console.log(JSON.stringify(parsed, null, 2));
            }
            else if (parsed) {
                console.log(JSON.stringify(parsed.envelope));
                if (parsed.expired)
                    console.error('warning: message is expired');
            }
            else {
                console.error('no valid ATB agent message found');
                process.exit(1);
            }
            return;
        }
        const from = stringOpt(opts, 'from');
        const to = stringOpt(opts, 'to');
        const text = stringOpt(opts, 'text') ?? rest.join(' ');
        if (!from)
            throw new Error('msg requires --from');
        if (!to)
            throw new Error('msg requires --to');
        if (!text)
            throw new Error('msg requires --text or positional text');
        const envelope = formatAgentMessage({
            from,
            to,
            body: text,
            kind: stringOpt(opts, 'kind'),
            id: stringOpt(opts, 'id'),
            replyTo: stringOpt(opts, 'reply-to'),
            expires: stringOpt(opts, 'expires') ? new Date(stringOpt(opts, 'expires')) : undefined,
            expects: boolOpt(opts, 'expect-ack') ? 'ack' : 'none',
        });
        if (subcommand === 'format') {
            console.log(envelope);
            return;
        }
        if (subcommand === 'send') {
            const transportExplicit = ['host', 'tmux', 'socket', 'target', 'log'].some((key) => opts[key] !== undefined);
            const registry = loadAgentRegistry(stringOpt(opts, 'registry'));
            const sendConfig = transportExplicit ? config : resolveAgentConfig(config, to, registry);
            exitWith(runCommand(sendTextCommand(sendConfig, envelope, boolOpt(opts, 'enter'))), clean, json);
        }
        throw new Error(`unknown msg subcommand: ${subcommand}`);
    }
    if (command === 'agent-message' || command === 'message') {
        const from = stringOpt(opts, 'from');
        const to = stringOpt(opts, 'to');
        const text = stringOpt(opts, 'text') ?? rest.join(' ');
        if (!from)
            throw new Error('agent-message requires --from');
        if (!to)
            throw new Error('agent-message requires --to');
        if (!text)
            throw new Error('agent-message requires --text or positional text');
        const envelope = formatAgentMessage({
            from,
            to,
            body: text,
            kind: stringOpt(opts, 'kind'),
            id: stringOpt(opts, 'id'),
            expects: boolOpt(opts, 'expect-ack') ? 'ack' : 'none',
        });
        exitWith(runCommand(sendTextCommand(config, envelope, boolOpt(opts, 'enter'))), clean, json);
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
//# sourceMappingURL=terminal-bridge-cli.js.map