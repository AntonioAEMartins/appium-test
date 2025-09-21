import { createWorkflow, createStep } from "@mastra/core/workflows";
import { z } from "zod";
import { plannerAgent } from "../agents/planner-agent";
import { evaluationAgent } from "../agents/evaluation-agent";
import { recoveryAgent } from "../agents/recovery-agent";
import { appiumTool } from "../tools/appium-tool";
import { RuntimeContext } from "@mastra/core/runtime-context";
import { AppMapLogger } from "../utils/app-map-logger";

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

const StepValidationSchema = z.object({
  action_successful: z.boolean(),
  current_state_description: z.string(),
  is_on_track: z.boolean(),
  issues_detected: z.array(z.string()),
  needs_recovery: z.boolean(),
  confidence: z.number().min(0).max(100),
});

const RecoveryPlanSchema = z.object({
  issue: z.string(),
  current_state: z.string(),
  recovery_steps: z.array(ActionSchema),
  confidence: z.number().min(0).max(100),
});

export const enhancedAgenticWorkflow = createWorkflow({
  id: "appium-enhanced-agentic-workflow",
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
    action_history: z.array(z.string()),
  }),
});

// Main enhanced execution step with validation and recovery
const enhancedExecutionStep = createStep({
  id: "enhanced-execution",
  description: "Execute plan with state validation and recovery logic",
  inputSchema: z.object({
    udid: z.string(),
    teamId: z.string(),
    bundleId: z.string(),
    deviceName: z.string().optional(),
    prompt: z.string(),
    maxIterations: z.number().int().positive(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    report: z.string(),
    iterations: z.number().int(),
    goal_progress: z.number(),
    action_history: z.array(z.string()),
  }),
  execute: async ({ inputData, runtimeContext }) => {
    const rc = (runtimeContext as RuntimeContext) || new RuntimeContext();
    const { prompt, maxIterations } = inputData;
    const logger = new AppMapLogger({
      goal: prompt,
      udid: (rc.get("udid") as string) || "unknown",
      bundleId: (rc.get("bundleId") as string) || "unknown",
      deviceName: (rc.get("deviceName") as string) || undefined,
    });
    
    let currentIteration = 0;
    let goalCompleted = false;
    let goalProgress = 0;
    let actionHistory: string[] = [];
    
    console.log(`🚀 Enhanced Agentic Workflow starting for: "${prompt}"`);
    console.log(`📱 Device: ${inputData.udid}`);
    console.log(`🎯 Max Iterations: ${maxIterations}`);
    
    // Get initial state
    console.log("\n🔍 Getting initial app state...");
    let currentPageSource = "";
    try {
      const initialStateRes = await appiumTool.execute({ 
        context: { action: "get_page_source" }, 
        runtimeContext: rc 
      });
      currentPageSource = typeof (initialStateRes as any).result?.page_source === "string"
        ? (initialStateRes as any).result.page_source
        : JSON.stringify((initialStateRes as any).result ?? {});
        
      // Take initial screenshot for debugging
      await appiumTool.execute({ 
        context: { action: "screenshot" }, 
        runtimeContext: rc 
      });
      
      console.log("✅ Initial state captured");
    } catch (error: any) {
      return {
        success: false,
        report: `Failed to get initial state: ${error.message}`,
        iterations: 0,
        goal_progress: 0,
        action_history: [`ERROR: Failed to get initial state - ${error.message}`],
      };
    }
    
    while (currentIteration < maxIterations && !goalCompleted) {
      currentIteration++;
      console.log(`\n🔄 === Iteration ${currentIteration}/${maxIterations} ===`);
      
      try {
        // Step 1: Plan next action based on current state and goal
        console.log("🧠 Planning next action...");
        const planning = await plannerAgent.generate(
          [
            { role: "user", content: `Goal: ${prompt}` },
            { role: "user", content: `Current accessibility tree:\n${currentPageSource.substring(0, 15000)}` },
            { role: "user", content: `This is iteration ${currentIteration}. Plan ONE specific action to move toward the goal. Include expected outcome and fallback options.` },
          ],
          {
            experimental_output: z.object({
              current_step: ActionSchema,
              reasoning: z.string(),
              progress_assessment: z.string(),
            }),
            instructions: `Plan the next single action toward the goal.

The action should:
- Move us closer to completing: "${prompt}"
- Be specific and actionable
- Include expected outcome
- Have fallback selectors if possible
- Consider the current app state

Return only valid JSON matching the schema.`,
          }
        );
        
        const actionPlan = planning.object;
        if (!actionPlan) {
          throw new Error("Failed to generate action plan");
        }
        
        console.log(`📋 Planned Action: ${actionPlan.current_step.description}`);
        console.log(`💭 Reasoning: ${actionPlan.reasoning}`);
        
        const originalPageSource = currentPageSource;
        
        // Step 2: Execute the planned action with retry logic
        console.log("⚡ Executing action...");
        let actionSuccess = false;
        let actionError = "";
        let selectorUsed: { strategy: string; value: string } | undefined;
        
        const selectorsToTry = [
          actionPlan.current_step.selector,
          ...(actionPlan.current_step.fallback_selectors || [])
        ];
        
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
              console.log(`✅ Action executed successfully with: ${selector.strategy}="${selector.value}"`);
              break;
            } else {
              actionError = (result as any).error || "Action failed";
              console.log(`❌ Action failed with ${selector.strategy}="${selector.value}": ${actionError}`);
            }
          } catch (error: any) {
            actionError = error.message || "Unknown error";
            console.log(`❌ Exception with ${selector.strategy}="${selector.value}": ${actionError}`);
          }
          
          await new Promise(r => setTimeout(r, 500));
        }
        
        // Record action
        const actionRecord = `Iteration ${currentIteration}: ${actionPlan.current_step.description} - ${actionSuccess ? 'SUCCESS' : `FAILED: ${actionError}`}`;
        actionHistory.push(actionRecord);
        
        // Wait for UI to settle
        await new Promise(r => setTimeout(r, 2000));
        
        // Step 3: Get updated state and validate
        console.log("📸 Capturing new state...");
        const newStateRes = await appiumTool.execute({ 
          context: { action: "get_page_source" }, 
          runtimeContext: rc 
        });
        
        const newPageSource = typeof (newStateRes as any).result?.page_source === "string"
          ? (newStateRes as any).result.page_source
          : JSON.stringify((newStateRes as any).result ?? {});
        
        // Take screenshot after action
        const screenshotRes = await appiumTool.execute({ 
          context: { action: "screenshot" }, 
          runtimeContext: rc 
        });
        const screenshotPath = (screenshotRes as any).result?.screenshot_path as string | undefined;
        
        // Step 4: Validate the action result
        console.log("🔍 Validating action result...");
        const validation = await evaluationAgent.generate(
          [
            { role: "user", content: `Goal: ${prompt}` },
            { role: "user", content: `Planned Action: ${actionPlan.current_step.description}` },
            { role: "user", content: `Expected Outcome: ${actionPlan.current_step.expected_outcome || "Not specified"}` },
            { role: "user", content: `Action Success: ${actionSuccess ? "YES" : "NO - " + actionError}` },
            { role: "user", content: `State BEFORE action:\n${originalPageSource.substring(0, 8000)}` },
            { role: "user", content: `State AFTER action:\n${newPageSource.substring(0, 8000)}` },
          ],
          {
            experimental_output: StepValidationSchema,
            instructions: `Validate if the action had the intended effect and we're on track toward the goal.

Analyze:
1. **Action Success**: Did the action achieve its intended effect?
2. **Current State**: What screen/context are we in now?  
3. **Goal Tracking**: Are we moving toward: "${prompt}"?
4. **Issues**: Any unexpected results, wrong screens, or problems?
5. **Recovery Need**: Do we need to recover from a mistake?

Compare the before/after accessibility trees to see actual changes.`,
          }
        );
        
        const validationResult = validation.object;
        if (!validationResult) {
          throw new Error("Failed to validate action");
        }
        
        console.log(`📊 Action Validation: ${validationResult.action_successful ? 'SUCCESS' : 'FAILED'}`);
        console.log(`🎯 On Track: ${validationResult.is_on_track ? 'YES' : 'NO'}`);
        console.log(`📋 Current State: ${validationResult.current_state_description}`);
        
        if (validationResult.issues_detected.length > 0) {
          console.log(`⚠️  Issues Detected: ${validationResult.issues_detected.join(", ")}`);
        }
        
        // Persist iteration app map/log
        logger.writeIteration({
          iteration: currentIteration,
          goal: prompt,
          timestamp: new Date().toISOString(),
          plan: actionPlan,
          actionRecord,
          screenTypeBefore: "", // can be inferred by evaluation if needed
          screenTypeAfter: validationResult.current_state_description,
          evaluation: validationResult,
          beforePageSource: originalPageSource,
          afterPageSource: newPageSource,
          artifacts: { screenshotPath },
        });

        // Step 5: Handle recovery if needed
        if (validationResult.needs_recovery && !validationResult.is_on_track) {
          console.log("🔧 Recovery needed - generating recovery plan...");
          // First, try a quick navigate_back to undo wrong navigation
          try {
            console.log("↩️  Attempting quick back navigation...");
            const backRes = await appiumTool.execute({
              context: { action: "navigate_back" },
              runtimeContext: rc,
            });
            if ((backRes as any).success) {
              // Allow UI to settle and capture state
              await new Promise(r => setTimeout(r, 1500));
              const backStateRes = await appiumTool.execute({
                context: { action: "get_page_source" },
                runtimeContext: rc,
              });
              const backPageSource = typeof (backStateRes as any).result?.page_source === "string"
                ? (backStateRes as any).result.page_source
                : JSON.stringify((backStateRes as any).result ?? {});
              currentPageSource = backPageSource;
              logger.writeIteration({
                iteration: currentIteration,
                goal: prompt,
                timestamp: new Date().toISOString(),
                actionRecord: `Auto recovery: navigate_back`,
                screenTypeAfter: "After navigate_back",
                afterPageSource: currentPageSource,
                artifacts: {},
              });
              // Skip generating recovery plan this cycle; continue loop
              continue;
            }
          } catch {}
          
          const recovery = await recoveryAgent.generate(
            [
              { role: "user", content: `Goal: ${prompt}` },
              { role: "user", content: `Intended Action: ${actionPlan.current_step.description}` },
              { role: "user", content: `What Actually Happened: ${validationResult.current_state_description}` },
              { role: "user", content: `Issues: ${validationResult.issues_detected.join(", ")}` },
              { role: "user", content: `Current Accessibility Tree:\n${newPageSource.substring(0, 12000)}` },
            ],
            {
              experimental_output: RecoveryPlanSchema,
              instructions: `We're off track from our goal. Provide a recovery plan to get back on course.

Look for common recovery options:
- Close/Dismiss buttons for modals or pop-ups
- Back buttons or navigation
- Correct tab navigation
- Return to home/main screen options

Provide specific actionable steps to recover and continue toward the goal.`,
            }
          );
          
          const recoveryPlan = recovery.object;
          if (recoveryPlan && recoveryPlan.recovery_steps.length > 0) {
            console.log(`🩹 Recovery Plan: ${recoveryPlan.issue}`);
            console.log(`📍 Current State: ${recoveryPlan.current_state}`);
            
            // Execute recovery steps
            for (const recoveryStep of recoveryPlan.recovery_steps) {
              console.log(`🔧 Recovery Step: ${recoveryStep.description}`);
              
              try {
                const recoveryInput: any = { 
                  action: recoveryStep.action,
                  element: recoveryStep.selector 
                };
                
                const recoveryResult = await appiumTool.execute({ 
                  context: recoveryInput, 
                  runtimeContext: rc 
                });
                
                if ((recoveryResult as any).success) {
                  console.log("✅ Recovery step successful");
                  actionHistory.push(`Recovery: ${recoveryStep.description} - SUCCESS`);
                } else {
                  console.log(`❌ Recovery step failed: ${(recoveryResult as any).error}`);
                  actionHistory.push(`Recovery: ${recoveryStep.description} - FAILED`);
                }
                
                await new Promise(r => setTimeout(r, 1500));
              } catch (error: any) {
                console.log(`❌ Recovery step error: ${error.message}`);
                actionHistory.push(`Recovery: ${recoveryStep.description} - ERROR`);
              }
            }
            
            // Get updated state after recovery
            const recoveredStateRes = await appiumTool.execute({ 
              context: { action: "get_page_source" }, 
              runtimeContext: rc 
            });
            
            currentPageSource = typeof (recoveredStateRes as any).result?.page_source === "string"
              ? (recoveredStateRes as any).result.page_source
              : JSON.stringify((recoveredStateRes as any).result ?? {});
              
            console.log("🔄 State updated after recovery");
            // Log post-recovery state snapshot
            logger.writeIteration({
              iteration: currentIteration,
              goal: prompt,
              timestamp: new Date().toISOString(),
              plan: { recoveryPlan },
              actionRecord: `Recovery executed for iteration ${currentIteration}`,
              screenTypeAfter: "Post-recovery",
              afterPageSource: currentPageSource,
              artifacts: {},
            });
          }
        } else {
          // Update current state for next iteration
          currentPageSource = newPageSource;
        }
        
        // Step 6: Check overall goal progress
        console.log("🎯 Evaluating overall goal progress...");
        const goalEvaluation = await evaluationAgent.generate(
          [
            { role: "user", content: `Goal: ${prompt}` },
            { role: "user", content: `Current State:\n${currentPageSource.substring(0, 10000)}` },
            { role: "user", content: `Action History:\n${actionHistory.join("\n")}` },
          ],
          {
            experimental_output: z.object({
              goal_completed: z.boolean(),
              goal_progress: z.number().min(0).max(100),
              current_state_description: z.string(),
              next_recommendation: z.string(),
            }),
            instructions: `Evaluate overall progress toward the goal: "${prompt}"

Consider:
- How much of the goal is complete? (0-100%)
- Is the goal fully achieved?
- What should happen next?

Be specific about current state and progress.`,
          }
        );
        
        const goalResult = goalEvaluation.object;
        if (goalResult) {
          goalProgress = goalResult.goal_progress;
          goalCompleted = goalResult.goal_completed;
          
          console.log(`📈 Goal Progress: ${goalProgress}%`);
          console.log(`🏁 Goal Completed: ${goalCompleted ? 'YES' : 'NO'}`);
          console.log(`📍 Current State: ${goalResult.current_state_description}`);
          
          if (goalCompleted) {
            console.log("🎉 Goal successfully completed!");
            break;
          }
          
          if (goalProgress === 0 && currentIteration >= 3) {
            console.log("⚠️  No progress after 3 iterations - may need manual intervention");
          }
        }
        
      } catch (error: any) {
        console.error(`❌ Error in iteration ${currentIteration}:`, error.message);
        actionHistory.push(`Iteration ${currentIteration}: ERROR - ${error.message}`);
        
        // Try to recover current state even after error
        try {
          const errorStateRes = await appiumTool.execute({ 
            context: { action: "get_page_source" }, 
            runtimeContext: rc 
          });
          currentPageSource = typeof (errorStateRes as any).result?.page_source === "string"
            ? (errorStateRes as any).result.page_source
            : currentPageSource;
        } catch {
          // Keep previous state if this fails too
        }
      }
    }
    
    // Final results
    const finalReport = goalCompleted 
      ? `✅ Goal successfully completed in ${currentIteration} iterations. Progress: ${goalProgress}%`
      : `⏰ Reached maximum iterations (${maxIterations}). Final progress: ${goalProgress}%`;
    
    console.log(`\n📋 Final Report: ${finalReport}`);
    console.log(`📜 Action History:`);
    actionHistory.forEach((action, idx) => console.log(`  ${idx + 1}. ${action}`));
    // Write summary
    logger.finalize({ completed: goalCompleted, finalReport, goalProgress });
    
    return {
      success: goalCompleted || goalProgress >= 80,
      report: finalReport,
      iterations: currentIteration,
      goal_progress: goalProgress,
      action_history: actionHistory,
    };
  },
});

// Simple passthrough step
const passthroughStep = createStep({
  id: "passthrough-enhanced",
  description: "Pass input data to enhanced execution",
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
    maxIterations: z.number().int().positive(),
  }),
  execute: async ({ inputData }) => inputData,
});

export const enhancedAgenticWorkflowChained = enhancedAgenticWorkflow
  .then(passthroughStep)
  .then(enhancedExecutionStep)
  .commit();
