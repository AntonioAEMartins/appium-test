import { createWorkflow, createStep } from "@mastra/core/workflows";
import { z } from "zod";
import { plannerAgent } from "../agents/planner-agent";
import { evaluationAgent } from "../agents/evaluation-agent";
import { appiumTool } from "../tools/appium-tool";
import { RuntimeContext } from "@mastra/core/runtime-context";

// Enhanced schemas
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

const IterationStateSchema = z.object({
  iteration: z.number(),
  pageSource: z.string(),
  goal_progress: z.number(),
  last_action_result: z.string().optional(),
  issues_detected: z.array(z.string()).optional(),
  goal_completed: z.boolean(),
});

export const smartIterativeWorkflow = createWorkflow({
  id: "appium-smart-iterative-workflow",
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
    action_history: z.array(z.string()),
  }),
});

// Main iterative step that handles the entire loop
const iterativeExecutionStep = createStep({
  id: "iterative-execution",
  description: "Execute iterative actions until goal is achieved or max iterations reached",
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
    action_history: z.array(z.string()),
  }),
  execute: async ({ inputData, runtimeContext }) => {
    const rc = (runtimeContext as RuntimeContext) || new RuntimeContext();
    const { prompt, maxIterations } = inputData;
    
    let currentIteration = 0;
    let goalCompleted = false;
    let goalProgress = 0;
    let actionHistory: string[] = [];
    let currentPageSource = "";
    let lastActionResult = "";
    let issues: string[] = [];
    
    // Get initial state
    console.log("🔍 Getting initial state...");
    const initialStateRes = await appiumTool.execute({ 
      context: { action: "get_page_source" }, 
      runtimeContext: rc 
    });
    
    currentPageSource = typeof (initialStateRes as any).result?.page_source === "string"
      ? (initialStateRes as any).result.page_source
      : JSON.stringify((initialStateRes as any).result ?? {});
    
    // Take initial screenshot
    await appiumTool.execute({ 
      context: { action: "screenshot" }, 
      runtimeContext: rc 
    });
    
    console.log(`📱 Initial state captured. Starting iterative execution for goal: "${prompt}"`);
    
    while (currentIteration < maxIterations && !goalCompleted) {
      currentIteration++;
      console.log(`\n🔄 Iteration ${currentIteration}/${maxIterations}`);
      
      try {
        // Step 1: Plan next action based on current state
        console.log("🧠 Planning next action...");
        const contextMessage = lastActionResult ? `Previous action result: ${lastActionResult}\n\n` : "";
        const issuesMessage = issues.length > 0 ? `Issues from previous iterations: ${issues.join(", ")}\n\n` : "";
        
        const planningPrompt = `${contextMessage}${issuesMessage}Current accessibility tree:\n${currentPageSource.substring(0, 15000)}`;
        
        const planning = await plannerAgent.generate(
          [
            { role: "user", content: `Goal: ${prompt}` },
            { role: "user", content: planningPrompt },
            { role: "user", content: `This is iteration ${currentIteration}. Plan ONE specific action to move toward the goal. Current progress: ${goalProgress}%` },
          ],
          {
            experimental_output: z.object({
              current_step: ActionSchema,
              reasoning: z.string(),
              progress_assessment: z.string(),
            }),
            instructions: `Based on the current state and goal, plan the next single action.

Consider:
- What elements are currently visible and interactive
- What navigation or interaction is needed to reach the goal
- Any issues from previous attempts
- Current progress toward the goal

The action should:
- Be specific and actionable
- Use the best available selector (prefer accessibility_id)
- Include expected outcome
- Have fallback selectors if possible

Return only valid JSON matching the schema.`,
          }
        );
        
        const actionPlan = planning.object;
        if (!actionPlan) {
          throw new Error("Failed to generate action plan");
        }
        
        console.log(`📋 Planned action: ${actionPlan.current_step.description}`);
        console.log(`💭 Reasoning: ${actionPlan.reasoning}`);
        
        // Step 2: Execute the planned action with retry logic
        console.log("⚡ Executing action...");
        const selectorsToTry = [
          actionPlan.current_step.selector,
          ...(actionPlan.current_step.fallback_selectors || [])
        ];
        
        let actionSuccess = false;
        let selectorUsed = actionPlan.current_step.selector;
        let executionError = "";
        
        for (const selector of selectorsToTry) {
          try {
            const toolInput: any = { 
              action: actionPlan.current_step.action,
              element: selector 
            };
            
            const result = await appiumTool.execute({ 
              context: toolInput, 
              runtimeContext: rc 
            });
            
            if ((result as any).success) {
              actionSuccess = true;
              selectorUsed = selector;
              console.log(`✅ Action executed successfully using selector: ${selector.strategy}="${selector.value}"`);
              break;
            } else {
              executionError = (result as any).error || "Action failed";
              console.log(`❌ Action failed with selector ${selector.strategy}="${selector.value}": ${executionError}`);
            }
          } catch (error: any) {
            executionError = error.message || "Unknown error";
            console.log(`❌ Exception with selector ${selector.strategy}="${selector.value}": ${executionError}`);
          }
          
          // Small delay between attempts
          await new Promise(r => setTimeout(r, 500));
        }
        
        // Record action in history
        const actionRecord = `Iteration ${currentIteration}: ${actionPlan.current_step.description} - ${actionSuccess ? 'SUCCESS' : `FAILED: ${executionError}`}`;
        actionHistory.push(actionRecord);
        
        // Wait for UI to settle
        await new Promise(r => setTimeout(r, 1500));
        
        // Step 3: Get updated state
        console.log("📸 Capturing updated state...");
        const updatedStateRes = await appiumTool.execute({ 
          context: { action: "get_page_source" }, 
          runtimeContext: rc 
        });
        
        const newPageSource = typeof (updatedStateRes as any).result?.page_source === "string"
          ? (updatedStateRes as any).result.page_source
          : JSON.stringify((updatedStateRes as any).result ?? {});
        
        // Take screenshot for debugging
        await appiumTool.execute({ 
          context: { action: "screenshot" }, 
          runtimeContext: rc 
        });
        
        // Step 4: Evaluate progress
        console.log("🔍 Evaluating progress...");
        const evaluation = await evaluationAgent.generate(
          [
            { role: "user", content: `Goal: ${prompt}` },
            { role: "user", content: `Planned Action: ${actionPlan.current_step.description}` },
            { role: "user", content: `Expected Outcome: ${actionPlan.current_step.expected_outcome || "Not specified"}` },
            { role: "user", content: `Action Success: ${actionSuccess ? "YES" : "NO - " + executionError}` },
            { role: "user", content: `Previous State:\n${currentPageSource.substring(0, 8000)}` },
            { role: "user", content: `Current State:\n${newPageSource.substring(0, 8000)}` },
          ],
          {
            experimental_output: z.object({
              action_successful: z.boolean(),
              goal_progress: z.number().min(0).max(100),
              current_state_description: z.string(),
              issues_detected: z.array(z.string()),
              recommended_next_action: z.string(),
              goal_completed: z.boolean(),
              confidence: z.number().min(0).max(100),
            }),
            instructions: `Analyze the action outcome and overall goal progress:

1. **Action Evaluation**: Did the action achieve its intended effect? Look for concrete changes in the UI.
2. **Goal Progress**: What percentage of the overall goal is now complete? (0-100)
3. **Current State**: Describe what's currently visible and accessible.
4. **Issues**: Any problems, dead ends, or unexpected results?
5. **Next Recommendation**: What should be the next action to continue progress?
6. **Goal Completion**: Is the overall goal now fully achieved?
7. **Confidence**: How confident are you in this assessment?

Compare the before/after accessibility trees carefully. Look for:
- New screens, tabs, or sections that appeared
- UI elements that became visible/invisible
- Navigation changes (back buttons, breadcrumbs, etc.)
- Content that matches the goal requirements`,
          }
        );
        
        const evalResult = evaluation.object;
        if (!evalResult) {
          throw new Error("Failed to evaluate progress");
        }
        
        // Update state
        goalProgress = evalResult.goal_progress;
        goalCompleted = evalResult.goal_completed;
        currentPageSource = newPageSource;
        lastActionResult = `Action ${actionSuccess ? 'succeeded' : 'failed'}. Progress: ${goalProgress}%. ${evalResult.current_state_description}`;
        issues = evalResult.issues_detected;
        
        console.log(`📊 Progress: ${goalProgress}% | Goal Completed: ${goalCompleted ? 'YES' : 'NO'}`);
        console.log(`🎯 Current State: ${evalResult.current_state_description}`);
        
        if (evalResult.issues_detected.length > 0) {
          console.log(`⚠️  Issues: ${evalResult.issues_detected.join(", ")}`);
        }
        
        if (goalCompleted) {
          console.log("🎉 Goal completed successfully!");
          break;
        }
        
        if (goalProgress === 0 && currentIteration >= 2) {
          console.log("⚠️  No progress made after 2 iterations, continuing but may need intervention");
        }
        
      } catch (error: any) {
        console.error(`❌ Error in iteration ${currentIteration}:`, error.message);
        actionHistory.push(`Iteration ${currentIteration}: ERROR - ${error.message}`);
        lastActionResult = `Error: ${error.message}`;
        
        // Try to get current state even after error
        try {
          const errorStateRes = await appiumTool.execute({ 
            context: { action: "get_page_source" }, 
            runtimeContext: rc 
          });
          currentPageSource = typeof (errorStateRes as any).result?.page_source === "string"
            ? (errorStateRes as any).result.page_source
            : currentPageSource; // Keep previous state if failed
        } catch {
          // Keep previous page source if this fails too
        }
      }
    }
    
    // Final evaluation
    const finalReport = goalCompleted 
      ? `✅ Goal successfully completed in ${currentIteration} iterations. Final progress: ${goalProgress}%`
      : `⏰ Reached maximum iterations (${maxIterations}) or stopped. Final progress: ${goalProgress}%`;
    
    console.log(`\n📋 Final Report: ${finalReport}`);
    console.log(`📜 Action History:`);
    actionHistory.forEach((action, idx) => console.log(`  ${idx + 1}. ${action}`));
    
    return {
      success: goalCompleted || goalProgress >= 80, // Consider 80%+ progress as success
      report: finalReport,
      iterations: currentIteration,
      goal_progress: goalProgress,
      final_state: currentPageSource.substring(0, 1000), // Truncate for output
      action_history: actionHistory,
    };
  },
});

// Simple wrapper to pass input directly to the main step
const passthroughStep = createStep({
  id: "passthrough",
  description: "Pass input data to iterative execution",
  inputSchema: z.object({
    udid: z.string(),
    teamId: z.string(),
    bundleId: z.string(),
    deviceName: z.string().optional(),
    prompt: z.string(),
    maxIterations: z.number().int().positive().default(5),
  }),
  outputSchema: z.object({
    udid: z.string(),
    teamId: z.string(),
    bundleId: z.string(),
    deviceName: z.string().optional(),
    prompt: z.string(),
    maxIterations: z.number().int().positive().default(5),
  }),
  execute: async ({ inputData }) => inputData,
});

export const smartIterativeWorkflowChained = smartIterativeWorkflow
  .then(passthroughStep)
  .then(iterativeExecutionStep)
  .commit();
