
import { Mastra } from '@mastra/core/mastra';
import { registerApiRoute } from '@mastra/core/server';
import { PinoLogger } from '@mastra/loggers';
import { LibSQLStore } from '@mastra/libsql';
import { agenticWorkflowChained as agenticWorkflow } from './workflows/agentic-workflow';
import { smartIterativeWorkflowChained as smartIterativeWorkflow } from './workflows/smart-iterative-workflow';
import { enhancedAgenticWorkflowChained as enhancedAgenticWorkflow } from './workflows/enhanced-agentic-workflow';
import { plannerAgent } from './agents/planner-agent';
import { executionAgent } from './agents/execution-agent';
import { evaluationAgent } from './agents/evaluation-agent';
import { recoveryAgent } from './agents/recovery-agent';

export const mastra = new Mastra({
  workflows: { agenticWorkflow, smartIterativeWorkflow, enhancedAgenticWorkflow },
  agents: { plannerAgent, executionAgent, evaluationAgent, recoveryAgent },
  storage: new LibSQLStore({
    url: ':memory:',
  }),
  logger: new PinoLogger({
    name: 'Mastra',
    level: 'info',
  }),
  server: {
    port: 4111,
    apiRoutes: [
      registerApiRoute('/healthz', {
        method: 'GET',
        handler: async (c) => c.json({ ok: true }),
      }),
      registerApiRoute('/run-agentic', {
        method: 'POST',
        handler: async (c) => {
          const body = await c.req.json();
          const { udid, teamId, bundleId, deviceName, prompt, maxIterations = 3, maxPageSourceSize } = body || {};
          
          // Validate required parameters
          if (!udid || !teamId || !bundleId || !prompt) {
            return c.json({ 
              error: "Missing required parameters: udid, teamId, bundleId, prompt" 
            }, 400);
          }

          // Set up runtime context with device parameters (required by appium tool)
          const { RuntimeContext } = await import('@mastra/core/runtime-context');
          const runtimeContext = new RuntimeContext();
          runtimeContext.set("udid", udid);
          runtimeContext.set("teamId", teamId);
          runtimeContext.set("bundleId", bundleId);
          if (deviceName) runtimeContext.set("deviceName", deviceName);
          if (maxPageSourceSize) runtimeContext.set("maxPageSourceSize", maxPageSourceSize);
          runtimeContext.set("toolTimeoutMs", 0); // Infinite timeout

          const run = await c.get('mastra').getWorkflow('agenticWorkflow').createRunAsync();
          const result = await run.start({ 
            inputData: { udid, teamId, bundleId, deviceName, prompt, maxIterations },
            runtimeContext 
          });
          return c.json(result);
        },
      }),
      registerApiRoute('/run-smart-iterative', {
        method: 'POST',
        handler: async (c) => {
          const body = await c.req.json();
          const { udid, teamId, bundleId, deviceName, prompt, maxIterations = 5, maxPageSourceSize } = body || {};
          
          // Validate required parameters
          if (!udid || !teamId || !bundleId || !prompt) {
            return c.json({ 
              error: "Missing required parameters: udid, teamId, bundleId, prompt" 
            }, 400);
          }

          // Set up runtime context with device parameters (required by appium tool)
          const { RuntimeContext } = await import('@mastra/core/runtime-context');
          const runtimeContext = new RuntimeContext();
          runtimeContext.set("udid", udid);
          runtimeContext.set("teamId", teamId);
          runtimeContext.set("bundleId", bundleId);
          if (deviceName) runtimeContext.set("deviceName", deviceName);
          if (maxPageSourceSize) runtimeContext.set("maxPageSourceSize", maxPageSourceSize);
          runtimeContext.set("toolTimeoutMs", 0); // Infinite timeout

          const run = await c.get('mastra').getWorkflow('smartIterativeWorkflow').createRunAsync();
          const result = await run.start({ 
            inputData: { udid, teamId, bundleId, deviceName, prompt, maxIterations },
            runtimeContext 
          });
          return c.json(result);
        },
      }),
      registerApiRoute('/run-enhanced-agentic', {
        method: 'POST',
        handler: async (c) => {
          const body = await c.req.json();
          const { udid, teamId, bundleId, deviceName, prompt, maxIterations = 5, maxPageSourceSize } = body || {};
          
          // Validate required parameters
          if (!udid || !teamId || !bundleId || !prompt) {
            return c.json({ 
              error: "Missing required parameters: udid, teamId, bundleId, prompt" 
            }, 400);
          }

          // Set up runtime context with device parameters (required by appium tool)
          const { RuntimeContext } = await import('@mastra/core/runtime-context');
          const runtimeContext = new RuntimeContext();
          runtimeContext.set("udid", udid);
          runtimeContext.set("teamId", teamId);
          runtimeContext.set("bundleId", bundleId);
          if (deviceName) runtimeContext.set("deviceName", deviceName);
          if (maxPageSourceSize) runtimeContext.set("maxPageSourceSize", maxPageSourceSize);
          runtimeContext.set("toolTimeoutMs", 0); // Infinite timeout

          const run = await c.get('mastra').getWorkflow('enhancedAgenticWorkflow').createRunAsync();
          const result = await run.start({ 
            inputData: { udid, teamId, bundleId, deviceName, prompt, maxIterations },
            runtimeContext 
          });
          return c.json(result);
        },
      }),
    ],
  },
});


