import { createWorkflow, createStep } from "@mastra/core/workflows";
import { z } from "zod";
import { plannerAgent } from "../agents/planner-agent";
import { appiumTool } from "../tools/appium-tool";
import { RuntimeContext } from "@mastra/core/runtime-context";

// Basic schemas for MVP
const StepSchema = z.object({
  description: z.string(),
  action: z.string(),
  selector: z.object({
    strategy: z.string(),
    value: z.string(),
  }),
});

const PlanSchema = z.object({
  steps: z.array(StepSchema).min(1),
});

export const agenticWorkflow = createWorkflow({
  id: "appium-agentic-workflow",
  inputSchema: z.object({
    udid: z.string(),
    teamId: z.string(),
    bundleId: z.string(),
    deviceName: z.string().optional(),
    prompt: z.string(),
    maxIterations: z.number().int().positive().default(5),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    report: z.string(),
    iterations: z.number().int(),
  }),
});

// Step 1: get initial accessibility tree
const gatherStep = createStep({
  id: "gather-tree",
  description: "Fetch current page source from app via tool",
  inputSchema: z.object({}),
  outputSchema: z.object({ pageSource: z.string() }),
  execute: async ({ runtimeContext }) => {
    const rc = (runtimeContext as RuntimeContext) || new RuntimeContext();
    const res = await appiumTool.execute({ context: { action: "get_page_source" }, runtimeContext: rc });
    const pageSource = typeof (res as any).result?.page_source === "string"
      ? (res as any).result.page_source
      : JSON.stringify((res as any).result ?? {});
    return { pageSource };
  },
});

// Step 2: plan next actions based on prompt and tree
const planStep = createStep({
  id: "plan",
  description: "Use planner to produce a simple structured plan",
  inputSchema: z.object({ prompt: z.string(), pageSource: z.string() }),
  outputSchema: PlanSchema,
  execute: async ({ inputData: { prompt, pageSource } }) => {
    const responseSchema = z.object({
      steps: z.array(z.object({
        description: z.string(),
        action: z.string(),
        selector: z.object({
          strategy: z.string(),
          value: z.string(),
        }),
      })).min(1),
    });

    const planning = await plannerAgent.generate(
      [
        { role: "user", content: `Goal: ${prompt}` },
        {
          role: "user",
          content: `Accessibility tree (XML or JSON):\n${pageSource.substring(0, 20000)}`,
        },
      ],
      {
        experimental_output: responseSchema,
        instructions:
          "Return only valid JSON matching the schema. Each step must have description, action, and selector. The selector must specify strategy (like 'name', 'accessibility_id', 'xpath') and value. Use 'tap' action for clicking elements.",
      }
    );
    return planning.object || { steps: [] };
  },
});

const gatherToPlan = createStep({
  id: "gather-to-plan",
  description: "Combine initial prompt with gathered page source",
  inputSchema: z.object({ pageSource: z.string() }),
  outputSchema: z.object({ prompt: z.string(), pageSource: z.string() }),
  execute: async ({ inputData, getInitData }) => {
    const init = getInitData() as { prompt: string };
    return { prompt: init.prompt, pageSource: inputData.pageSource };
  },
});

// Step 3: execute plan
const executeStep = createStep({
  id: "execute",
  description: "Execute each step with appium tool",
  inputSchema: PlanSchema,
  outputSchema: z.object({ executed: z.number().int(), lastPageSource: z.string().optional() }),
  execute: async ({ inputData, runtimeContext }) => {
    const rc = (runtimeContext as RuntimeContext) || new RuntimeContext();
    let executed = 0;
    let lastPageSource: string | undefined;
    for (const step of inputData.steps) {
      const action = step.action.toLowerCase();
      const toolInput: any = { action };
      if (step.selector) toolInput.element = step.selector;

      await appiumTool.execute({ context: toolInput, runtimeContext: rc });

      executed += 1;
      // Add a small delay between actions
      await new Promise((r) => setTimeout(r, 1000));

      const psRes = await appiumTool.execute({ context: { action: "get_page_source" }, runtimeContext: rc });
      lastPageSource = typeof (psRes as any).result?.page_source === "string"
        ? (psRes as any).result.page_source
        : JSON.stringify((psRes as any).result ?? {});
    }
    return { executed, lastPageSource };
  },
});

// Step 4: evaluate if goal satisfied
const evaluateStep = createStep({
  id: "evaluate",
  description: "Simple goal satisfaction check using planner",
  inputSchema: z.object({ prompt: z.string(), pageSource: z.string() }),
  outputSchema: z.object({ satisfied: z.boolean(), report: z.string() }),
  execute: async ({ inputData: { prompt, pageSource } }) => {
    const res = await plannerAgent.generate(
      [
        { role: "user", content: `Goal: ${prompt}` },
        { role: "user", content: `Current tree: ${pageSource.substring(0, 20000)}` },
        { role: "user", content: "Answer with JSON: { satisfied: boolean, report: string }" },
      ],
      {
        experimental_output: z.object({ satisfied: z.boolean(), report: z.string() }),
      }
    );
    return res.object || { satisfied: false, report: "Failed to evaluate goal" };
  },
});

// Map input to first step
const startToGather = createStep({
  id: "start-to-gather",
  description: "Pass through initial input to gather step",
  inputSchema: z.object({
    udid: z.string(),
    teamId: z.string(),
    bundleId: z.string(),
    deviceName: z.string().optional(),
    prompt: z.string(),
    maxIterations: z.number().int().positive().default(5),
  }),
  outputSchema: z.object({}),
  execute: async () => ({})
});

// Adapter from plan to execute input
const planToExecute = createStep({
  id: "plan-to-execute",
  description: "Adapter mapping plan output to execute input",
  inputSchema: PlanSchema,
  outputSchema: PlanSchema,
  execute: async ({ inputData }) => inputData,
});

// Adapter from execute to evaluate input
const executeToEvaluate = createStep({
  id: "execute-to-evaluate",
  description: "Adapter mapping execute output plus original prompt to evaluate input",
  inputSchema: z.object({
    executed: z.number().int(),
    lastPageSource: z.string().optional(),
    prompt: z.string().optional(),
  }),
  outputSchema: z.object({ prompt: z.string(), pageSource: z.string() }),
  execute: async ({ inputData, getInitData }) => {
    const init = getInitData() as { prompt: string };
    return { prompt: inputData.prompt || init.prompt, pageSource: inputData.lastPageSource || "" };
  },
});

export const agenticWorkflowChained = agenticWorkflow
  .then(startToGather)
  .then(gatherStep)
  .then(gatherToPlan)
  .then(planStep)
  .then(planToExecute)
  .then(executeStep)
  .then(executeToEvaluate)
  .then(evaluateStep)
  .commit();

