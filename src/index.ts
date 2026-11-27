import { Plugin } from "@opencode/plugin";
import { Hud } from "./rpc.js";

type Stats = {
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
  model: string
  updated: number
}

type Tokens = {
  input?: number
  output?: number
  reasoning?: number
  cache?: { read?: number, write?: number }
}

const stats = new Map<string, Stats>()
const stepStarts = new Map<string, number>()
const modelLimits = new Map<string, number>()

function empty(): Stats {
  return {
    rounds: 0,
    steps: 0,
    input: 0,
    output: 0,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 0,
    cost: 0,
    tps: 0,
    contextUsed: 0,
    contextLimit: 0,
    active: 0,
    model: "",
    updated: 0,
  }
}

function get(sessionID: string): Stats {
  let value = stats.get(sessionID)
  if (!value) {
    value = empty()
    stats.set(sessionID, value)
  }
  return value
}

function add(n: unknown): number {
  return typeof n === "number" && Number.isFinite(n) ? n : 0
}

function path(data: unknown, dotted: string): unknown {
  if (!dotted) return undefined
  let current: any = data
  for (const part of dotted.split(".")) {
    if (current == null || typeof current !== "object") return undefined
    current = current[/^\d+$/.test(part) ? Number(part) : part]
  }
  return current
}

export default Plugin.define({
  id: "cc-session-hud",
  async setup(ctx) {
    const opts: Record<string, any> = ctx.options ?? {}
    const lang = String(opts.language ?? "en")
    const refreshMs = Math.min(3600, Math.max(1, add(opts.quotaRefreshSeconds) || 300)) * 1000
    const quotaUrl = String(opts.quotaUrl ?? process.env.CC_SESSION_HUD_QUOTA_URL ?? "")
    const quotaKey = String(opts.quotaKey ?? process.env.CC_SESSION_HUD_QUOTA_KEY ?? "")
    const authHeader = String(opts.quotaAuthHeader ?? "Authorization")
    const authPrefix = String(opts.quotaAuthPrefix ?? "Bearer ")
    const quotaMode = String(opts.quotaMode ?? "object")
    const path1 = String(opts.quotaPath1 ?? "")
    const path2 = String(opts.quotaPath2 ?? "")
    const defaultLabel1 = String(opts.quotaLabel1 ?? (lang === "zh" ? "5时" : "5h"))
    const defaultLabel2 = String(opts.quotaLabel2 ?? (lang === "zh" ? "本周" : "wk"))

    const quota = {
      at: 0,
      q1: -1,
      q2: -1,
      label1: defaultLabel1,
      label2: defaultLabel2,
    }

    async function fetchQuota() {
      if (!quotaUrl || (!path1 && !path2)) return quota
      const now = Date.now()
      if (quota.at && now - quota.at < refreshMs) return quota
      quota.at = now
      try {
        const headers: Record<string, string> = {}
        if (quotaKey) headers[authHeader] = authPrefix + quotaKey
        const response = await fetch(quotaUrl, {
          headers,
          signal: AbortSignal.timeout(5000),
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const json: any = await response.json()

        const read = (dotted: string): number => {
          const value: any = path(json, dotted)
          if (quotaMode === "object") {
            const used = add(value?.used)
            const cap = add(value?.cap)
            return cap > 0 ? Math.max(0, Math.min(100, 100 - used / cap * 100)) : -1
          }
          if (typeof value !== "number" || !Number.isFinite(value)) return -1
          if (quotaMode === "percentRemaining") return Math.max(0, Math.min(100, value))
          return Math.max(0, Math.min(100, 100 - value))
        }

        quota.q1 = path1 ? read(path1) : -1
        quota.q2 = path2 ? read(path2) : -1
        const name = typeof json?.name === "string" ? json.name : ""
        const w1: any = path1 ? path(json, path1) : undefined
        const w2: any = path2 ? path(json, path2) : undefined
        quota.label1 = typeof w1?.label === "string" ? w1.label : (name || defaultLabel1)
        quota.label2 = typeof w2?.label === "string" ? w2.label : defaultLabel2
      } catch {
        // Keep the last successful reading. No noise in the UI.
      }
      return quota
    }

    const registration = await ctx.rpc.register(Hud, {
      snapshot: async (input) => {
        const sessionID = String((input as any)?.sessionID ?? "")
        const s = get(sessionID)
        const q = await fetchQuota()
        return {
          rounds: s.rounds,
          steps: s.steps,
          input: s.input,
          output: s.output,
          reasoning: s.reasoning,
          cacheRead: s.cacheRead,
          cacheWrite: s.cacheWrite,
          cost: s.cost,
          tps: s.tps,
          contextUsed: s.contextUsed,
          contextLimit: s.contextLimit,
          active: s.active,
          q1: q.q1,
          q2: q.q2,
          model: s.model,
          label1: q.label1,
          label2: q.label2,
        }
      },
    })

    async function limitFor(ref: any) {
      const key = `${ref?.providerID ?? ""}/${ref?.id ?? ""}`
      if (modelLimits.has(key)) return modelLimits.get(key) ?? 0
      try {
        const models: any[] = (await ctx.model.list()) as any[]
        const match: any = models.find(
          (m: any) => m?.id === ref?.id && m?.providerID === ref?.providerID,
        )
        const limit = add(match?.limit?.context)
        if (limit > 0) modelLimits.set(key, limit)
        return limit
      } catch {
        return 0
      }
    }

    const notify = (sessionID: string) => {
      void registration.events.emit("updated", { sessionID }).catch(() => {})
    }

    const controller = new AbortController()
    void (async () => {
      for await (const event of ctx.event.subscribe({
        signal: controller.signal,
        types: [
          "session.execution.started",
          "session.execution.succeeded",
          "session.execution.failed",
          "session.execution.interrupted",
          "session.step.started",
          "session.step.ended",
          "session.step.failed",
          "session.usage.updated",
          "session.model.selected",
          "session.deleted",
        ],
      })) {
        const data: any = (event as any).data ?? {}
        const sessionID: string = data.sessionID
        if (!sessionID) continue
        const s = get(sessionID)

        switch (event.type) {
          case "session.execution.started":
            s.rounds += 1
            s.active = 1
            break
          case "session.execution.succeeded":
          case "session.execution.failed":
          case "session.execution.interrupted":
            s.active = 0
            break
          case "session.step.started":
            s.steps += 1
            s.active = 1
            if (data.assistantMessageID) stepStarts.set(data.assistantMessageID, Date.now())
            if (data.model) {
              s.model = `${data.model.providerID ?? ""}/${data.model.id ?? ""}`.replace(/\/$/, "")
              const limit = await limitFor(data.model)
              if (limit > 0) s.contextLimit = limit
            }
            break
          case "session.step.ended": {
            const started = data.assistantMessageID ? stepStarts.get(data.assistantMessageID) : undefined
            if (data.assistantMessageID) stepStarts.delete(data.assistantMessageID)
            const tokens: Tokens = data.tokens ?? {}
            const generated = add(tokens.output) + add(tokens.reasoning)
            const seconds = started ? Math.max(0.05, (Date.now() - started) / 1000) : 0
            s.tps = seconds > 0 ? Math.round(generated / seconds * 10) / 10 : 0
            const used = add(tokens.input) + add(tokens.cache?.read) + add(tokens.cache?.write) + generated
            if (used > 0) s.contextUsed = used
            break
          }
          case "session.step.failed":
            if (data.assistantMessageID) stepStarts.delete(data.assistantMessageID)
            break
          case "session.usage.updated": {
            const tokens: Tokens = data.tokens ?? {}
            s.input = add(tokens.input)
            s.output = add(tokens.output)
            s.reasoning = add(tokens.reasoning)
            s.cacheRead = add(tokens.cache?.read)
            s.cacheWrite = add(tokens.cache?.write)
            s.cost = add(data.cost)
            break
          }
          case "session.model.selected":
            if (data.model) s.model = `${data.model.providerID ?? ""}/${data.model.id ?? ""}`.replace(/\/$/, "")
            break
          case "session.deleted":
            stats.delete(sessionID)
            break
        }

        s.updated = Date.now()
        notify(sessionID)
      }
    })().catch(() => {})

    return () => {
      controller.abort()
      stats.clear()
      stepStarts.clear()
    }
  },
})
