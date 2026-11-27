# opencode-cc-session-hud

[English](README.md)

一个给 **OpenCode Desktop** 用的实时单行会话 HUD，画在输入框上方那一行。它是 Claude Code 插件
[cc-session-hud](https://github.com/lovesion/cc-session-hud) 的 OpenCode GUI 插件移植版。

```
⟳ 2轮 24步  ·  ⚡ 103 tok/s  ·  ▦ 5.46M tok  ·  缓存 99%  ·  ctx 23%  ·  5h:58%  wk:82%
```

显示轮次、步数、输出速度、token、缓存命中率、上下文占用，以及可选的至多两个配额窗口（从任意 HTTP 端点读取）。
点一下这一行可以看 token、缓存、上下文和 cost 明细。

> 这是**桌面版专用**插件。终端 TUI 是另一套插件 API，所以这个包不会在 `opencode` TUI 里显示。

## 要求

- OpenCode Desktop **2.4.x** 或更新（GUI 插件 API 目前仍是 experimental）
- 插件里的 `WIDEN` CSS 针对的是桌面版 pill 的 DOM，在 2.4.1 上验证；见[兼容性](#兼容性)。

## 安装

```sh
opencode plugin add github:lovesion/opencode-cc-session-hud
```

然后在 **Settings → Extensions → Plugins** 里确认 `opencode-cc-session-hud` 已启用，或重启桌面版。

从本地目录安装的话，把目录加进 `~/.config/opencode/opencode.json`：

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

## 配置

所有选项都是可选的。不配 `quotaUrl` 时，插件**完全不发网络请求**。

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `language` | `en` | 标签语言，`en` 或 `zh`。 |
| `showStats` | `true` | 显示左侧会话统计。 |
| `quotaUrl` | 空 | 返回 JSON 的 `GET` 端点；留空则隐藏配额侧。 |
| `quotaKey` | 空 | 只放在鉴权头里。建议用环境变量 `CC_SESSION_HUD_QUOTA_KEY`，不要把密钥写进配置。 |
| `quotaAuthHeader` | `Authorization` | 鉴权头名称。 |
| `quotaAuthPrefix` | `Bearer ` | 放在 key 前面的文本；留空表示裸 key。 |
| `quotaMode` | `object` | 窗口读取方式：`object`（`{used, cap}` → 剩余比例）、`percentRemaining`、`percentUsed`。 |
| `quotaLabel1` / `quotaLabel2` | `5h` / `wk` | 两个窗口的标签。 |
| `quotaPath1` / `quotaPath2` | 空 | 响应 JSON 的点路径，数字段可索引数组（`windows.0.percent`）；留空隐藏该窗口。 |
| `quotaRefreshSeconds` | `300` | 配额刷新间隔，1–3600 秒。 |

### 配额示例

端点返回：

```json
{ "windows": { "fiveHour": { "used": 42, "cap": 100 },
               "weekly":  { "used": 18, "cap": 60  } } }
```

用 `quotaMode: "object"`、`quotaPath1: "windows.fiveHour"`、`quotaPath2: "windows.weekly"` → `5h:58% wk:70%`。

端点返回已经算好的剩余比例：

```json
{ "limits": [{ "label": "5h", "remaining": 58 },
             { "label": "week", "remaining": 82 }] }
```

用 `quotaMode: "percentRemaining"`、`quotaPath1: "limits.0.remaining"`、`quotaPath2: "limits.1.remaining"`。

响应可以带账户名和每个窗口自己的标签：顶层 `name` 和窗口对象上的 `label` 会覆盖 `quotaLabel1` / `quotaLabel2`。

## 实现方式

- **Server 部分**（`src/index.ts`）订阅 `session.execution.started`、`session.step.started`、
  `session.step.ended`、`session.usage.updated`、`session.model.selected` 和 `session.deleted`，在内存里按会话累计。
- **RPC**（`src/rpc.ts`）向 GUI 暴露 `snapshot` 方法。
- **GUI 部分**（`src/gui.tsx`）每 400ms 拉一次快照，在输入框上方渲染 `ComposerPill`。
- **配额**在 server 侧请求，密钥不会进渲染进程，也没有 CORS 问题。

数据不落盘：插件重载或切换会话后重新计数。

## 兼容性

OpenCode Desktop 把 pill 文字的宽度写死成 `max-w-[260px] truncate`。为了显示完整一行，插件注入了一小段 CSS：

```css
[data-composer-pill] > span[dir="auto"] {
  max-width: none !important;
  flex: 0 0 auto !important;
  overflow: visible !important;
  text-overflow: clip !important;
}
```

这依赖宿主 DOM 而不是公开 API，未来版本可能改。如果又开始出现 `…`，更新 `src/gui.tsx` 里的 `WIDEN`
再重新打包即可。

## 构建

```sh
npm install
npm run build
```

`gui-experimental.cjs` 需要提交，因为桌面版加载的是预打包产物。改完 `src/gui.tsx` 要重新 build。

## License

MIT
