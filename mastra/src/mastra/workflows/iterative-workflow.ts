import { createWorkflow, createStep } from "@mastra/core/workflows";
import { z } from "zod";
import { plannerAgent } from "../agents/planner-agent";
import { evaluationAgent } from "../agents/evaluation-agent";
import { appiumTool } from "../tools/appium-tool";
import { RuntimeContext } from "@mastra/core/runtime-context";

// Enhanced schemas for iterative workflow
const ActionSchema = z.object({
  description: z.string(),
  action: z.string(),
  selector: z.object({
    strategy: z.string(),
    value: z.string(),
  }),
  expected_outcome: z.string().optional(),
  fallback_selectors: z.array(z.object({
    strategy: z.string(),
    value: z.string(),
  })).optional(),
});

const IterativePlanSchema = z.object({
  current_step: ActionSchema,
  reasoning: z.string(),
  progress_assessment: z.string(),
});

const EvaluationSchema = z.object({
  action_successful: z.boolean(),
  goal_progress: z.number().min(0).max(100), // percentage
  current_state_description: z.string(),
  issues_detected: z.array(z.string()),
  recommended_next_action: z.string(),
  goal_completed: z.boolean(),
  confidence: z.number().min(0).max(100),
});

export const iterativeWorkflow = createWorkflow({
  id: "appium-iterative-workflow",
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
    goal_progress: z.number(),
    final_state: z.string(),
  }),
});

// Step 1: Get initial state
const getInitialStateStep = createStep({
  id: "get-initial-state",
  description: "Capture initial accessibility tree and take screenshot",
  inputSchema: z.object({}),
  outputSchema: z.object({ 
    pageSource: z.string(),
    screenshot_info: z.any().optional(),
  }),
  execute: async ({ runtimeContext }) => {
    const rc = (runtimeContext as RuntimeContext) || new RuntimeContext();
    
    // Get page source
    const psRes = await appiumTool.execute({ 
      context: { action: "get_page_source" }, 
      runtimeContext: rc 
    });
    
    // Take screenshot for debugging
    const screenshotRes = await appiumTool.execute({ 
      context: { action: "screenshot" }, 
      runtimeContext: rc 
    });
    
    const pageSource = typeof (psRes as any).result?.page_source === "string"
      ? (psRes as any).result.page_source
      : JSON.stringify((psRes as any).result ?? {});
    
    return { 
      pageSource,
      screenshot_info: (screenshotRes as any).result
    };
  },
});

// Step 2: Plan next action based on current state
const planNextActionStep = createStep({
  id: "plan-next-action",
  description: "Plan the next single action based on goal and current state",
  inputSchema: z.object({ 
    prompt: z.string(), 
    pageSource: z.string(),
    iteration: z.number(),
    previous_action_result: z.string().optional(),
  }),
  outputSchema: IterativePlanSchema,
  execute: async ({ inputData }) => {
    const contextMessage = inputData.previous_action_result 
      ? `Previous action result: ${inputData.previous_action_result}\n\n`
      : "";
    
    const planning = await plannerAgent.generate(
      [
        { role: "user", content: `Goal: ${inputData.prompt}` },
        { role: "user", content: `${contextMessage}Current accessibility tree:\n${inputData.pageSource.substring(0, 15000)}` },
        { role: "user", content: `This is iteration ${inputData.iteration}. Plan ONE specific action to move toward the goal. Include reasoning and progress assessment.` },
      ],
      {
        experimental_output: IterativePlanSchema,
        instructions: `Plan a single action that moves toward the goal. 

The action should include:
- Clear description of what to do
- Specific selector (prefer accessibility_id when available)
- Expected outcome after the action
- Optional fallback selectors if the primary fails

Provide reasoning for why this action is chosen and assess current progress.

Return only valid JSON matching the schema.`,
      }
    );
    
    return planning.object || {
      current_step: {
        description: "Unable to plan action",
        action: "get_page_source",
        selector: { strategy: "xpath", value: "//*" }
      },
      reasoning: "Failed to generate plan",
      progress_assessment: "No progress made"
    };
  },
});

// Step 3: Execute single action with retry logic
const executeActionStep = createStep({
  id: "execute-action",
  description: "Execute a single action with fallback options",
  inputSchema: z.object({
    action_plan: IterativePlanSchema,
  }),
  outputSchema: z.object({ 
    execution_result: z.string(),
    action_attempted: z.string(),
    selector_used: z.object({
      strategy: z.string(),
      value: z.string(),
    }),
    success: z.boolean(),
  }),
  execute: async ({ inputData, runtimeContext }) => {
    const rc = (runtimeContext as RuntimeContext) || new RuntimeContext();
    const { current_step } = inputData.action_plan;
    
    const selectorsToTry = [
      current_step.selector,
      ...(current_step.fallback_selectors || [])
    ];
    
    let lastError = "";
    let success = false;
    let selectorUsed = current_step.selector;
    
    for (const selector of selectorsToTry) {
      try {
        const toolInput: any = { 
          action: current_step.action,
          element: selector 
        };
        
        const result = await appiumTool.execute({ 
          context: toolInput, 
          runtimeContext: rc 
        });
        
        if ((result as any).success) {
          success = true;
          selectorUsed = selector;
          break;
        } else {
          lastError = (result as any).error || "Action failed";
        }
      } catch (error: any) {
        lastError = error.message || "Unknown error";
      }
      
      // Small delay between attempts
      await new Promise(r => setTimeout(r, 500));
    }
    
    // Add delay after action to let UI settle
    await new Promise(r => setTimeout(r, 1500));
    
    return {
      execution_result: success ? "Action completed successfully" : `Action failed: ${lastError}`,
      action_attempted: current_step.action,
      selector_used: selectorUsed,
      success,
    };
  },
});

// Step 4: Get updated state after action
const getUpdatedStateStep = createStep({
  id: "get-updated-state",
  description: "Get new accessibility tree after action",
  inputSchema: z.object({ 
    execution_result: z.string(),
    action_attempted: z.string(),
    selector_used: z.object({
      strategy: z.string(),
      value: z.string(),
    }),
    success: z.boolean(),
  }),
  outputSchema: z.object({ pageSource: z.string() }),
  execute: async ({ runtimeContext }) => {
    const rc = (runtimeContext as RuntimeContext) || new RuntimeContext();
    
    const res = await appiumTool.execute({ 
      context: { action: "get_page_source" }, 
      runtimeContext: rc 
    });
    
    const pageSource = typeof (res as any).result?.page_source === "string"
      ? (res as any).result.page_source
      : JSON.stringify((res as any).result ?? {});
    
    return { pageSource };
  },
});

// Step 5: Evaluate action outcome and goal progress
const evaluateProgressStep = createStep({
  id: "evaluate-progress",
  description: "Evaluate if action was successful and assess goal progress",
  inputSchema: z.object({
    prompt: z.string(),
    original_state: z.string(),
    new_state: z.string(),
    action_plan: IterativePlanSchema,
    execution_result: z.object({
      execution_result: z.string(),
      action_attempted: z.string(),
      success: z.boolean(),
    }),
  }),
  outputSchema: EvaluationSchema,
  execute: async ({ inputData }) => {
    const evaluation = await evaluationAgent.generate(
      [
        { role: "user", content: `Goal: ${inputData.prompt}` },
        { role: "user", content: `Planned Action: ${inputData.action_plan.current_step.description}` },
        { role: "user", content: `Expected Outcome: ${inputData.action_plan.current_step.expected_outcome || "Not specified"}` },
        { role: "user", content: `Execution Result: ${inputData.execution_result.execution_result}` },
        { role: "user", content: `State before action:\n${inputData.original_state.substring(0, 10000)}` },
        { role: "user", content: `State after action:\n${inputData.new_state.substring(0, 10000)}` },
      ],
      {
        experimental_output: EvaluationSchema,
        instructions: `Analyze the action outcome and goal progress:

1. **Action Success**: Did the action achieve its intended effect? Compare before/after states.
2. **Goal Progress**: What percentage progress toward the overall goal? (0-100)
3. **Current State**: Describe what's now visible and accessible.
4. **Issues**: Any problems or unexpected results?
5. **Next Recommendation**: What should be the next action?
6. **Goal Completion**: Is the overall goal now complete?
7. **Confidence**: How confident are you in this assessment? (0-100)

Be specific and actionable in your analysis. Look for concrete changes in the accessibility tree.`,
      }
    );
    
    return evaluation.object || {
      action_successful: false,
      goal_progress: 0,
      current_state_description: "Failed to evaluate state",
      issues_detected: ["Evaluation failed"],
      recommended_next_action: "Retry or get new page source",
      goal_completed: false,
      confidence: 0,
    };
  },
});

// Adapter steps for data flow
const prepareInitialStep = createStep({
  id: "prepare-initial",
  description: "Prepare initial data for first iteration",
  inputSchema: z.object({
    udid: z.string(),
    teamId: z.string(),
    bundleId: z.string(),
    deviceName: z.string().optional(),
    prompt: z.string(),
    maxIterations: z.number().int().positive().default(5),
  }),
  outputSchema: z.object({}),
  execute: async () => ({}),
});

const stateToPlanStep = createStep({
  id: "state-to-plan",
  description: "Prepare data for planning step",
  inputSchema: z.object({
    pageSource: z.string(),
    screenshot_info: z.any().optional(),
  }),
  outputSchema: z.object({
    prompt: z.string(),
    pageSource: z.string(),
    iteration: z.number(),
    previous_action_result: z.string().optional(),
  }),
  execute: async ({ inputData, getInitData }) => {
    const init = getInitData() as { prompt: string };
    return {
      prompt: init.prompt,
      pageSource: inputData.pageSource,
      iteration: 1,
    };
  },
});

const planToExecuteStep = createStep({
  id: "plan-to-execute",
  description: "Pass plan to execution",
  inputSchema: IterativePlanSchema,
  outputSchema: z.object({ action_plan: IterativePlanSchema }),
  execute: async ({ inputData }) => ({ action_plan: inputData }),
});

const prepareEvaluationStep = createStep({
  id: "prepare-evaluation",
  description: "Combine data for evaluation",
  inputSchema: z.object({
    pageSource: z.string(),
  }),
  outputSchema: z.object({
    prompt: z.string(),
    original_state: z.string(),
    new_state: z.string(),
    action_plan: IterativePlanSchema,
    execution_result: z.object({
      execution_result: z.string(),
      action_attempted: z.string(),
      success: z.boolean(),
    }),
  }),
  execute: async ({ inputData, getInitData }) => {
    const init = getInitData() as { prompt: string };
    // Note: This is a simplified version - you'll need to implement proper data flow
    // to access original_state, action_plan, and execution_result from previous steps
    return {
      prompt: init.prompt,
      original_state: "", // TODO: Access from workflow context
      new_state: inputData.pageSource,
      action_plan: {
        current_step: {
          description: "",
          action: "",
          selector: { strategy: "", value: "" }
        },
        reasoning: "",
        progress_assessment: ""
      }, // TODO: Access from workflow context
      execution_result: {
        execution_result: "",
        action_attempted: "",
        success: false,
      }, // TODO: Access from workflow context
    };
  },
});

// Build the workflow chain (single iteration for now)
export const iterativeWorkflowChained = iterativeWorkflow
  .then(prepareInitialStep)
  .then(getInitialStateStep)
  .then(stateToPlanStep)
  .then(planNextActionStep)
  .then(planToExecuteStep)
  .then(executeActionStep)
  .then(getUpdatedStateStep)
  .then(prepareEvaluationStep)
  .then(evaluateProgressStep)
  .commit();
