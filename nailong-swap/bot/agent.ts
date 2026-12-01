import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  name: "nailong-swap",
  description: "把图片里的人、动漫角色或动物换成奶龙。",
  model: {
    id: "grok-4.7",
    params: [
      { id: "reasoning_effort", value: "high" },
      { id: "fast", value: "true" },
    ],
  },
  // Inbound pictures are untrusted. Read stays in the session workspace.
  // generateImage is the only way to produce the edited picture.
  local: { sandbox: true },
  tools: ["read", "grep", "generateImage"],
});
