import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

// Mock external dependencies used in the source file
vi.mock('@mastra/core/mastra', () => ({ Mastra: vi.fn().mockImplementation(() => ({
  getWorkflow: vi.fn(),
})),}));
vi.mock('@mastra/core/server', () => ({ registerApiRoute: (path: string, opts: any) => ({ path, ...opts }) }));
vi.mock('@mastra/loggers', () => ({ PinoLogger: vi.fn().mockImplementation(() => ({ name: 'Mastra', level: 'info' })) }));
vi.mock('@mastra/libsql', () => ({ LibSQLStore: vi.fn().mockImplementation(() => ({ url: ':memory:' })) }));

// We will dynamically import the module under test after setting up mocks
let mod: any;

beforeEach(async () => {
  vi.resetModules();
  // Ensure the module is loaded fresh to pick up our mocked dependencies
  mod = await import('./index');
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('mastra module', () => {
  it('should construct a Mastra instance with provided workflows and agents', () => {
    expect(mod.mastra).toBeDefined();
    // Mastra instance should have getWorkflow function (from our mock)
    expect(typeof mod.mastra.getWorkflow).toBe('function');
  });

  it("should configure storage as LibSQLStore with in-memory URL", () => {
    // The storage property was constructed via mocked LibSQLStore; we assert module import side-effects
    const { LibSQLStore } = require('@mastra/libsql');
    expect(LibSQLStore).toHaveBeenCalled();
  });

  it("should configure PinoLogger with name 'Mastra' and level 'info'", () => {
    const { PinoLogger } = require('@mastra/loggers');
    expect(PinoLogger).toHaveBeenCalledWith({ name: 'Mastra', level: 'info' });
  });

  it('should register expected API routes: /healthz, /run-agentic, /run-smart-iterative, /run-enhanced-agentic', () => {
    const { registerApiRoute } = require('@mastra/core/server');
    // The module returns an array of apiRoutes; verify paths exist
    const apiRoutes = mod.mastra.server?.apiRoutes || [];
    const paths = apiRoutes.map((r: any) => r.path);
    expect(paths).toEqual(expect.arrayContaining(['/healthz', '/run-agentic', '/run-smart-iterative', '/run-enhanced-agentic']));
  });
});

describe('API route handlers', () => {
  const makeContext = (body: any, mastraStub?: any) => {
    const req = { json: vi.fn().mockResolvedValue(body) } as any;
    const json = vi.fn((payload: any, status?: number) => ({ payload, status }));
    const get = vi.fn().mockReturnValue(mastraStub || mod.mastra);
    return { req, json, get } as any;
  };

  describe('/healthz handler', () => {
    it('should return { ok: true } with 200 when invoked', async () => {
      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/healthz');
      const ctx = makeContext(null);
      const res = await api.handler(ctx);
      expect(res).toEqual({ payload: { ok: true }, status: undefined });
    });

    it('should not throw when called', async () => {
      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/healthz');
      const ctx = makeContext(null);
      await expect(api.handler(ctx)).resolves.not.toThrow();
    });
  });

  describe('/run-agentic handler', () => {
    it('should return 400 and error when required params (udid, teamId, bundleId, prompt) are missing', async () => {
      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-agentic');
      const ctx = makeContext({});
      const res = await api.handler(ctx);
      expect(res.payload).toHaveProperty('error');
      expect(res.status).toBe(400);
    });

    it('should construct a RuntimeContext and call workflow start and return its result when valid input provided', async () => {
      // Mock RuntimeContext dynamic import
      const mockRuntimeSet = vi.fn();
      const RuntimeContext = vi.fn().mockImplementation(() => ({ set: mockRuntimeSet }));
      vi.doMock('@mastra/core/runtime-context', () => ({ RuntimeContext }));

      // Prepare a fake run with start
      const start = vi.fn().mockResolvedValue({ success: true });
      const createRunAsync = vi.fn().mockResolvedValue({ start });
      const workflowStub = { createRunAsync };
      const mastraStub = { getWorkflow: vi.fn().mockReturnValue(workflowStub) };

      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-agentic');
      const body = { udid: 'u', teamId: 't', bundleId: 'b', prompt: 'p' };
      const ctx = makeContext(body, mastraStub);
      const res = await api.handler(ctx);

      expect(RuntimeContext).toHaveBeenCalled();
      expect(mockRuntimeSet).toHaveBeenCalledWith('udid', 'u');
      expect(mockRuntimeSet).toHaveBeenCalledWith('teamId', 't');
      expect(mockRuntimeSet).toHaveBeenCalledWith('bundleId', 'b');
      expect(createRunAsync).toHaveBeenCalled();
      expect(start).toHaveBeenCalledWith(expect.objectContaining({ inputData: expect.any(Object), runtimeContext: expect.any(Object) }));
      expect(res.payload).toEqual({ success: true });
    });

    it('should pass maxIterations default of 3 when not provided', async () => {
      const mockRuntimeSet = vi.fn();
      const RuntimeContext = vi.fn().mockImplementation(() => ({ set: mockRuntimeSet }));
      vi.doMock('@mastra/core/runtime-context', () => ({ RuntimeContext }));

      const start = vi.fn().mockResolvedValue({ ok: true });
      const createRunAsync = vi.fn().mockResolvedValue({ start });
      const mastraStub = { getWorkflow: vi.fn().mockReturnValue({ createRunAsync }) };

      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-agentic');
      const body = { udid: 'u', teamId: 't', bundleId: 'b', prompt: 'p' };
      const ctx = makeContext(body, mastraStub);
      await api.handler(ctx);
      expect(start).toHaveBeenCalledWith(expect.objectContaining({ inputData: expect.objectContaining({ maxIterations: 3 }) }));
    });

    it('should set runtimeContext entries and toolTimeoutMs = 0', async () => {
      const mockRuntimeSet = vi.fn();
      const RuntimeContext = vi.fn().mockImplementation(() => ({ set: mockRuntimeSet }));
      vi.doMock('@mastra/core/runtime-context', () => ({ RuntimeContext }));

      const start = vi.fn().mockResolvedValue({ ok: true });
      const createRunAsync = vi.fn().mockResolvedValue({ start });
      const mastraStub = { getWorkflow: vi.fn().mockReturnValue({ createRunAsync }) };

      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-agentic');
      const body = { udid: 'u', teamId: 't', bundleId: 'b', deviceName: 'd', prompt: 'p', maxPageSourceSize: 123 };
      const ctx = makeContext(body, mastraStub);
      await api.handler(ctx);

      expect(mockRuntimeSet).toHaveBeenCalledWith('deviceName', 'd');
      expect(mockRuntimeSet).toHaveBeenCalledWith('maxPageSourceSize', 123);
      expect(mockRuntimeSet).toHaveBeenCalledWith('toolTimeoutMs', 0);
    });
  });

  describe('/run-smart-iterative handler', () => {
    it('should return 400 when required params are missing', async () => {
      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-smart-iterative');
      const ctx = makeContext({});
      const res = await api.handler(ctx);
      expect(res.status).toBe(400);
    });

    it('should call workflow and return its result for valid input', async () => {
      const mockRuntimeSet = vi.fn();
      const RuntimeContext = vi.fn().mockImplementation(() => ({ set: mockRuntimeSet }));
      vi.doMock('@mastra/core/runtime-context', () => ({ RuntimeContext }));

      const start = vi.fn().mockResolvedValue({ ok: true });
      const createRunAsync = vi.fn().mockResolvedValue({ start });
      const mastraStub = { getWorkflow: vi.fn().mockReturnValue({ createRunAsync }) };

      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-smart-iterative');
      const body = { udid: 'u', teamId: 't', bundleId: 'b', prompt: 'p' };
      const ctx = makeContext(body, mastraStub);
      const res = await api.handler(ctx);

      expect(createRunAsync).toHaveBeenCalled();
      expect(start).toHaveBeenCalled();
      expect(res.payload).toEqual({ ok: true });
    });

    it('should pass default maxIterations = 5 when not provided', async () => {
      const RuntimeContext = vi.fn().mockImplementation(() => ({ set: vi.fn() }));
      vi.doMock('@mastra/core/runtime-context', () => ({ RuntimeContext }));

      const start = vi.fn().mockResolvedValue({ ok: true });
      const createRunAsync = vi.fn().mockResolvedValue({ start });
      const mastraStub = { getWorkflow: vi.fn().mockReturnValue({ createRunAsync }) };

      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-smart-iterative');
      const body = { udid: 'u', teamId: 't', bundleId: 'b', prompt: 'p' };
      const ctx = makeContext(body, mastraStub);
      await api.handler(ctx);
      expect(start).toHaveBeenCalledWith(expect.objectContaining({ inputData: expect.objectContaining({ maxIterations: 5 }) }));
    });

    it('should set runtimeContext with required fields and toolTimeoutMs = 0', async () => {
      const mockRuntimeSet = vi.fn();
      const RuntimeContext = vi.fn().mockImplementation(() => ({ set: mockRuntimeSet }));
      vi.doMock('@mastra/core/runtime-context', () => ({ RuntimeContext }));

      const start = vi.fn().mockResolvedValue({ ok: true });
      const createRunAsync = vi.fn().mockResolvedValue({ start });
      const mastraStub = { getWorkflow: vi.fn().mockReturnValue({ createRunAsync }) };

      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-smart-iterative');
      const body = { udid: 'u', teamId: 't', bundleId: 'b', deviceName: 'd', prompt: 'p' };
      const ctx = makeContext(body, mastraStub);
      await api.handler(ctx);

      expect(mockRuntimeSet).toHaveBeenCalledWith('udid', 'u');
      expect(mockRuntimeSet).toHaveBeenCalledWith('toolTimeoutMs', 0);
    });
  });

  describe('/run-enhanced-agentic handler', () => {
    it('should return 400 when required params are missing', async () => {
      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-enhanced-agentic');
      const ctx = makeContext({});
      const res = await api.handler(ctx);
      expect(res.status).toBe(400);
    });

    it('should call workflow and return its result for valid input', async () => {
      const RuntimeContext = vi.fn().mockImplementation(() => ({ set: vi.fn() }));
      vi.doMock('@mastra/core/runtime-context', () => ({ RuntimeContext }));

      const start = vi.fn().mockResolvedValue({ done: true });
      const createRunAsync = vi.fn().mockResolvedValue({ start });
      const mastraStub = { getWorkflow: vi.fn().mockReturnValue({ createRunAsync }) };

      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-enhanced-agentic');
      const body = { udid: 'u', teamId: 't', bundleId: 'b', prompt: 'p' };
      const ctx = makeContext(body, mastraStub);
      const res = await api.handler(ctx);

      expect(createRunAsync).toHaveBeenCalled();
      expect(start).toHaveBeenCalled();
      expect(res.payload).toEqual({ done: true });
    });

    it('should pass default maxIterations = 5 when not provided', async () => {
      const RuntimeContext = vi.fn().mockImplementation(() => ({ set: vi.fn() }));
      vi.doMock('@mastra/core/runtime-context', () => ({ RuntimeContext }));

      const start = vi.fn().mockResolvedValue({ done: true });
      const createRunAsync = vi.fn().mockResolvedValue({ start });
      const mastraStub = { getWorkflow: vi.fn().mockReturnValue({ createRunAsync }) };

      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-enhanced-agentic');
      const body = { udid: 'u', teamId: 't', bundleId: 'b', prompt: 'p' };
      const ctx = makeContext(body, mastraStub);
      await api.handler(ctx);
      expect(start).toHaveBeenCalledWith(expect.objectContaining({ inputData: expect.objectContaining({ maxIterations: 5 }) }));
    });

    it('should set runtimeContext properly and include toolTimeoutMs = 0', async () => {
      const mockRuntimeSet = vi.fn();
      const RuntimeContext = vi.fn().mockImplementation(() => ({ set: mockRuntimeSet }));
      vi.doMock('@mastra/core/runtime-context', () => ({ RuntimeContext }));

      const start = vi.fn().mockResolvedValue({ done: true });
      const createRunAsync = vi.fn().mockResolvedValue({ start });
      const mastraStub = { getWorkflow: vi.fn().mockReturnValue({ createRunAsync }) };

      const api = mod.mastra.server.apiRoutes.find((r: any) => r.path === '/run-enhanced-agentic');
      const body = { udid: 'u', teamId: 't', bundleId: 'b', deviceName: 'device', prompt: 'p', maxPageSourceSize: 50 };
      const ctx = makeContext(body, mastraStub);
      await api.handler(ctx);

      expect(mockRuntimeSet).toHaveBeenCalledWith('deviceName', 'device');
      expect(mockRuntimeSet).toHaveBeenCalledWith('maxPageSourceSize', 50);
      expect(mockRuntimeSet).toHaveBeenCalledWith('toolTimeoutMs', 0);
    });
  });
});
