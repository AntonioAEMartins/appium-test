import { openai } from "@ai-sdk/openai";
import { Agent } from "@mastra/core";
import { appiumTool } from "../tools/appium-tool";

export const executionAgent = new Agent({
  name: "appium-execution-agent",
  description:
    "Executes planned steps against the iOS app via Appium. Uses the appium-exec tool to perform actions like tap, send_keys, scroll, and to fetch page source/screenshot.",
  instructions: `You are an Appium execution specialist.

Follow the provided plan steps exactly. For each step:
- Use the appropriate action with the right selector(s)
- Wait as needed
- Return concise status including any relevant data
- If an action fails, try a fallback selector if provided
- After significant UI changes, fetch updated page source for the planner

Always prefer accessibility_id when available.`,
  model: openai("gpt-5-nano", {
    reasoningEffort: "medium",
  }),
  tools: {
    appium: appiumTool,
  },
});

