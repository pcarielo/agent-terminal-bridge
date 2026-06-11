# Agent Terminal Bridge

## Project

Agent Terminal Bridge (ATB) is a CLI for supervising terminal-native AI agents running inside tmux.

Use it when another agent or automation layer needs to observe/control Claude Code, Codex, OpenCode, or another PTY/TUI process without relying only on a visible terminal viewport.

## Key commands

```bash
npm install
npm run build
npm test
```

For local development, use:

```bash
node dist/terminal-bridge-cli.js --help
node dist/terminal-bridge-cli.js capture --clean --json
```

## Safety

- Logs may include secrets. Do not ingest raw logs into memory/search without scrub.
- `send` and `keys` can control a live terminal. Prefer read-only commands unless explicitly operating the target.
- Never print credentials in examples, tests, logs, or docs.

## Architecture notes

- `src/terminal-bridge.ts` should remain mostly pure/testable command builders and transcript utilities.
- `src/terminal-bridge-cli.ts` is the CLI wrapper.
- Tests should avoid requiring a real tmux server or SSH host.
- Future v2 should add tmux control mode, event store JSONL, headless xterm parsing, asciinema cast output, and input audit logging.
