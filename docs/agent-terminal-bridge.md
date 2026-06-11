# Agent Terminal Bridge / PTY Recorder

The Agent Terminal Bridge is a small CLI for operating Dinho/Claude Channels through tmux without relying only on the visible terminal viewport.

It exists because Claude Code is a full TUI: redraws, alternate-screen state, collapsed tool output, arrow-key menus, and resizes are not the same thing as a semantic transcript. The bridge gives Jarbas a repeatable interface to set long tmux history, record raw pane output, capture more than the visible screen, send text/keys, and place bookmarks in the raw log.

## Default Dinho target

Current default target is the Mac-mini Channels session:

- host: `mac-mini`
- socket: `/Users/carielo/.claude/channels.tmux.sock`
- target: `channels`
- log path: `/Users/carielo/.claude/channels-logs/channels-YYYYMMDD.raw.log`
- tmux binary: `/opt/homebrew/bin/tmux`

Use env vars to override:

```bash
export ATB_HOST=mac-mini
export ATB_SOCKET=/Users/carielo/.claude/channels.tmux.sock
export ATB_TARGET=channels
export ATB_LOG=/Users/carielo/.claude/channels-logs/channels-$(date +%Y%m%d).raw.log
```

## Build

```bash
npm run build
```

## Setup recorder

```bash
npm run terminal-bridge -- setup \
  --host mac-mini \
  --history 200000 \
  --width 180 \
  --height 60
```

This does three things:

1. sets `history-limit` to `200000` in the tmux server;
2. attempts to resize the pane to a stable wide viewport;
3. starts `pipe-pane -o` into the daily raw log if not already active.

## Status

```bash
npm run terminal-bridge -- status --host mac-mini
```

Expected fields:

- `history_limit`
- `pane_size`
- `history_size`
- `pane_pipe`
- `pane_current_command`
- `log_path`

## Capture pane

Last 300 lines, cleaned:

```bash
npm run terminal-bridge -- capture --host mac-mini --lines 300 --clean
```

Full available tmux history:

```bash
npm run terminal-bridge -- capture --host mac-mini --all --clean
```

JSON mode includes a rough `waiting` detector:

```bash
node dist/terminal-bridge-cli.js capture --host mac-mini --lines 80 --clean --json
```

Prefer `node dist/terminal-bridge-cli.js ... --json` for machine parsing. `npm run` can print npm warnings before JSON in this repo, which intentionally makes strict JSON parsers fail rather than silently accepting polluted output.

## Tail raw log

```bash
npm run terminal-bridge -- log --host mac-mini --lines 200 --clean
```

The raw log is useful when the visible pane has been redrawn, resized, or when an earlier menu/prompt scrolled away.

## Send input

Paste text without pressing Enter:

```bash
npm run terminal-bridge -- send --host mac-mini --text 'hello Dinho'
```

Paste text and press Enter:

```bash
npm run terminal-bridge -- send --host mac-mini --text 'continue com o plano' --enter
```

Send keys:

```bash
npm run terminal-bridge -- keys --host mac-mini Down Enter
npm run terminal-bridge -- keys --host mac-mini C-c
```

Prefer `send --text` for prompts because it uses the tmux buffer/paste path instead of simulated per-character typing.

## Bookmarks

Place a marker in the raw log before/after important interactions:

```bash
npm run terminal-bridge -- bookmark --host mac-mini --label 'before brainstorm selection'
```

## Limitations

This is a first bridge, not a complete terminal intelligence layer:

- It does not parse alternate-screen state into semantic widgets.
- It does not expand Claude Code collapsed `ctrl+o` tool output.
- It cannot recover output already dropped before `pipe-pane` was enabled.
- It detects waiting state heuristically from TUI tail text.

Future upgrades should consider tmux control mode, asciinema/ttyrec capture, xterm.js/ANSI frame parsing, and a structured event store for prompt/tool/menu state.

## Dinho/Fable 5 review notes (2026-06-11)

Dinho reviewed the v1 bridge read-only from the Mac-mini session and confirmed the foundation is directionally correct:

- pure command builders make it testable without a real tmux server;
- `pipe-pane -o` plus a daily raw log is the right foundation;
- `send --text` via tmux buffer/paste is safer than simulated typing;
- bookmarks are the right minimum primitive for correlating handoffs;
- env-based config (`ATB_*`) makes the bridge reusable for future PTY targets.

Critical v1 risks to keep visible:

- SSH → shell → tmux quoting works, but is fragile;
- raw logs need timestamps, retention, and scrub policy before memory ingestion;
- resizing a pane Paulo is watching can disrupt his viewport, so future versions should prefer mirrored panes or control-mode observers;
- `waiting` detection is heuristic and can false-positive on TUI status bars;
- `send`/`keys` need a first-class audit ledger before non-Jarbas agents can drive terminals.

Recommended Bridge v2 sequence:

1. **tmux control mode (`-CC`)** — push events (`%output`, `%pane-changed`) instead of polling and shell-string quoting.
2. **Typed JSONL event store** — append-only `prompt`, `tool`, `menu`, `waiting`, `input_sent`, and `bookmark` events with monotonic sequence and timestamps.
3. **Headless xterm parser** — keep a virtual terminal frame, diff redraws, and expose menus as structured `{ options, selected }` JSON.
4. **asciinema cast v2 recording** — preserve timings and enable replay; raw plain text becomes a derived artifact.
5. **Claude transcript correlation** — read Claude Code JSONL transcripts for full tool output instead of trying to drive `ctrl+o` in the TUI.
6. **Input audit and safety** — every `send`/`keys` call logs actor, reason, content hash, rate-limit state, and dry-run mode.

In the tiered Personagents architecture, the bridge is not a persona. It is runtime infrastructure: a flight recorder plus sensory/motor nerve for PTY-backed agents. Cadence uses it to know when an executor is waiting; Satya uses its event store as audit evidence; Smriti may ingest scrubbed, curated events; Jarbas uses it to stop “looking through the keyhole” of `capture-pane`.
