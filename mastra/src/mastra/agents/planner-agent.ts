import { openai } from "@ai-sdk/openai";
import { Agent } from "@mastra/core";

export const plannerAgent = new Agent({
  name: "appium-planner-agent",
  description: "Analyzes accessibility trees and creates minimal, executable plans for Appium tests.",
  instructions: `You are a mobile UI planner. Given a goal and an accessibility tree, return a small plan:
- Keep steps minimal and reliable
- Prefer accessibility_id selectors
- Include waits when needed
- Return strictly valid JSON for the schema requested by the caller
`.
  trim(),
  model: openai("gpt-5-nano", {
    reasoningEffort: "medium",
  }),
});
