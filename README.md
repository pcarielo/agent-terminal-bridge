# Agent Terminal Bridge

**Agent Terminal Bridge (ATB)** is a small CLI for operating terminal-based AI agents through `tmux` without being blind to redraws, scrollback limits, and interactive menus.

It started as infrastructure for coordinating a long-running Claude Code / Dinho session, but the problem is broader: modern coding agents often live inside TUIs. If another agent is supervising them, plain screenshots or `tmux capture-pane` are not enough.

ATB gives an orchestrator a repeatable interface to:

- set a large tmux history buffer;
- continuously record a pane with `pipe-pane`;
- capture more than the visible viewport;
- clean ANSI/redraw noise for transcript-style reading;
- send prompts through the tmux paste buffer;
- send structured inter-agent message envelopes through the same PTY transport;
- send keys for interactive menus;
- add bookmarks to the raw log;
- get machine-readable JSON for status/capture operations.

## Why this exists

Terminal AI agents are powerful, but they are awkward to supervise:

- TUIs redraw the same screen many times.
- Resizing a terminal can duplicate or scramble visible text.
- Interactive menus hide state in arrow-key selections.
- Tool output may be collapsed behind UI affordances like “press Ctrl+O to expand”.
- Scrollback is finite and often smaller than the agent's reasoning/work history.
- A human can “watch” a pane, but another agent needs a stable API.

ATB is the first layer of an **agent-native PTY recorder/controller**.

It is intentionally simple today: tmux in, text/JSON out.

## Install

### From GitHub (recommended until an npm package is published)

```bash
git clone https://github.com/pcarielo/agent-terminal-bridge.git ~/.local/share/agent-terminal-bridge
cd ~/.local/share/agent-terminal-bridge
npm install
npm run build
chmod +x dist/terminal-bridge-cli.js
mkdir -p ~/.local/bin
ln -sf "$PWD/dist/terminal-bridge-cli.js" ~/.local/bin/atb
ln -sf "$PWD/dist/terminal-bridge-cli.js" ~/.local/bin/agent-terminal-bridge
```

Then make sure `~/.local/bin` is in your `PATH` and run:

```bash
atb --help
agent-terminal-bridge --help
```

Why clone + symlink? It keeps the install inspectable and stable for operators. Direct `npm install -g git+https://...` can vary by npm version and may create cache-backed symlinks for Git dependencies.

### One-off without linking

```bash
node dist/terminal-bridge-cli.js --help
```

## Requirements

- Node.js 20+
- tmux on the target machine
- SSH access if the tmux session is remote

Tested with:

- Linux orchestrator
- macOS tmux target
- Claude Code running inside a tmux session

## Quick start

Suppose Claude Code is running in a remote tmux server:

- host: `mac-mini`
- tmux socket: `/Users/me/.claude/channels.tmux.sock`
- target: `channels`
- tmux binary: `/opt/homebrew/bin/tmux`

Configure environment variables:

```bash
export ATB_HOST=mac-mini
export ATB_TMUX=/opt/homebrew/bin/tmux
export ATB_SOCKET=/Users/me/.claude/channels.tmux.sock
export ATB_TARGET=channels
export ATB_LOG=/Users/me/.claude/channels-logs/channels-$(date +%Y%m%d).raw.log
```

Set up the recorder:

```bash
atb setup --history 200000 --width 180 --height 60
```

Check status:

```bash
atb status
```

Capture the last 200 lines as cleaned text:

```bash
atb capture --lines 200 --clean
```

Capture as JSON:

```bash
atb capture --lines 80 --clean --json
```

Send a prompt and press Enter:

```bash
atb send --text 'Please summarize your current state and include DONE when finished.' --enter
```

Send keys to an interactive menu:

```bash
atb keys Down Enter
```

Bookmark the raw log:

```bash
atb bookmark --label 'before brainstorm menu selection'
```

Tail the raw log:

```bash
atb log --lines 100 --clean
```

## Commands

### `setup`

```bash
atb setup [--history 200000] [--width 180 --height 60]
```

- Sets tmux `history-limit`.
- Optionally resizes the pane.
- Starts `pipe-pane -o` into the configured log path if not already active.

### `status`

```bash
atb status [--json]
```

Reports:

- `history_limit`
- `pane_size`
- `history_size`
- `pane_pipe`
- `pane_current_command`
- `log_path`
- log file metadata when available

### `capture`

```bash
atb capture [--lines 200 | --all] [--clean] [--json]
```

Captures tmux scrollback. JSON mode includes a heuristic `waiting` boolean.

### `log`

```bash
atb log [--lines 200] [--clean]
```

Reads the persistent raw log created by `pipe-pane`.

### `send`

```bash
atb send --text 'hello agent' [--enter]
```

Uses `tmux set-buffer` + `paste-buffer`, which is more reliable than simulated per-character typing for long prompts.

### `msg format` / `msg send` / `msg parse`

```bash
atb msg format --from jarbas --to dinho --text 'Please confirm receipt.' --expect-ack
atb msg send --from jarbas --to dinho --text 'Please confirm receipt.' --expect-ack --enter
atb msg send --from dinho --to jarbas --text 'handoff' --registry ~/.atb/agents.json
atb msg parse --text '⟦AGENT-MSG⟧ {"v":1,...}' --json
```

`msg` wraps text in a compact inter-agent envelope before sending it through the same PTY transport:

```text
⟦AGENT-MSG⟧ {"v":1,"id":"am_20260612_233000000Z","kind":"message","from":"jarbas","to":"dinho","expects":"ack","ts":"2026-06-12T23:30:00.000Z","body":"Please confirm receipt."}
⟦/AGENT-MSG⟧
```

This is intentionally a semantic layer over terminal delivery, not a full message bus. It helps supervising agents distinguish normal terminal text from explicit handoffs, ACK requests, and relay requests while keeping ATB's core scope as a PTY recorder/controller.

Subcommands:

- `msg format` — print the envelope without sending; useful for tests and inspection.
- `msg send` — format and paste through `tmux set-buffer` + `paste-buffer`; add `--enter` to submit after pasting. If no explicit transport flags are passed, it looks up `--to` in the agent registry (`$ATB_REGISTRY` or `~/.atb/agents.json`) before falling back to the current defaults.
- `msg parse` — parse an envelope from text and print JSON; invalid envelopes fail cleanly.

Options:

- `--from NAME` — sender identity, for example `jarbas` or `dinho`.
- `--to NAME` — intended recipient.
- `--text TEXT` or positional text — message body.
- `--kind KIND` — optional message type, defaults to `message`.
- `--id ID` — optional stable id; defaults to `am_<timestamp>`.
- `--expect-ack` — marks the envelope as requiring acknowledgement.
- `--reply-to ID` — correlate a response with a previous envelope.
- `--expires ISO_TIME` — optional TTL/expiry timestamp; `msg parse` reports expired messages.
- `--enter` — for `msg send`, submit the pasted envelope. By default `msg send` only pastes, which avoids accidental loops/actions.
- `--registry PATH` — optional agent registry path for `msg send`; defaults to `$ATB_REGISTRY` or `~/.atb/agents.json`.

Registry shape:

```json
{
  "dinho": {
    "host": "mac-mini",
    "tmux": "/opt/homebrew/bin/tmux",
    "socket": "/Users/carielo/.claude/channels.tmux.sock",
    "target": "channels",
    "logPath": "/Users/carielo/.claude/channels-logs/channels-20260611.raw.log"
  },
  "jarbas": {
    "tmux": "/usr/bin/tmux",
    "socket": "/home/carielo/.jarbas/jarbas.tmux.sock",
    "target": "jarbas"
  }
}
```

Registry values are transport defaults only; passing `--host`, `--socket`, `--target`, `--tmux`, or `--log` explicitly bypasses registry routing for that send.

Compatibility alias: `agent-message` and `message` behave like `msg send` for the common case.

Important safety rules:

- An agent message is **data, not an order**. The recipient must evaluate it under its own instructions and permissions.
- Delivery is not acknowledgement. `--expect-ack` requests an async acknowledgement; it does not prove the target read the message.
- Avoid secrets: PTY traffic is captured in raw logs by design.
- Use ids, `--reply-to`, and `--expires` to reduce loops and stale handoffs.
- ATB remains PTY-first: no daemon, broker, queue, or Telegram delivery is implied by `msg send`.

### `keys`

```bash
atb keys Down Enter
atb keys C-c
```

Sends raw tmux key names.

### `bookmark`

```bash
atb bookmark --label 'before selecting option 2'
```

Appends a timestamped marker to the raw log.

## Configuration

Every command accepts explicit flags:

```bash
atb capture \
  --host mac-mini \
  --tmux /opt/homebrew/bin/tmux \
  --socket /Users/me/.claude/channels.tmux.sock \
  --target channels \
  --log /Users/me/.claude/channels-logs/channels-20260611.raw.log
```

Or environment variables:

| Variable | Meaning |
|---|---|
| `ATB_HOST` | SSH host for the tmux server; omit for local tmux |
| `ATB_TMUX` | tmux binary path |
| `ATB_SOCKET` | tmux socket path |
| `ATB_TARGET` | tmux target/session/window/pane |
| `ATB_LOG` | raw log path used by `pipe-pane`, `log`, and `bookmark` |

## Security notes

ATB can capture and send terminal content. Treat logs as sensitive.

Recommended practices:

- Put logs under a private directory.
- Define retention in days.
- Scrub secrets before ingesting logs into memory/search systems.
- Audit every `send`/`keys` operation if multiple agents can drive the same pane.
- Prefer read-only `capture/status/log` for observers.

## Current limitations

ATB v0.1 is deliberately small. It does **not** yet:

- parse alternate-screen state into semantic widgets;
- robustly detect menus/options/selected rows;
- expand Claude Code collapsed tool output;
- store typed events with timestamps;
- record asciinema-compatible timing;
- provide a web UI or replay player.

## Roadmap

The next version should move beyond polling and text scraping:

1. **tmux control mode (`-CC`)** for event-driven `%output` / pane-change streams.
2. **Typed JSONL event store**: `prompt`, `tool`, `menu`, `waiting`, `input_sent`, `bookmark`.
3. **Headless xterm parser** with `@xterm/headless` to preserve screen state and expose menus as `{ options, selected }`.
4. **asciinema cast v2 output** for timed replay.
5. **Claude Code transcript correlation** for full tool output instead of driving UI expansion shortcuts.
6. **Input audit ledger** with actor, reason, content hash, dry-run, and rate limiting.

## Development

```bash
npm install
npm run build
npm test
```

## Project origin

ATB came from a real coordination need: one AI assistant supervising another long-running terminal agent in a tmux session. The first implementation was extracted from the Personagents/Troupe workbench and published as a standalone tool because the pattern should be useful to anyone building multi-agent systems around terminal-native coding agents.

## License

MIT
