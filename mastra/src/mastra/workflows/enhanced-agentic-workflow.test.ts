import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { z } from 'zod';

import { enhancedAgenticWorkflow, enhancedAgenticWorkflowChained } from './enhanced-agentic-workflow';

// Mock external dependencies
vi.mock('@mastra/core/workflows', () => {
  const actualZod = z;
  return {
    createWorkflow: vi.fn((config: any) => {
      // Attach zod schema for inspection and a simple run method
      return {
        id: config.id,
        inputSchema: config.inputSchema,
        outputSchema: config.outputSchema,
        async run(input: any) {
          const parsed = config.inputSchema.parse(input);
          return { ...parsed };
        },
        then: vi.fn().mockReturnThis(),
        commit: vi.fn().mockReturnThis(),
      };
    }),
    createStep: vi.fn((config: any) => ({ ...config })),
  };
});

vi.mock('../agents/planner-agent', () => ({
  plannerAgent: {
    generate: vi.fn(),
  },
}));

vi.mock('../agents/evaluation-agent', () => ({
  evaluationAgent: {
    generate: vi.fn(),
  },
}));

vi.mock('../agents/recovery-agent', () => ({
  recoveryAgent: {
    generate: vi.fn(),
  },
}));

vi.mock('../tools/appium-tool', () => ({
  appiumTool: {
    execute: vi.fn(),
  },
}));

vi.mock('@mastra/core/runtime-context', () => ({
  RuntimeContext: vi.fn().mockImplementation(() => ({
    get: vi.fn(),
  })),
}));

vi.mock('../utils/app-map-logger', () => ({
  AppMapLogger: vi.fn().mockImplementation(() => ({
    writeIteration: vi.fn(),
    finalize: vi.fn(),
  })),
}));

// Re-import mocks with types
import { appiumTool } from '../tools/appium-tool';
import { plannerAgent } from '../agents/planner-agent';
import { evaluationAgent } from '../agents/evaluation-agent';
import { recoveryAgent } from '../agents/recovery-agent';
import { AppMapLogger } from '../utils/app-map-logger';

describe('enhanced-agentic-workflow module', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('enhancedAgenticWorkflow definition', () => {
    it('should construct workflow with correct id, input schema, and output schema when module is imported', () => {
      expect(enhancedAgenticWorkflow).toBeDefined();
      expect((enhancedAgenticWorkflow as any).id).toBe('appium-enhanced-agentic-workflow');
      expect((enhancedAgenticWorkflow as any).inputSchema).toBeInstanceOf(z.ZodObject);
      expect((enhancedAgenticWorkflow as any).outputSchema).toBeInstanceOf(z.ZodObject);
    });

    it('should throw validation error when required input fields are missing or of wrong types', () => {
      const schema = (enhancedAgenticWorkflow as any).inputSchema as z.ZodTypeAny;
      expect(() => schema.parse({})).toThrow();
      expect(() => schema.parse({
        udid: 123,
        teamId: 'team',
        bundleId: 'bundle',
        prompt: 'goal',
      })).toThrow();
    });

    it('should accept valid inputs including optional deviceName and default maxIterations when provided', () => {
      const schema = (enhancedAgenticWorkflow as any).inputSchema as z.ZodTypeAny;
      const parsed = schema.parse({
        udid: 'device-1',
        teamId: 'team-1',
        bundleId: 'bundle-1',
        prompt: 'Do something',
      });
      expect(parsed.maxIterations).toBe(5);

      const parsedWithDevice = schema.parse({
        udid: 'device-2',
        teamId: 'team-2',
        bundleId: 'bundle-2',
        deviceName: 'iPhone',
        prompt: 'Another goal',
        maxIterations: 3,
      });
      expect(parsedWithDevice.deviceName).toBe('iPhone');
      expect(parsedWithDevice.maxIterations).toBe(3);
    });

    it('should be composable into a chained workflow when then() is called with compatible steps', () => {
      // Since createWorkflow is mocked, verify that then and commit are available
      const wf: any = enhancedAgenticWorkflow;
      expect(typeof wf.then).toBe('function');
      const chained = wf.then({}).then({}).commit();
      expect(chained).toBeDefined();
    });

    it('should validate that output matches the defined schema when workflow execution completes', () => {
      const outputSchema = (enhancedAgenticWorkflow as any).outputSchema as z.ZodTypeAny;
      const valid = {
        success: true,
        report: 'ok',
        iterations: 1,
        goal_progress: 100,
        action_history: ['step1'],
      };
      expect(() => outputSchema.parse(valid)).not.toThrow();

      const invalid = { ...valid, iterations: 'one' } as any;
      expect(() => outputSchema.parse(invalid)).toThrow();
    });
  });

  describe('enhancedAgenticWorkflowChained execution', () => {
    const baseInput = {
      udid: 'device-1',
      teamId: 'team-1',
      bundleId: 'bundle-1',
      prompt: 'Reach the goal',
      maxIterations: 3,
    };

    const mockInitialPageSource = '<xml>initial</xml>';

    function mockAppiumGetPageSourceOnce(pageSource: string) {
      (appiumTool.execute as any).mockResolvedValueOnce({
        success: true,
        result: { page_source: pageSource },
      });
    }

    function mockAppiumScreenshotOnce(path = '/tmp/screen.png') {
      (appiumTool.execute as any).mockResolvedValueOnce({
        success: true,
        result: { screenshot_path: path },
      });
    }

    it('should successfully run a happy-path scenario when all agents and appiumTool return success states', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockResolvedValue({
        object: {
          current_step: {
            description: 'Tap login',
            action: 'tap',
            selector: { strategy: 'id', value: 'login-btn' },
            fallback_selectors: [],
          },
          reasoning: 'We need to log in',
          progress_assessment: 'starting',
        },
      });

      // execute step action
      (appiumTool.execute as any).mockResolvedValueOnce({ success: true });

      // new page source after action
      mockAppiumGetPageSourceOnce('<xml>after</xml>');
      mockAppiumScreenshotOnce();

      (evaluationAgent.generate as any)
        // validation
        .mockResolvedValueOnce({
          object: {
            action_successful: true,
            current_state_description: 'On home screen',
            is_on_track: true,
            issues_detected: [],
            needs_recovery: false,
            confidence: 90,
          },
        })
        // goal evaluation
        .mockResolvedValueOnce({
          object: {
            goal_completed: true,
            goal_progress: 100,
            current_state_description: 'Goal reached',
            next_recommendation: 'none',
          },
        });

      const result = await (enhancedAgenticWorkflowChained as any).run(baseInput);

      expect(result.success).toBe(true);
      expect(result.goal_progress).toBe(100);
      expect(result.iterations).toBe(1);
      expect(result.action_history.length).toBeGreaterThan(0);
      expect(AppMapLogger).toHaveBeenCalled();
    });

    it('should return a failure result when initial get_page_source call throws an error', async () => {
      (appiumTool.execute as any).mockRejectedValueOnce(new Error('boom'));

      const result = await (enhancedAgenticWorkflowChained as any).run(baseInput);

      expect(result.success).toBe(false);
      expect(result.iterations).toBe(0);
      expect(result.goal_progress).toBe(0);
      expect(result.report).toContain('Failed to get initial state');
      expect(result.action_history[0]).toContain('ERROR: Failed to get initial state - boom');
    });

    it('should mark success as true when goalCompleted is false but goal_progress is at or above 80', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockResolvedValue({
        object: {
          current_step: {
            description: 'Do partial goal',
            action: 'tap',
            selector: { strategy: 'id', value: 'partial' },
          },
          reasoning: 'Partial progress',
          progress_assessment: 'partial',
        },
      });

      (appiumTool.execute as any).mockResolvedValueOnce({ success: true });
      mockAppiumGetPageSourceOnce('<xml>after</xml>');
      mockAppiumScreenshotOnce();

      (evaluationAgent.generate as any)
        .mockResolvedValueOnce({
          object: {
            action_successful: true,
            current_state_description: 'Partially done',
            is_on_track: true,
            issues_detected: [],
            needs_recovery: false,
            confidence: 80,
          },
        })
        .mockResolvedValueOnce({
          object: {
            goal_completed: false,
            goal_progress: 85,
            current_state_description: 'Almost there',
            next_recommendation: 'finish',
          },
        });

      const result = await (enhancedAgenticWorkflowChained as any).run({
        ...baseInput,
        maxIterations: 1,
      });

      expect(result.success).toBe(true);
      expect(result.goal_progress).toBeGreaterThanOrEqual(80);
    });

    it('should stop iterating early when goal_completed becomes true before reaching maxIterations', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockResolvedValue({
        object: {
          current_step: {
            description: 'Finish fast',
            action: 'tap',
            selector: { strategy: 'id', value: 'finish' },
          },
          reasoning: 'Quick finish',
          progress_assessment: 'done',
        },
      });

      (appiumTool.execute as any).mockResolvedValueOnce({ success: true });
      mockAppiumGetPageSourceOnce('<xml>after</xml>');
      mockAppiumScreenshotOnce();

      (evaluationAgent.generate as any)
        .mockResolvedValueOnce({
          object: {
            action_successful: true,
            current_state_description: 'Done',
            is_on_track: true,
            issues_detected: [],
            needs_recovery: false,
            confidence: 95,
          },
        })
        .mockResolvedValueOnce({
          object: {
            goal_completed: true,
            goal_progress: 100,
            current_state_description: 'Done',
            next_recommendation: 'none',
          },
        });

      const result = await (enhancedAgenticWorkflowChained as any).run({
        ...baseInput,
        maxIterations: 5,
      });

      expect(result.iterations).toBe(1);
      expect(result.success).toBe(true);
    });

    it('should include all iteration action records in action_history when iterations complete', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockImplementation(async () => ({
        object: {
          current_step: {
            description: 'Step',
            action: 'tap',
            selector: { strategy: 'id', value: 'btn' },
          },
          reasoning: 'do step',
          progress_assessment: 'ongoing',
        },
      }));

      (appiumTool.execute as any)
        // iteration 1 action
        .mockResolvedValueOnce({ success: true })
        // iteration 1 get_page_source
        .mockResolvedValueOnce({ success: true, result: { page_source: '<xml>i1</xml>' } })
        // iteration 1 screenshot
        .mockResolvedValueOnce({ success: true, result: { screenshot_path: '/tmp/1.png' } })
        // iteration 2 action
        .mockResolvedValueOnce({ success: true })
        // iteration 2 get_page_source
        .mockResolvedValueOnce({ success: true, result: { page_source: '<xml>i2</xml>' } })
        // iteration 2 screenshot
        .mockResolvedValueOnce({ success: true, result: { screenshot_path: '/tmp/2.png' } });

      (evaluationAgent.generate as any)
        // validation 1
        .mockResolvedValueOnce({
          object: {
            action_successful: true,
            current_state_description: 'state1',
            is_on_track: true,
            issues_detected: [],
            needs_recovery: false,
            confidence: 80,
          },
        })
        // goal evaluation 1
        .mockResolvedValueOnce({
          object: {
            goal_completed: false,
            goal_progress: 40,
            current_state_description: 'in progress',
            next_recommendation: 'keep going',
          },
        })
        // validation 2
        .mockResolvedValueOnce({
          object: {
            action_successful: true,
            current_state_description: 'state2',
            is_on_track: true,
            issues_detected: [],
            needs_recovery: false,
            confidence: 85,
          },
        })
        // goal evaluation 2
        .mockResolvedValueOnce({
          object: {
            goal_completed: true,
            goal_progress: 100,
            current_state_description: 'done',
            next_recommendation: 'none',
          },
        });

      const result = await (enhancedAgenticWorkflowChained as any).run({
        ...baseInput,
        maxIterations: 2,
      });

      expect(result.iterations).toBe(2);
      expect(result.action_history.length).toBeGreaterThanOrEqual(2);
      expect(result.action_history[0]).toContain('Iteration 1');
      expect(result.action_history[1]).toContain('Iteration 2');
    });

    it('should attempt multiple selectors and record failure when all appiumTool executions fail for an action', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockResolvedValue({
        object: {
          current_step: {
            description: 'Tap with fallbacks',
            action: 'tap',
            selector: { strategy: 'id', value: 'primary' },
            fallback_selectors: [
              { strategy: 'id', value: 'secondary' },
              { strategy: 'xpath', value: '//btn' },
            ],
          },
          reasoning: 'Try multiple',
          progress_assessment: 'trying',
        },
      });

      // three attempts, all fail
      (appiumTool.execute as any)
        .mockResolvedValueOnce({ success: false, error: 'no element 1' })
        .mockResolvedValueOnce({ success: false, error: 'no element 2' })
        .mockResolvedValueOnce({ success: false, error: 'no element 3' });

      mockAppiumGetPageSourceOnce('<xml>after</xml>');
      mockAppiumScreenshotOnce();

      (evaluationAgent.generate as any)
        .mockResolvedValueOnce({
          object: {
            action_successful: false,
            current_state_description: 'unchanged',
            is_on_track: false,
            issues_detected: ['element not found'],
            needs_recovery: false,
            confidence: 40,
          },
        })
        .mockResolvedValueOnce({
          object: {
            goal_completed: false,
            goal_progress: 0,
            current_state_description: 'stuck',
            next_recommendation: 'manual',
          },
        });

      const result = await (enhancedAgenticWorkflowChained as any).run({
        ...baseInput,
        maxIterations: 1,
      });

      expect(result.action_history[0]).toContain('FAILED');
      expect(result.success).toBe(false);
    });

    it('should invoke evaluationAgent for validation and handle needs_recovery=false without recoveryAgent calls', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockResolvedValue({
        object: {
          current_step: {
            description: 'Simple action',
            action: 'tap',
            selector: { strategy: 'id', value: 'simple' },
          },
          reasoning: 'simple',
          progress_assessment: 'ok',
        },
      });

      (appiumTool.execute as any).mockResolvedValueOnce({ success: true });
      mockAppiumGetPageSourceOnce('<xml>after</xml>');
      mockAppiumScreenshotOnce();

      (evaluationAgent.generate as any)
        .mockResolvedValueOnce({
          object: {
            action_successful: true,
            current_state_description: 'ok',
            is_on_track: true,
            issues_detected: [],
            needs_recovery: false,
            confidence: 90,
          },
        })
        .mockResolvedValueOnce({
          object: {
            goal_completed: false,
            goal_progress: 50,
            current_state_description: 'half',
            next_recommendation: 'continue',
          },
        });

      await (enhancedAgenticWorkflowChained as any).run({
        ...baseInput,
        maxIterations: 1,
      });

      expect(evaluationAgent.generate).toHaveBeenCalled();
      expect(recoveryAgent.generate).not.toHaveBeenCalled();
    });

    it('should attempt quick navigate_back recovery via appiumTool when needs_recovery is true and is_on_track is false', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockResolvedValue({
        object: {
          current_step: {
            description: 'Bad navigation',
            action: 'tap',
            selector: { strategy: 'id', value: 'bad' },
          },
          reasoning: 'bad',
          progress_assessment: 'off',
        },
      });

      (appiumTool.execute as any)
        // main action
        .mockResolvedValueOnce({ success: true })
        // get_page_source after action
        .mockResolvedValueOnce({ success: true, result: { page_source: '<xml>offtrack</xml>' } })
        // screenshot
        .mockResolvedValueOnce({ success: true, result: { screenshot_path: '/tmp/off.png' } })
        // navigate_back
        .mockResolvedValueOnce({ success: true })
        // get_page_source after back
        .mockResolvedValueOnce({ success: true, result: { page_source: '<xml>recovered</xml>' } });

      (evaluationAgent.generate as any)
        .mockResolvedValueOnce({
          object: {
            action_successful: false,
            current_state_description: 'wrong screen',
            is_on_track: false,
            issues_detected: ['navigated wrong'],
            needs_recovery: true,
            confidence: 40,
          },
        })
        .mockResolvedValueOnce({
          object: {
            goal_completed: false,
            goal_progress: 10,
            current_state_description: 'recovering',
            next_recommendation: 'continue',
          },
        });

      await (enhancedAgenticWorkflowChained as any).run({
        ...baseInput,
        maxIterations: 1,
      });

      // ensure navigate_back was requested
      expect((appiumTool.execute as any).mock.calls.some((call: any[]) => call[0].context.action === 'navigate_back')).toBe(true);
      expect(recoveryAgent.generate).not.toHaveBeenCalled();
    });

    it('should call recoveryAgent and execute returned recovery_steps when quick navigate_back is unsuccessful', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockResolvedValue({
        object: {
          current_step: {
            description: 'Bad navigation',
            action: 'tap',
            selector: { strategy: 'id', value: 'bad' },
          },
          reasoning: 'bad',
          progress_assessment: 'off',
        },
      });

      (appiumTool.execute as any)
        // main action
        .mockResolvedValueOnce({ success: true })
        // get_page_source after action
        .mockResolvedValueOnce({ success: true, result: { page_source: '<xml>offtrack</xml>' } })
        // screenshot
        .mockResolvedValueOnce({ success: true, result: { screenshot_path: '/tmp/off.png' } })
        // navigate_back fails
        .mockResolvedValueOnce({ success: false, error: 'no back' })
        // recovery step execution
        .mockResolvedValueOnce({ success: true })
        // state after recovery
        .mockResolvedValueOnce({ success: true, result: { page_source: '<xml>recovered</xml>' } });

      (evaluationAgent.generate as any)
        .mockResolvedValueOnce({
          object: {
            action_successful: false,
            current_state_description: 'wrong screen',
            is_on_track: false,
            issues_detected: ['navigated wrong'],
            needs_recovery: true,
            confidence: 40,
          },
        })
        .mockResolvedValueOnce({
          object: {
            goal_completed: false,
            goal_progress: 20,
            current_state_description: 'recovering',
            next_recommendation: 'continue',
          },
        });

      (recoveryAgent.generate as any).mockResolvedValue({
        object: {
          issue: 'wrong screen',
          current_state: 'offtrack',
          recovery_steps: [
            {
              description: 'Tap back button',
              action: 'tap',
              selector: { strategy: 'id', value: 'back' },
            },
          ],
          confidence: 80,
        },
      });

      await (enhancedAgenticWorkflowChained as any).run({
        ...baseInput,
        maxIterations: 1,
      });

      expect(recoveryAgent.generate).toHaveBeenCalled();
      expect((appiumTool.execute as any).mock.calls.some((call: any[]) => call[0].context.action === 'tap')).toBe(true);
    });

    it('should update currentPageSource after recovery steps and log recovery iterations via AppMapLogger', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockResolvedValue({
        object: {
          current_step: {
            description: 'Bad navigation',
            action: 'tap',
            selector: { strategy: 'id', value: 'bad' },
          },
          reasoning: 'bad',
          progress_assessment: 'off',
        },
      });

      (appiumTool.execute as any)
        // main action
        .mockResolvedValueOnce({ success: true })
        // get_page_source after action
        .mockResolvedValueOnce({ success: true, result: { page_source: '<xml>offtrack</xml>' } })
        // screenshot
        .mockResolvedValueOnce({ success: true, result: { screenshot_path: '/tmp/off.png' } })
        // navigate_back fails
        .mockResolvedValueOnce({ success: false, error: 'no back' })
        // recovery step execution
        .mockResolvedValueOnce({ success: true })
        // get_page_source after recovery
        .mockResolvedValueOnce({ success: true, result: { page_source: '<xml>recovered</xml>' } });

      (evaluationAgent.generate as any)
        .mockResolvedValueOnce({
          object: {
            action_successful: false,
            current_state_description: 'wrong screen',
            is_on_track: false,
            issues_detected: ['navigated wrong'],
            needs_recovery: true,
            confidence: 40,
          },
        })
        .mockResolvedValueOnce({
          object: {
            goal_completed: false,
            goal_progress: 20,
            current_state_description: 'recovering',
            next_recommendation: 'continue',
          },
        });

      (recoveryAgent.generate as any).mockResolvedValue({
        object: {
          issue: 'wrong screen',
          current_state: 'offtrack',
          recovery_steps: [
            {
              description: 'Tap back button',
              action: 'tap',
              selector: { strategy: 'id', value: 'back' },
            },
          ],
          confidence: 80,
        },
      });

      await (enhancedAgenticWorkflowChained as any).run({
        ...baseInput,
        maxIterations: 1,
      });

      const loggerInstance = (AppMapLogger as any).mock.instances[0];
      expect(loggerInstance.writeIteration).toHaveBeenCalled();
    });

    it('should handle errors thrown inside an iteration by logging the error and attempting to refresh state via appiumTool', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockImplementation(() => {
        throw new Error('planner failed');
      });

      (appiumTool.execute as any).mockResolvedValueOnce({
        success: true,
        result: { page_source: '<xml>after-error</xml>' },
      });

      const result = await (enhancedAgenticWorkflowChained as any).run({
        ...baseInput,
        maxIterations: 1,
      });

      expect(result.action_history.some((r: string) => r.includes('ERROR'))).toBe(true);
      // one extra call to get_page_source during error recovery
      expect((appiumTool.execute as any).mock.calls.some((call: any[]) => call[0].context.action === 'get_page_source')).toBe(true);
    });

    it('should call logger.finalize with completed and finalReport values on workflow completion', async () => {
      mockAppiumGetPageSourceOnce(mockInitialPageSource);
      mockAppiumScreenshotOnce();

      (plannerAgent.generate as any).mockResolvedValue({
        object: {
          current_step: {
            description: 'One shot',
            action: 'tap',
            selector: { strategy: 'id', value: 'once' },
          },
          reasoning: 'done',
          progress_assessment: 'done',
        },
      });

      (appiumTool.execute as any).mockResolvedValueOnce({ success: true });
      mockAppiumGetPageSourceOnce('<xml>after</xml>');
      mockAppiumScreenshotOnce();

      (evaluationAgent.generate as any)
        .mockResolvedValueOnce({
          object: {
            action_successful: true,
            current_state_description: 'done',
            is_on_track: true,
            issues_detected: [],
            needs_recovery: false,
            confidence: 95,
          },
        })
        .mockResolvedValueOnce({
          object: {
            goal_completed: true,
            goal_progress: 100,
            current_state_description: 'done',
            next_recommendation: 'none',
          },
        });

      await (enhancedAgenticWorkflowChained as any).run({
        ...baseInput,
        maxIterations: 1,
      });

      const loggerInstance = (AppMapLogger as any).mock.instances[0];
      expect(loggerInstance.finalize).toHaveBeenCalledWith(
        expect.objectContaining({
          completed: true,
          finalReport: expect.stringContaining('Goal successfully completed'),
        }),
      );
    });
  });
});
