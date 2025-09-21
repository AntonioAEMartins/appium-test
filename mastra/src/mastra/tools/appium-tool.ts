import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { RuntimeContext } from "@mastra/core/runtime-context";

const FASTAPI_BASE_URL = "http://127.0.0.1:8000";

export const appiumTool = createTool({
  id: "appium-exec",
  description:
    "Execute Appium actions on a real iOS device via FastAPI bridge. The device parameters (udid, teamId, bundleId, deviceName) are provided via runtime context. Supported actions: get_page_source, screenshot, find_element, find_elements, tap, tap_nearest_below, send_keys, swipe, scroll, wait_for_element, get_element_attribute, is_element_displayed, get_window_size, set_implicit_wait, navigate_back. Use maxPageSourceSize parameter to limit page source size for better performance with complex apps.",
  inputSchema: z.object({
    action: z.enum([
      "get_page_source",
      "screenshot", 
      "find_element",
      "find_elements",
      "tap",
      "tap_nearest_below",
      "send_keys",
      "swipe",
      "scroll",
      "wait_for_element",
      "get_element_attribute",
      "is_element_displayed",
      "get_window_size",
      "set_implicit_wait",
      "navigate_back",
    ]),
    element: z
      .object({
        strategy: z.enum([
          "id",
          "xpath",
          "class_name",
          "accessibility_id",
          "name",
          "tag_name",
          "partial_link_text",
          "link_text",
        ]),
        value: z.string(),
      })
      .optional(),
    anchorElement: z
      .object({
        strategy: z.enum([
          "id",
          "xpath",
          "class_name",
          "accessibility_id",
          "name",
          "tag_name",
          "partial_link_text",
          "link_text",
        ]),
        value: z.string(),
      })
      .optional(),
    targetElement: z
      .object({
        strategy: z.enum([
          "id",
          "xpath",
          "class_name",
          "accessibility_id",
          "name",
          "tag_name",
          "partial_link_text",
          "link_text",
        ]),
        value: z.string(),
      })
      .optional(),
    coordinates: z
      .object({
        x: z.number().int(),
        y: z.number().int(),
      })
      .optional(),
    startCoordinates: z
      .object({ x: z.number().int(), y: z.number().int() })
      .optional(),
    endCoordinates: z
      .object({ x: z.number().int(), y: z.number().int() })
      .optional(),
    text: z.string().optional(),
    direction: z.enum(["up", "down", "left", "right"]).optional(),
    distance: z.number().int().positive().optional(),
    timeout: z.number().int().positive().optional(),
    attribute: z.string().optional(),
    maxPageSourceSize: z.number().int().positive().optional(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    result: z.any().optional(),
    error: z.string().optional(),
    raw: z.string().optional(),
  }),
  execute: async ({ context, runtimeContext }) => {
    const rc = runtimeContext as RuntimeContext | undefined;
    const udid = (rc?.get("udid") as string | undefined) || undefined;
    const teamId = (rc?.get("teamId") as string | undefined) || undefined;
    const bundleId = (rc?.get("bundleId") as string | undefined) || undefined;
    const deviceName = (rc?.get("deviceName") as string | undefined) || undefined;
    const timeoutMs = (rc?.get("toolTimeoutMs") as number | undefined) ?? 0;
    const maxPageSourceSize = (rc?.get("maxPageSourceSize") as number | undefined) || undefined;

    if (!udid || !teamId || !bundleId) {
      return {
        success: false,
        error:
          "Missing device context. Ensure runtimeContext has keys: udid, teamId, bundleId (and optional deviceName)",
      };
    }

    // Prepare the request payload for FastAPI
    const deviceConfig = {
      udid,
      team_id: teamId,
      bundle_id: bundleId,
      device_name: deviceName,
    };

    const actionData = {
      action: context.action,
      element: context.element,
      anchorElement: (context as any).anchorElement,
      targetElement: (context as any).targetElement,
      coordinates: context.coordinates,
      start_coordinates: context.startCoordinates,
      end_coordinates: context.endCoordinates,
      text: context.text,
      direction: context.direction,
      distance: context.distance,
      timeout: context.timeout,
      attribute: context.attribute,
      max_page_source_size: context.maxPageSourceSize || maxPageSourceSize,
    };

    const requestBody = {
      device_config: deviceConfig,
      action: actionData,
    };

    try {
      console.log(`[AppiumTool] Executing ${context.action} for device ${udid}`);
      
      // Make HTTP request to FastAPI server
      const fetchOptions: RequestInit = {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      };
      
      // Only set timeout if timeoutMs > 0 (0 means infinite timeout)
      if (timeoutMs > 0) {
        fetchOptions.signal = AbortSignal.timeout(timeoutMs);
      }
      
      const response = await fetch(`${FASTAPI_BASE_URL}/execute`, fetchOptions);

      if (!response.ok) {
        return {
          success: false,
          error: `FastAPI server returned ${response.status}: ${response.statusText}`,
        };
      }

      const result = await response.json();
      
      console.log(`[AppiumTool] Result: ${JSON.stringify(result).substring(0, 200)}...`);

      return {
        success: result.success,
        result: result.result,
        error: result.error,
        raw: result.raw_output,
      };

    } catch (error: any) {
      console.error(`[AppiumTool] Error:`, error);
      
      if (error.name === "TimeoutError") {
        return {
          success: false,
          error: `Request timed out after ${timeoutMs}ms`,
        };
      }
      
      return {
        success: false,
        error: `Failed to execute action: ${error.message}`,
      };
    }
  },
});