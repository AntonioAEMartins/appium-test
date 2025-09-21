import { mastra } from "./index";
import { RuntimeContext } from "@mastra/core/runtime-context";

async function main() {
  const {
    APPIUM_UDID,
    APPIUM_TEAM_ID,
    APPIUM_BUNDLE_ID,
    APPIUM_DEVICE_NAME,
    TEST_PROMPT,
    MAX_ITERS,
    MAX_PAGE_SOURCE_SIZE,
  } = process.env;

  if (!APPIUM_UDID || !APPIUM_TEAM_ID || !APPIUM_BUNDLE_ID || !TEST_PROMPT) {
    console.error(
      "Missing required env vars: APPIUM_UDID, APPIUM_TEAM_ID, APPIUM_BUNDLE_ID, TEST_PROMPT"
    );
    process.exit(1);
  }

  const run = await mastra.getWorkflow("agenticWorkflow").createRunAsync();
  const result = await run.start({
    inputData: {
      udid: APPIUM_UDID,
      teamId: APPIUM_TEAM_ID,
      bundleId: APPIUM_BUNDLE_ID,
      deviceName: APPIUM_DEVICE_NAME,
      prompt: TEST_PROMPT,
      maxIterations: MAX_ITERS ? Number(MAX_ITERS) : 3,
    },
    runtimeContext: (() => {
      const rc = new RuntimeContext();
      const { VIRTUAL_ENV } = process.env;
      if (VIRTUAL_ENV) rc.set("pythonBinary", `${VIRTUAL_ENV}/bin/python3`);
      rc.set("udid", APPIUM_UDID);
      rc.set("teamId", APPIUM_TEAM_ID);
      rc.set("bundleId", APPIUM_BUNDLE_ID);
      if (APPIUM_DEVICE_NAME) rc.set("deviceName", APPIUM_DEVICE_NAME);
      if (MAX_PAGE_SOURCE_SIZE) rc.set("maxPageSourceSize", Number(MAX_PAGE_SOURCE_SIZE));
      rc.set("toolTimeoutMs", 0); // Infinite timeout
      return rc;
    })(),
  });

  if (result.status === "success") {
    console.log(JSON.stringify(result.result, null, 2));
    process.exit(0);
  }

  console.error("Workflow did not finish successfully:", JSON.stringify(result, null, 2));
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});


