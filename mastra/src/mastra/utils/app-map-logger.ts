import fs from "fs";
import path from "path";

type IterationLog = {
  iteration: number;
  goal: string;
  timestamp: string;
  plan?: any;
  actionRecord?: string;
  screenTypeBefore?: string;
  screenTypeAfter?: string;
  evaluation?: any;
  recoveryPlan?: any;
  artifacts?: {
    beforePageSourcePath?: string;
    afterPageSourcePath?: string;
    screenshotPath?: string;
  };
};

export class AppMapLogger {
  private baseDir: string;
  private sessionDir: string;
  private artifactsDir: string;
  private summary: {
    goal: string;
    udid: string;
    bundleId: string;
    deviceName?: string;
    startedAt: string;
    iterations: Array<{
      iteration: number;
      screenTypeAfter?: string;
      actionRecord?: string;
    }>;
    completed?: boolean;
    finalReport?: string;
    goalProgress?: number;
  };

  constructor(params: { goal: string; udid: string; bundleId: string; deviceName?: string }) {
    this.baseDir = path.resolve(process.cwd(), "logs");
    const sessionId = this.createSessionId(params.goal, params.bundleId);
    this.sessionDir = path.join(this.baseDir, sessionId);
    this.artifactsDir = path.join(this.sessionDir, "artifacts");
    this.ensureDir(this.baseDir);
    this.ensureDir(this.sessionDir);
    this.ensureDir(this.artifactsDir);
    this.summary = {
      goal: params.goal,
      udid: params.udid,
      bundleId: params.bundleId,
      deviceName: params.deviceName,
      startedAt: new Date().toISOString(),
      iterations: [],
    };
    this.writeJSON(path.join(this.sessionDir, "session.json"), {
      goal: params.goal,
      udid: params.udid,
      bundleId: params.bundleId,
      deviceName: params.deviceName,
      startedAt: this.summary.startedAt,
    });
  }

  public writeIteration(data: IterationLog & { beforePageSource?: string; afterPageSource?: string }) {
    const beforePath = data.beforePageSource
      ? this.writeText(`iteration_${data.iteration}_before.xml`, data.beforePageSource)
      : undefined;
    const afterPath = data.afterPageSource
      ? this.writeText(`iteration_${data.iteration}_after.xml`, data.afterPageSource)
      : undefined;

    const payload: IterationLog = {
      iteration: data.iteration,
      goal: data.goal,
      timestamp: data.timestamp,
      plan: data.plan,
      actionRecord: data.actionRecord,
      screenTypeBefore: data.screenTypeBefore,
      screenTypeAfter: data.screenTypeAfter,
      evaluation: data.evaluation,
      recoveryPlan: data.recoveryPlan,
      artifacts: {
        beforePageSourcePath: beforePath,
        afterPageSourcePath: afterPath,
        screenshotPath: data.artifacts?.screenshotPath,
      },
    };

    const iterFile = path.join(this.sessionDir, `iteration_${data.iteration}.json`);
    this.writeJSON(iterFile, payload);

    this.summary.iterations.push({
      iteration: data.iteration,
      screenTypeAfter: data.screenTypeAfter,
      actionRecord: data.actionRecord,
    });
    this.writeJSON(path.join(this.sessionDir, "summary.partial.json"), this.summary);
  }

  public finalize(final: { completed: boolean; finalReport: string; goalProgress: number }) {
    this.summary.completed = final.completed;
    this.summary.finalReport = final.finalReport;
    this.summary.goalProgress = final.goalProgress;
    this.writeJSON(path.join(this.sessionDir, "summary.json"), this.summary);
  }

  private createSessionId(goal: string, bundleId: string): string {
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const cleanGoal = goal.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-+|-+$/g, "");
    const cleanBundle = bundleId.replace(/[^a-zA-Z0-9.]+/g, "-");
    return `${ts}_${cleanBundle}_${cleanGoal}`;
  }

  private ensureDir(dir: string) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  private writeJSON(filePath: string, data: any) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), { encoding: "utf-8" });
  }

  private writeText(fileName: string, content: string): string {
    const fullPath = path.join(this.artifactsDir, fileName);
    fs.writeFileSync(fullPath, content, { encoding: "utf-8" });
    return fullPath;
  }
}


