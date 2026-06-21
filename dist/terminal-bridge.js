import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
export function shellQuote(value) {
    return `'${value.replace(/'/g, `'"'"'`)}'`;
}
export function stripAnsi(input) {
    return input
        .replace(/\x1B\][^\x07]*(?:\x07|\x1B\\)/g, '')
        .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')
        .replace(/\x1B[()][A-Za-z0-9]/g, '');
}
export function normalizeTranscript(input) {
    return stripAnsi(input)
        .split(/\r?\n/)
        .map((line) => line.replace(/[\t ]+$/g, ''))
        .filter((line, index, lines) => !(line === '' && lines[index - 1] === ''))
        .join('\n')
        .trimEnd();
}
export function defaultLogPath(date = new Date()) {
    const yyyy = String(date.getFullYear());
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `/Users/carielo/.claude/channels-logs/channels-${yyyy}${mm}${dd}.raw.log`;
}
export function makeConfig(overrides = {}) {
    return {
        host: overrides.host ?? process.env.ATB_HOST,
        tmux: overrides.tmux ?? process.env.ATB_TMUX ?? '/opt/homebrew/bin/tmux',
        socket: overrides.socket ?? process.env.ATB_SOCKET ?? '/Users/carielo/.claude/channels.tmux.sock',
        target: overrides.target ?? process.env.ATB_TARGET ?? 'channels',
        logPath: overrides.logPath ?? process.env.ATB_LOG ?? defaultLogPath(),
    };
}
export function defaultRegistryPath() {
    return process.env.ATB_REGISTRY ?? `${homedir()}/.atb/agents.json`;
}
export function loadAgentRegistry(path = defaultRegistryPath()) {
    if (!existsSync(path))
        return {};
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`ATB registry must be a JSON object: ${path}`);
    }
    return parsed;
}
export function resolveAgentConfig(config, agentName, registry = loadAgentRegistry()) {
    const entry = registry[agentName];
    if (!entry)
        return config;
    return {
        ...config,
        ...entry,
        target: entry.target ?? config.target,
    };
}
function tmuxPrefix(config) {
    const tmux = shellQuote(config.tmux ?? 'tmux');
    return config.socket ? `${tmux} -S ${shellQuote(config.socket)}` : tmux;
}
export function buildTmuxCommand(config, tmuxArgs) {
    const args = tmuxArgs.map(shellQuote).join(' ');
    const local = `${tmuxPrefix(config)} ${args}`;
    if (!config.host)
        return local;
    return `ssh ${shellQuote(config.host)} ${shellQuote(`bash -lc ${shellQuote(local)}`)}`;
}
export function runCommand(command) {
    const result = spawnSync('bash', ['-lc', command], { encoding: 'utf8' });
    return {
        command,
        stdout: result.stdout ?? '',
        stderr: result.stderr ?? '',
        status: result.status,
    };
}
export function setupCommands(config, historyLimit = 200000, width, height) {
    if (!config.logPath)
        throw new Error('logPath is required for setup');
    const logDir = config.logPath.replace(/\/[^/]*$/, '');
    const commands = [
        `mkdir -p ${shellQuote(logDir)}`,
        buildTmuxCommand(config, ['set-option', '-g', 'history-limit', String(historyLimit)]),
    ];
    if (width && height) {
        commands.push(`${buildTmuxCommand(config, ['resize-pane', '-t', config.target, '-x', String(width), '-y', String(height)])} >/dev/null 2>&1 || true`);
    }
    commands.push(buildTmuxCommand(config, ['pipe-pane', '-o', '-t', config.target, `cat >> ${config.logPath}`]));
    return commands;
}
export function setupBridge(config, historyLimit = 200000, width, height) {
    const command = setupCommands(config, historyLimit, width, height).join(' && ');
    return runCommand(command);
}
export function statusCommand(config) {
    const fields = [
        ['history_limit', `${tmuxPrefix(config)} show-options -gqv history-limit`],
        ['pane_size', `${tmuxPrefix(config)} display-message -p -t ${shellQuote(config.target)} '#{pane_width}x#{pane_height}'`],
        ['history_size', `${tmuxPrefix(config)} display-message -p -t ${shellQuote(config.target)} '#{history_size}'`],
        ['pane_pipe', `${tmuxPrefix(config)} display-message -p -t ${shellQuote(config.target)} '#{pane_pipe}'`],
        ['pane_current_command', `${tmuxPrefix(config)} display-message -p -t ${shellQuote(config.target)} '#{pane_current_command}'`],
    ];
    const body = fields.map(([name, command]) => `printf ${shellQuote(`${name}=`)}; ${command};`).join(' ');
    const withLog = config.logPath ? `${body} printf ${shellQuote('log_path=')}; printf '%s\n' ${shellQuote(config.logPath)}; ls -lh ${shellQuote(config.logPath)} 2>/dev/null || true;` : body;
    if (!config.host)
        return withLog;
    return `ssh ${shellQuote(config.host)} ${shellQuote(`bash -lc ${shellQuote(withLog)}`)}`;
}
export function captureCommand(config, lines = 200, joinWrapped = true) {
    const start = lines <= 0 ? '-' : `-${lines}`;
    const args = ['capture-pane', '-t', config.target, '-p', '-S', start, '-E', '-'];
    if (joinWrapped)
        args.push('-J');
    return buildTmuxCommand(config, args);
}
export function tailLogCommand(config, lines = 200) {
    if (!config.logPath)
        throw new Error('logPath is required for log tail');
    const local = `tail -n ${Number(lines) || 200} ${shellQuote(config.logPath)}`;
    if (!config.host)
        return local;
    return `ssh ${shellQuote(config.host)} ${shellQuote(`bash -lc ${shellQuote(local)}`)}`;
}
export function sendTextCommand(config, text, enter = false) {
    const paste = `${buildTmuxCommand(config, ['set-buffer', text])} && ${buildTmuxCommand(config, ['paste-buffer', '-t', config.target])}`;
    return enter ? `${paste} && ${buildTmuxCommand(config, ['send-keys', '-t', config.target, 'Enter'])}` : paste;
}
export function sendKeysCommand(config, keys) {
    if (!keys.length)
        throw new Error('at least one key is required');
    return buildTmuxCommand(config, ['send-keys', '-t', config.target, ...keys]);
}
export function bookmarkCommand(config, label, now = new Date()) {
    if (!config.logPath)
        throw new Error('logPath is required for bookmarks');
    const marker = `\n===== ATB BOOKMARK ${now.toISOString()} ${label} =====\n`;
    const local = `mkdir -p ${shellQuote(config.logPath.replace(/\/[^/]*$/, ''))} && printf ${shellQuote(marker)} >> ${shellQuote(config.logPath)}`;
    if (!config.host)
        return local;
    return `ssh ${shellQuote(config.host)} ${shellQuote(`bash -lc ${shellQuote(local)}`)}`;
}
export function inferWaitingForInput(capture) {
    const clean = normalizeTranscript(capture);
    const tail = clean.split('\n').slice(-8).join('\n');
    return /(?:^|\n)❯\s*$/.test(tail) || /Remote Control active/.test(tail) || /for agents/.test(tail);
}
//# sourceMappingURL=terminal-bridge.js.map