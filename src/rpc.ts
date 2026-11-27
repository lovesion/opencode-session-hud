import { Rpc } from "@opencode/plugin/rpc";

const str = { type: "string" } as const;
const num = { type: "number" } as const;

export const Hud = Rpc.define({
  id: "cc-session-hud",
  methods: {
    snapshot: {
      input: {
        type: "object",
        properties: { sessionID: str },
        required: ["sessionID"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          rounds: num,
          steps: num,
          input: num,
          output: num,
          reasoning: num,
          cacheRead: num,
          cacheWrite: num,
          cost: num,
          tps: num,
          contextUsed: num,
          contextLimit: num,
          active: num,
          q1: num,
          q2: num,
          model: str,
          label1: str,
          label2: str,
        },
        required: [
          "rounds",
          "steps",
          "input",
          "output",
          "reasoning",
          "cacheRead",
          "cacheWrite",
          "cost",
          "tps",
          "contextUsed",
          "contextLimit",
          "active",
          "q1",
          "q2",
          "model",
          "label1",
          "label2",
        ],
        additionalProperties: false,
      },
    },
  },
  events: {
    updated: {
      schema: {
        type: "object",
        properties: { sessionID: str },
        required: ["sessionID"],
        additionalProperties: false,
      },
    },
  },
});
