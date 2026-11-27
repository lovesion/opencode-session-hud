import { ComposerPill, Plugin, Style } from "@opencode/plugin/gui";
import { createSignal } from "solid-js";
import { Hud } from "./rpc.js";

type Snapshot = {
  rounds: number
  steps: number
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
  cost: number
  tps: number
  contextUsed: number
  contextLimit: number
  active: number
  q1: number
  q2: number
  model: string
  label1: string
  label2: string
}

// Desktop 把 pill 的文字写死成 max-w-[260px] truncate。把这个上限去掉，
// 一行就能完整显示，不会被截成 `…`。选择器只命中带 data-composer-pill 的文字。
const WIDEN = `
[data-composer-pill] > span[dir="auto"] {
  max-width: none !important;
  flex: 0 0 auto !important;
  overflow: visible !important;
  text-overflow: clip !important;
}
[data-component="session-plugin-pills"] {
  flex: 1 1 auto !important;
  min-width: 0 !important;
}
`

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(Math.round(n))
}

export default Plugin.define({
  setup(ctx) {
    const zh = String(ctx.options?.language ?? "en") === "zh"
    const showStats = ctx.options?.showStats !== false
    const [snapshot, setSnapshot] = createSignal<Snapshot | undefined>()
    const modelLimits = new Map<string, { at: number, limit: number }>()
    let generation = 0

    ctx.add(Style, WIDEN)

    async function fallbackLimit(session: any, model: string): Promise<number> {
      if (!model) return 0
      const key = `${session.server.id}:${model}`
      const cached = modelLimits.get(key)
      if (cached && Date.now() - cached.at < 60_000) return cached.limit
      try {
        const response = await session.server.client.model.list()
        const models: any[] = response?.data ?? []
        const match: any = models.find((m: any) => `${m.providerID}/${m.id}` === model)
        const limit = Number(match?.limit?.context ?? 0)
        modelLimits.set(key, { at: Date.now(), limit })
        return limit
      } catch {
        return 0
      }
    }

    const refresh = async () => {
      const session = ctx.sessions.current()
      if (!session) {
        if (snapshot()) setSnapshot(undefined)
        return
      }
      const ticket = ++generation
      try {
        const result = await session.server.client.rpc(Hud).snapshot({ sessionID: session.id }) as Snapshot
        if (result.contextLimit <= 0 && result.model) {
          result.contextLimit = await fallbackLimit(session, result.model)
        }
        if (ticket === generation) setSnapshot(result)
      } catch {
        // Session on a server without this plugin, or a restarting server.
      }
    }

    const timer = setInterval(() => void refresh(), 400)
    void refresh()

    ctx.add(ComposerPill, {
      id: "hud",
      order: 50,
      show: () => {
        const s = snapshot()
        if (!s) return undefined

        const parts: string[] = []
        if (showStats) {
          const tokens = s.input + s.output + s.reasoning + s.cacheRead + s.cacheWrite
          const cacheTotal = s.cacheRead + s.input
          const cachePct = cacheTotal > 0 ? Math.round(s.cacheRead / cacheTotal * 100) : 0
          const ctxPct = s.contextLimit > 0 ? Math.min(100, Math.round(s.contextUsed / s.contextLimit * 100)) : 0
          const speed = s.tps > 0 ? `${Math.round(s.tps)} tok/s` : "—"
          parts.push(
            `⟳ ${s.rounds}${zh ? "轮" : " turns"} ${s.steps}${zh ? "步" : " steps"}`,
            `⚡ ${speed}`,
            `▦ ${compact(tokens)} tok`,
            `${zh ? "缓存" : "cache"} ${cachePct}%`,
            `ctx ${ctxPct}%`,
          )
        }
        if (s.q1 >= 0) parts.push(`${s.label1}:${Math.round(s.q1)}%`)
        if (s.q2 >= 0) parts.push(`${s.label2}:${Math.round(s.q2)}%`)
        if (parts.length === 0) return undefined

        const tokens = s.input + s.output + s.reasoning + s.cacheRead + s.cacheWrite
        const ctxPct = s.contextLimit > 0 ? Math.round(s.contextUsed / s.contextLimit * 100) : 0
        return {
          label: parts.join("  ·  "),
          title: zh ? "会话状态" : "Session stats",
          tone: ctxPct >= 80 ? "warning" : undefined,
          rows: [
            {
              id: "tokens",
              label: `▦ ${compact(tokens)} tokens`,
              detail: `in ${compact(s.input + s.cacheRead + s.cacheWrite)} · out ${compact(s.output + s.reasoning)}`,
            },
            {
              id: "cache",
              label: `${zh ? "缓存读取" : "cache read"} ${compact(s.cacheRead)}`,
              detail: `${zh ? "写入" : "write"} ${compact(s.cacheWrite)}`,
            },
            {
              id: "context",
              label: `ctx ${compact(s.contextUsed)} / ${compact(s.contextLimit)}`,
              detail: s.model,
            },
            {
              id: "cost",
              label: `cost $${s.cost.toFixed(2)}`,
              detail: s.active ? (zh ? "运行中" : "running") : (zh ? "空闲" : "idle"),
            },
          ],
        }
      },
    })

    return () => clearInterval(timer)
  },
})
