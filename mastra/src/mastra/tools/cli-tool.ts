import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { spawn } from "child_process";
import { RuntimeContext } from "@mastra/core/runtime-context";

export const cliTool = createTool({
  id: "execute-cli-command", 
  description: "Execute CLI commands for system operations, file management, and external process control",
  inputSchema: z.object({
    command: z.string().describe("The CLI command to execute"),
    args: z.array(z.string()).optional().describe("Command arguments"),
    workingDirectory: z.string().optional().describe("Working directory for command execution"),
    timeout: z.number().optional().describe("Timeout in milliseconds (default: 30000)")
  }),
  outputSchema: z.object({
    success: z.boolean(),
    stdout: z.string(),
    stderr: z.string(),
    exitCode: z.number().nullable(),
    error: z.string().optional()
  }),
  execute: async ({ context: { command, args = [], workingDirectory, timeout = 30000 } }) => {
    return new Promise((resolve) => {
      try {
        const childProcess = spawn(command, args, {
          cwd: workingDirectory || process.cwd(),
          stdio: ["pipe", "pipe", "pipe"],
          shell: true
        });

        let stdout = "";
        let stderr = "";
        let isResolved = false;

        // Set up timeout
        const timeoutId = setTimeout(() => {
          if (!isResolved) {
            isResolved = true;
            childProcess.kill('SIGTERM');
            resolve({
              success: false,
              stdout: stdout,
              stderr: stderr,
              exitCode: null,
              error: `Command timed out after ${timeout}ms`
            });
          }
        }, timeout);

        childProcess.stdout.on("data", (data) => {
          stdout += data.toString();
        });

        childProcess.stderr.on("data", (data) => {
          stderr += data.toString();
        });

        childProcess.on("close", (code) => {
          if (!isResolved) {
            isResolved = true;
            clearTimeout(timeoutId);
            resolve({
              success: code === 0,
              stdout: stdout.trim(),
              stderr: stderr.trim(),
              exitCode: code,
              error: code !== 0 ? `Command failed with exit code ${code}` : undefined
            });
          }
        });

        childProcess.on("error", (error) => {
          if (!isResolved) {
            isResolved = true;
            clearTimeout(timeoutId);
            resolve({
              success: false,
              stdout: stdout.trim(),
              stderr: stderr.trim(),
              exitCode: null,
              error: `Failed to execute command: ${error.message}`
            });
          }
        });

      } catch (error) {
        resolve({
          success: false,
          stdout: "",
          stderr: "",
          exitCode: null,
          error: `Tool execution error: ${error instanceof Error ? error.message : 'Unknown error'}`
        });
      }
    });
  }
});
