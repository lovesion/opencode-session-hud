# opencode-cc-session-hud

[中文说明](README.zh-CN.md)

A live, one-line session HUD for **OpenCode Desktop**, drawn in the pill row directly above the composer. It is a port
of the Claude Code plugin [cc-session-hud](https://github.com/lovesion/cc-session-hud) to OpenCode's GUI plugin API.

```
⟳ 2轮 24步  ·  ⚡ 103 tok/s  ·  ▦ 5.46M tok  ·  缓存 99%  ·  ctx 23%  ·  5h:58%  wk:82%
```

It shows turns, steps, output speed, tokens, prompt-cache hit rate and context fill, plus up to two optional quota
windows read from any HTTP endpoint. Click the pill to see token, cache, context and cost details.

> This is a **Desktop only** plugin. The terminal UI has its own separate plugin API, so this package does not draw
> anything in the `opencode` TUI.

## Requirements

- OpenCode Desktop **2.4.x** or newer (the GUI plugin API is experimental and may change between releases)
- The plugin's `WIDEN` CSS targets the Desktop pill DOM. It is tested against 2.4.1; see [Compatibility](#compatibility).

## Install

```sh
opencode plugin add github:lovesion/opencode-cc-session-hud
```

Then open **Settings → Extensions → Plugins** and make sure `opencode-cc-session-hud` is enabled, or restart the
desktop app.

To install from a local clone instead, add the directory to `~/.config/opencode/opencode.json`:

```jsonc
{
  "plugins": [
    {
      "package": "/absolute/path/to/opencode-cc-session-hud",
      "options": {
        "language": "zh"
      }
    }
  ]
}
```

## Configure

Every option is optional. With no `quotaUrl`, the plugin makes **no network requests at all**.

| Field | Default | What it does |
| --- | --- | --- |
| `language` | `en` | Label language, `en` or `zh`. |
| `showStats` | `true` | Draw the session figures on the left. |
| `quotaUrl` | *(empty)* | A `GET` endpoint returning JSON. Empty hides the quota side entirely. |
| `quotaKey` | *(empty)* | Sent in the auth header only. Use `CC_SESSION_HUD_QUOTA_KEY` instead of writing secrets into config. |
| `quotaAuthHeader` | `Authorization` | Header name for the key. |
| `quotaAuthPrefix` | `Bearer ` | Text put before the key in that header; set empty for a raw key. |
| `quotaMode` | `object` | How a window is read: `object` (`{used, cap}` → share left), `percentRemaining`, or `percentUsed`. |
| `quotaLabel1` / `quotaLabel2` | `5h` / `wk` | Labels drawn before each window. |
| `quotaPath1` / `quotaPath2` | *(empty)* | Dot paths into the response JSON. A numeric segment indexes an array (`windows.0.percent`). Empty hides that window. |
| `quotaRefreshSeconds` | `300` | How often the quota side is refreshed, 1 to 3600. |

### Quota examples

An endpoint that answers:

```json
{ "windows": { "fiveHour": { "used": 42, "cap": 100 },
               "weekly":  { "used": 18, "cap": 60  } } }
```

Use `quotaMode: "object"`, `quotaPath1: "windows.fiveHour"`, `quotaPath2: "windows.weekly"` → `5h:58% wk:70%`.

An endpoint that answers already-computed remaining shares:

```json
{ "limits": [{ "label": "5h", "remaining": 58 },
             { "label": "week", "remaining": 82 }] }
```

Use `quotaMode: "percentRemaining"`, `quotaPath1: "limits.0.remaining"`, `quotaPath2: "limits.1.remaining"`.

A response may name the account and label its own windows. A top-level `name` and a `label` on each window object
take precedence over `quotaLabel1` and `quotaLabel2`.

## How it works

- **Server part** (`src/index.ts`) subscribes to `session.execution.started`, `session.step.started`,
  `session.step.ended`, `session.usage.updated`, `session.model.selected` and `session.deleted`, and keeps per-session
  counters in memory.
- **RPC** (`src/rpc.ts`) exposes a `snapshot` method to the GUI part.
- **GUI part** (`src/gui.tsx`) polls that snapshot every 400 ms and renders a `ComposerPill` above the composer.
- **Quota** is fetched server-side, so the key never enters the renderer and there are no CORS issues.

Nothing is persisted: figures reset when the plugin reloads or the session changes.

## Compatibility

OpenCode Desktop hard-codes the pill label to `max-w-[260px] truncate`. To show the whole line, the plugin injects a
small CSS override:

```css
[data-composer-pill] > span[dir="auto"] {
  max-width: none !important;
  flex: 0 0 auto !important;
  overflow: visible !important;
  text-overflow: clip !important;
}
```

This targets host DOM rather than a public API, so a future OpenCode release could change it. If the line starts
truncating again, update the `WIDEN` string in `src/gui.tsx` and rebuild.

## Build

```sh
npm install
npm run build
```

`gui-experimental.cjs` is committed because OpenCode Desktop loads the prebuilt bundle. Rebuild it after changing
`src/gui.tsx`.

## License

MIT
