import { createWorkflow, createStep } from "@mastra/core/workflows";
import { z } from "zod";
import { plannerAgent } from "../agents/planner-agent";
import { evaluationAgent } from "../agents/evaluation-agent";
import { appiumTool } from "../tools/appium-tool";
import { RuntimeContext } from "@mastra/core/runtime-context";

// Enhanced schemas with support for meta selector (for tap_nearest_below)
const StrictSelectorSchema = z.object({
  strategy: z.enum([
    "accessibility_id",
    "xpath",
    "class_name",
    "id",
    "name",
    "tag_name",
    "partial_link_text",
    "link_text",
  ]),
  value: z.string(),
});

const MetaSelectorSchema = z.object({
  strategy: z.literal("meta"),
  // JSON string: { "anchor": { strategy, value }, "target": { strategy, value } }
  value: z.string(),
});

const AnySelectorSchema = z.union([StrictSelectorSchema, MetaSelectorSchema]);

const ActionSchema = z.object({
  description: z.string(),
  action: z.enum([
    "tap",
    "tap_nearest_below",
    "send_keys",
    "clear_and_send_keys",
    "scroll",
    "swipe",
    "wait",
    "get_page_source",
  ]),
  selector: AnySelectorSchema.nullable(),
  text: z.string().nullable(),
  expected_outcome: z.string(),
  fallback_selectors: z.array(AnySelectorSchema),
});

// (Removed unused IterationStateSchema to simplify the workflow)

export const smartIterativeWorkflow = createWorkflow({
  id: "appium-smart-iterative-workflow",
  inputSchema: z.object({
    udid: z.string(),
    teamId: z.string(),
    bundleId: z.string(),
    deviceName: z.string().optional(),
    prompt: z.string(),
    maxIterations: z.number().int().positive().default(10),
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
    maxIterations: z.number().int().positive().default(10),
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
- Always include expected_outcome describing what should happen
- Always include fallback_selectors array (can be empty if no fallbacks)

For text input actions:
- Prefer "send_keys" with the desired text (it will clear then type)
- If you must explicitly clear first, you may use "clear_and_send_keys"
- Always include the "text" field with the text to type

For tap_nearest_below:
- Use selector.strategy="meta" and selector.value as a JSON string with this shape:
  {"anchor": {"strategy": "accessibility_id" | "xpath" | "class_name" | "id" | "name" | "tag_name" | "partial_link_text" | "link_text", "value": "..."},
   "target": {"strategy": "accessibility_id" | "xpath" | "class_name" | "id" | "name" | "tag_name" | "partial_link_text" | "link_text", "value": "..."}}
  The tool will tap the nearest target element located below the anchor.

Common accessibility IDs in DoorDash:
- "metab_tabbarIdentifier" for Me tab
- "Settings" for Settings button
- "Manage Account" or "Manage_Account_Button" for account management
- "Last name" or "Last_Name_Field" for last name field

Return only valid JSON matching the schema.`,
          }
        );
        
        const actionPlan = planning.object;
        if (!actionPlan) {
          throw new Error("Failed to generate action plan");
        }
        
        console.log(`📋 Planned action: ${actionPlan.current_step.description}`);
        console.log(`💭 Reasoning: ${actionPlan.reasoning}`);
        
        // Step 2: Execute the planned action with proper handling
        console.log("⚡ Executing action...");
        let actionSuccess = false;
        let executionError = "";
        
        const action = actionPlan.current_step.action;
        
        if (action === "clear_and_send_keys") {
          // Prefer a single send_keys: Python clears then types
          if (!actionPlan.current_step.selector) {
            throw new Error("clear_and_send_keys requires a selector");
          }
          const sendResult = await appiumTool.execute({
            context: {
              action: "send_keys",
              element: actionPlan.current_step.selector as any,
              text: actionPlan.current_step.text || "",
            },
            runtimeContext: rc,
          });
          actionSuccess = (sendResult as any).success;
          if (!actionSuccess) {
            executionError = (sendResult as any).error || "Failed to send keys";
          }

        } else if (action === "tap_nearest_below") {
          // Use meta selector (like agentic workflow)
          const metaCandidate = [
            actionPlan.current_step.selector,
            ...(actionPlan.current_step.fallback_selectors ?? []),
          ].find((s: any) => s && s.strategy === "meta") as { strategy: "meta"; value: string } | undefined;

          if (!metaCandidate) {
            executionError = "tap_nearest_below requires selector.strategy=\"meta\" with anchor/target JSON";
            actionSuccess = false;
          } else {
            try {
              const payload = JSON.parse(metaCandidate.value || "{}");
              const toolInput: any = {
                action: "tap_nearest_below",
                anchorElement: payload.anchor,
                targetElement: payload.target,
              };
              const result = await appiumTool.execute({ context: toolInput, runtimeContext: rc });
              actionSuccess = (result as any).success;
              if (!actionSuccess) {
                executionError = (result as any).error || "tap_nearest_below failed";
              }
            } catch (err: any) {
              executionError = `Invalid meta JSON for tap_nearest_below: ${err?.message || err}`;
              actionSuccess = false;
            }
          }
          
        } else if (action === "scroll") {
          // Handle scroll action
          const result = await appiumTool.execute({
            context: {
              action: "scroll",
              element: (actionPlan.current_step.selector as any),
              direction: "down",
              distance: 300,
            },
            runtimeContext: rc
          });
          actionSuccess = (result as any).success;
          if (!actionSuccess) {
            executionError = (result as any).error || "Scroll failed";
          }
          
        } else if (action === "send_keys") {
          // Handle regular send_keys
          if (!actionPlan.current_step.selector || !actionPlan.current_step.text) {
            executionError = "send_keys requires both selector and text";
          } else {
            const result = await appiumTool.execute({
              context: {
                action: "send_keys",
                element: actionPlan.current_step.selector as any,
                text: actionPlan.current_step.text
              },
              runtimeContext: rc
            });
            actionSuccess = (result as any).success;
            if (!actionSuccess) {
              executionError = (result as any).error || "Send keys failed";
            }
          }
          
        } else if (action === "wait") {
          // Simple wait action
          await new Promise(r => setTimeout(r, 2000));
          actionSuccess = true;
          
        } else {
          // Default tap or other actions
          const selectorsToTry = ([
            actionPlan.current_step.selector,
            ...(actionPlan.current_step.fallback_selectors ?? []),
          ] as Array<any>)
            .filter(Boolean)
            // Exclude meta for non-meta actions
            .filter((s) => s.strategy !== "meta");
          
          for (const selector of selectorsToTry) {
            try {
              const toolInput: any = { 
                action: action,
                element: selector as any,
              };
              
              const result = await appiumTool.execute({ 
                context: toolInput, 
                runtimeContext: rc 
              });
              
              if ((result as any).success) {
                actionSuccess = true;
                console.log(`✅ Action executed successfully using selector: ${selector?.strategy}="${selector?.value}"`);
                break;
              } else {
                executionError = (result as any).error || "Action failed";
                console.log(`❌ Action failed with selector ${selector?.strategy}="${selector?.value}": ${executionError}`);
              }
            } catch (error: any) {
              executionError = error.message || "Unknown error";
              console.log(`❌ Exception with selector ${selector?.strategy}="${selector?.value}": ${executionError}`);
            }
            
            // Small delay between attempts
            await new Promise(r => setTimeout(r, 500));
          }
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
            { role: "user", content: `Expected Outcome: ${actionPlan.current_step.expected_outcome}` },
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
            instructions: `Analyze the action outcome and overall goal progress.

For the DoorDash last name change goal, check if:
1. We've navigated to the Me tab
2. We've opened Settings
3. We've clicked on Manage Account
4. We've found and selected the Last Name field
5. We've successfully changed the text from "Martins" to "Amaral"
6. The change has been saved (if save button exists)

Progress milestones:
- 20%: Me tab opened
- 40%: Settings opened
- 60%: Manage Account opened
- 80%: Last Name field selected
- 90%: Text changed to "Amaral"
- 100%: Change saved or confirmed

Be specific about what changed between the before/after states.`,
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
        
        if (goalProgress === 0 && currentIteration >= 3) {
          console.log("⚠️  No progress made after 3 iterations, may need manual intervention");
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
            : currentPageSource;
        } catch {
          // Keep previous page source if this fails too
        }
      }
    }
    
    // Final evaluation
    const finalReport = goalCompleted 
      ? `✅ Goal successfully completed in ${currentIteration} iterations. Final progress: ${goalProgress}%`
      : `⏰ Reached maximum iterations (${maxIterations}). Final progress: ${goalProgress}%`;
    
    console.log(`\n📋 Final Report: ${finalReport}`);
    console.log(`📜 Action History:`);
    actionHistory.forEach((action, idx) => console.log(`  ${idx + 1}. ${action}`));
    
    return {
      success: goalCompleted || goalProgress >= 80,
      report: finalReport,
      iterations: currentIteration,
      goal_progress: goalProgress,
      final_state: currentPageSource.substring(0, 1000),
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
    maxIterations: z.number().int().positive().default(10),
  }),
  outputSchema: z.object({
    udid: z.string(),
    teamId: z.string(),
    bundleId: z.string(),
    deviceName: z.string().optional(),
    prompt: z.string(),
    maxIterations: z.number().int().positive().default(10),
  }),
  execute: async ({ inputData }) => inputData,
});

export const smartIterativeWorkflowChained = smartIterativeWorkflow
  .then(passthroughStep)
  .then(iterativeExecutionStep)
  .commit();