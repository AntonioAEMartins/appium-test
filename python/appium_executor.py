#!/usr/bin/env python3
"""
Appium Action Executor

This script executes Appium actions based on JSON input from the Mastra TypeScript tool.
It connects to an existing Appium server and performs various mobile automation tasks.
"""

import argparse
import json
import sys
import os
import time
import base64
from pathlib import Path
from typing import Dict, Any, Optional
from appium import webdriver
from appium.options.ios import XCUITestOptions
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.common.exceptions import TimeoutException, NoSuchElementException


class AppiumExecutor:
    def __init__(self, udid: str, team_id: str, bundle_id: str, device_name: str = None):
        self.udid = udid
        self.team_id = team_id
        self.bundle_id = bundle_id
        self.device_name = device_name or f"Device-{udid[:8]}"
        self.driver: Optional[webdriver.Remote] = None
        
    def connect(self) -> bool:
        """Connect to Appium server"""
        try:
            options = XCUITestOptions()
            options.load_capabilities({
                "platformName": "iOS",
                "automationName": "XCUITest", 
                "udid": self.udid,
                "deviceName": self.device_name,
                "bundleId": self.bundle_id,
                "xcodeOrgId": self.team_id,
                "xcodeSigningId": "Apple Development",
                "updatedWDABundleId": "com.antonio.WebDriverAgentRunner",
                "wdaLaunchTimeout": 60000,
                "showXcodeLog": True,
                "noReset": True
            })
            
            self.driver = webdriver.Remote("http://127.0.0.1:4723", options=options)
            return True
        except Exception as e:
            raise Exception(f"Failed to connect to Appium: {e}")
    
    def get_by_strategy(self, strategy: str) -> str:
        """Convert strategy string to Selenium By constant"""
        strategy_map = {
            "id": By.ID,
            "xpath": By.XPATH,
            "class_name": By.CLASS_NAME,
            "accessibility_id": "accessibility id",
            "name": By.NAME,
            "tag_name": By.TAG_NAME,
            "partial_link_text": By.PARTIAL_LINK_TEXT,
            "link_text": By.LINK_TEXT
        }
        return strategy_map.get(strategy, By.XPATH)
    
    def screenshot(self) -> Dict[str, Any]:
        """Take a screenshot"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
                
            # Create screenshots directory if it doesn't exist
            screenshots_dir = Path("screenshots")
            screenshots_dir.mkdir(exist_ok=True)
            
            # Generate filename with timestamp
            timestamp = int(time.time())
            filename = f"screenshot_{timestamp}.png"
            filepath = screenshots_dir / filename
            
            # Take screenshot and save
            screenshot_data = self.driver.get_screenshot_as_png()
            with open(filepath, "wb") as f:
                f.write(screenshot_data)
            
            return {
                "screenshot_path": str(filepath),
                "timestamp": timestamp
            }
        except Exception as e:
            raise Exception(f"Failed to take screenshot: {e}")
    
    def get_page_source(self, max_size: Optional[int] = None) -> Dict[str, Any]:
        """Get the page source XML, optionally limited by size"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            page_source = self.driver.page_source
            original_size = len(page_source)
            
            # If max_size is specified and page source exceeds it, truncate
            if max_size and original_size > max_size:
                page_source = page_source[:max_size]
                # Try to end at a complete XML tag to avoid breaking the XML structure
                last_tag_end = page_source.rfind('>')
                if last_tag_end > max_size * 0.8:  # If we find a tag end in the last 20%, use it
                    page_source = page_source[:last_tag_end + 1]
                
                return {
                    "page_source": page_source,
                    "truncated": True,
                    "original_size": original_size,
                    "truncated_size": len(page_source)
                }
            
            return {
                "page_source": page_source,
                "truncated": False,
                "size": original_size
            }
        except Exception as e:
            raise Exception(f"Failed to get page source: {e}")
    
    def find_element(self, element: Dict[str, str]) -> Dict[str, Any]:
        """Find an element and return its info"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            strategy = self.get_by_strategy(element["strategy"])
            value = element["value"]
            
            if element["strategy"] == "accessibility_id":
                el = self.driver.find_element(strategy, value)
            else:
                el = self.driver.find_element(strategy, value)
            
            # Get element info
            return {
                "element_found": True,
                "element_id": el.id if hasattr(el, 'id') else None,
                "location": el.location,
                "size": el.size,
                "text": el.text,
                "displayed": el.is_displayed(),
                "enabled": el.is_enabled()
            }
        except (NoSuchElementException, TimeoutException):
            return {"element_found": False}
        except Exception as e:
            raise Exception(f"Failed to find element: {e}")
    
    def find_elements(self, element: Dict[str, str]) -> Dict[str, Any]:
        """Find elements and return basic info (locations/sizes)"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            strategy = self.get_by_strategy(element["strategy"])
            value = element["value"]
            if element["strategy"] == "accessibility_id":
                els = self.driver.find_elements(strategy, value)
            else:
                els = self.driver.find_elements(strategy, value)
            infos = []
            for el in els:
                try:
                    rect = el.rect if hasattr(el, "rect") else {**el.location, **el.size}
                except Exception:
                    rect = {**el.location, **el.size}
                infos.append({
                    "element_id": getattr(el, 'id', None),
                    "location": el.location,
                    "size": el.size,
                    "rect": rect,
                    "text": getattr(el, 'text', ''),
                    "displayed": el.is_displayed(),
                    "enabled": el.is_enabled(),
                })
            return {"count": len(infos), "elements": infos}
        except Exception as e:
            raise Exception(f"Failed to find elements: {e}")
    
    def tap(self, element: Optional[Dict[str, str]] = None, coordinates: Optional[Dict[str, int]] = None) -> Dict[str, Any]:
        """Tap on an element or coordinates"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            if element:
                strategy = self.get_by_strategy(element["strategy"])
                value = element["value"]
                
                if element["strategy"] == "accessibility_id":
                    el = self.driver.find_element(strategy, value)
                else:
                    el = self.driver.find_element(strategy, value)
                
                el.click()
                return {"action": "tap", "target": "element", "selector": element}
            
            elif coordinates:
                self.driver.tap([(coordinates["x"], coordinates["y"])])
                return {"action": "tap", "target": "coordinates", "coordinates": coordinates}
            
            else:
                raise Exception("Either element or coordinates must be provided for tap action")
                
        except Exception as e:
            raise Exception(f"Failed to tap: {e}")
    
    def send_keys(self, element: Dict[str, str], text: str) -> Dict[str, Any]:
        """Send keys to an element"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            strategy = self.get_by_strategy(element["strategy"])
            value = element["value"]
            
            if element["strategy"] == "accessibility_id":
                el = self.driver.find_element(strategy, value)
            else:
                el = self.driver.find_element(strategy, value)
            
            # If text is empty, just clear the field
            if text == "":
                el.clear()
            else:
                # Clear first, then send the text
                el.clear()
                el.send_keys(text)
            
            return {"action": "send_keys", "text": text, "selector": element}
        except Exception as e:
            raise Exception(f"Failed to send keys: {e}")
    
    def swipe(self, start_coordinates: Dict[str, int], end_coordinates: Dict[str, int]) -> Dict[str, Any]:
        """Perform swipe action"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            self.driver.swipe(
                start_coordinates["x"], start_coordinates["y"],
                end_coordinates["x"], end_coordinates["y"],
                duration=800
            )
            
            return {
                "action": "swipe",
                "start": start_coordinates,
                "end": end_coordinates
            }
        except Exception as e:
            raise Exception(f"Failed to swipe: {e}")
    
    def scroll(self, direction: str, distance: Optional[int] = None) -> Dict[str, Any]:
        """Scroll in specified direction"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            # Get window size
            size = self.driver.get_window_size()
            width = size["width"]
            height = size["height"]
            
            # Calculate scroll coordinates based on direction
            center_x = width // 2
            center_y = height // 2
            scroll_distance = distance or height // 3
            
            if direction == "up":
                start_x, start_y = center_x, center_y + scroll_distance
                end_x, end_y = center_x, center_y - scroll_distance
            elif direction == "down":
                start_x, start_y = center_x, center_y - scroll_distance
                end_x, end_y = center_x, center_y + scroll_distance
            elif direction == "left":
                start_x, start_y = center_x + scroll_distance, center_y
                end_x, end_y = center_x - scroll_distance, center_y
            elif direction == "right":
                start_x, start_y = center_x - scroll_distance, center_y
                end_x, end_y = center_x + scroll_distance, center_y
            else:
                raise Exception(f"Invalid scroll direction: {direction}")
            
            self.driver.swipe(start_x, start_y, end_x, end_y, duration=800)
            
            return {
                "action": "scroll",
                "direction": direction,
                "distance": scroll_distance
            }
        except Exception as e:
            raise Exception(f"Failed to scroll: {e}")
    
    def wait_for_element(self, element: Dict[str, str], timeout: int = 10) -> Dict[str, Any]:
        """Wait for element to be present"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            strategy = self.get_by_strategy(element["strategy"])
            value = element["value"]
            
            wait = WebDriverWait(self.driver, timeout)
            
            if element["strategy"] == "accessibility_id":
                el = wait.until(EC.presence_of_element_located((strategy, value)))
            else:
                el = wait.until(EC.presence_of_element_located((strategy, value)))
            
            return {
                "element_found": True,
                "location": el.location,
                "size": el.size,
                "timeout": timeout
            }
        except TimeoutException:
            return {"element_found": False, "timeout": timeout}
        except Exception as e:
            raise Exception(f"Failed to wait for element: {e}")
    
    def get_element_attribute(self, element: Dict[str, str], attribute: str) -> Dict[str, Any]:
        """Get attribute from element"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            strategy = self.get_by_strategy(element["strategy"])
            value = element["value"]
            
            if element["strategy"] == "accessibility_id":
                el = self.driver.find_element(strategy, value)
            else:
                el = self.driver.find_element(strategy, value)
            
            attr_value = el.get_attribute(attribute)
            
            return {
                "attribute": attribute,
                "value": attr_value,
                "selector": element
            }
        except Exception as e:
            raise Exception(f"Failed to get element attribute: {e}")
    
    def is_element_displayed(self, element: Dict[str, str]) -> Dict[str, Any]:
        """Check if element is displayed"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            strategy = self.get_by_strategy(element["strategy"])
            value = element["value"]
            
            try:
                if element["strategy"] == "accessibility_id":
                    el = self.driver.find_element(strategy, value)
                else:
                    el = self.driver.find_element(strategy, value)
                
                return {
                    "element_found": True,
                    "displayed": el.is_displayed(),
                    "selector": element
                }
            except NoSuchElementException:
                return {
                    "element_found": False,
                    "displayed": False,
                    "selector": element
                }
        except Exception as e:
            raise Exception(f"Failed to check if element is displayed: {e}")
    
    def get_window_size(self) -> Dict[str, Any]:
        """Get current window size"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            size = self.driver.get_window_size()
            return {"window_size": size}
        except Exception as e:
            raise Exception(f"Failed to get window size: {e}")
    
    def set_implicit_wait(self, timeout: int) -> Dict[str, Any]:
        """Set implicit wait timeout"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            self.driver.implicitly_wait(timeout)
            return {"implicit_wait": timeout}
        except Exception as e:
            raise Exception(f"Failed to set implicit wait: {e}")
    
    def navigate_back(self) -> Dict[str, Any]:
        """Navigate back using native back/close heuristics"""
        try:
            if not self.driver:
                raise Exception("Driver not connected")
            
            # iOS: try navigationBar back button, fallback to driver.back()
            try:
                # Common iOS back button accessibility identifiers
                candidates = [
                    (By.ACCESSIBILITY_ID, "Back"),
                    (By.ACCESSIBILITY_ID, "Close"),
                    (By.ACCESSIBILITY_ID, "Cancel"),
                    (By.NAME, "Back"),
                    (By.NAME, "Close"),
                    (By.NAME, "Cancel"),
                ]
                for by, value in candidates:
                    try:
                        el = self.driver.find_element(by, value)
                        if el and el.is_enabled():
                            el.click()
                            return {"action": "navigate_back", "method": "tap_button", "label": value}
                    except Exception:
                        pass
            except Exception:
                pass
            
            # Generic back
            try:
                self.driver.back()
                return {"action": "navigate_back", "method": "driver.back"}
            except Exception:
                pass
            
            # Try swipe-from-left-edge gesture (iOS back gesture)
            try:
                size = self.driver.get_window_size()
                height = size["height"]
                start_x = int(size["width"] * 0.05)
                end_x = int(size["width"] * 0.6)
                y = int(height * 0.5)
                self.driver.swipe(start_x, y, end_x, y, duration=500)
                return {"action": "navigate_back", "method": "edge_swipe"}
            except Exception:
                pass
            
            raise Exception("No back navigation method succeeded")
        except Exception as e:
            raise Exception(f"Failed to navigate back: {e}")
    
    def execute_action(self, action_data: Dict[str, Any]) -> Dict[str, Any]:
        """Execute an action based on action data"""
        action = action_data["action"]
        
        try:
            if action == "screenshot":
                return self.screenshot()
            
            elif action == "get_page_source":
                return self.get_page_source(action_data.get("max_page_source_size"))
            
            elif action == "find_element":
                return self.find_element(action_data["element"])
            
            elif action == "find_elements":
                return self.find_elements(action_data["element"])
            
            elif action == "tap":
                return self.tap(
                    element=action_data.get("element"),
                    coordinates=action_data.get("coordinates")
                )
            
            elif action == "tap_nearest_below":
                anchor = action_data.get("anchorElement")
                target = action_data.get("targetElement")
                if not anchor or not target:
                    raise Exception("tap_nearest_below requires anchorElement and targetElement")
                # Locate anchor element (e.g., Walgreens text)
                anchor_by = self.get_by_strategy(anchor["strategy"])
                anchor_val = anchor["value"]
                anchor_el = self.driver.find_element(anchor_by, anchor_val)
                anchor_rect = anchor_el.rect if hasattr(anchor_el, "rect") else {**anchor_el.location, **anchor_el.size}
                anchor_center_y = anchor_rect["y"] + anchor_rect["height"] / 2.0
                # Gather candidate target elements (e.g., View receipt buttons)
                target_by = self.get_by_strategy(target["strategy"])
                target_val = target["value"]
                candidates = self.driver.find_elements(target_by, target_val)
                if not candidates:
                    raise Exception("No candidate target elements found")
                # Choose the target with smallest positive deltaY from anchor
                best = None
                best_delta = None
                for el in candidates:
                    try:
                        rect = el.rect if hasattr(el, "rect") else {**el.location, **el.size}
                        el_center_y = rect["y"] + rect["height"] / 2.0
                        delta = el_center_y - anchor_center_y
                        if delta > 0 and (best_delta is None or delta < best_delta):
                            best = el
                            best_delta = delta
                    except Exception:
                        continue
                if not best:
                    raise Exception("No target element found below anchor")
                best.click()
                return {
                    "action": "tap_nearest_below",
                    "anchor": anchor,
                    "target": target,
                    "deltaY": best_delta,
                }
            
            elif action == "send_keys":
                return self.send_keys(action_data["element"], action_data["text"])
            
            elif action == "swipe":
                return self.swipe(
                    action_data["startCoordinates"],
                    action_data["endCoordinates"]
                )
            
            elif action == "scroll":
                return self.scroll(
                    action_data.get("direction", "down"),  # Default to down if not specified
                    action_data.get("distance")
                )
            
            elif action == "wait_for_element":
                return self.wait_for_element(
                    action_data["element"],
                    action_data.get("timeout", 10)
                )
            
            elif action == "get_element_attribute":
                return self.get_element_attribute(
                    action_data["element"],
                    action_data["attribute"]
                )
            
            elif action == "is_element_displayed":
                return self.is_element_displayed(action_data["element"])
            
            elif action == "get_window_size":
                return self.get_window_size()
            
            elif action == "set_implicit_wait":
                return self.set_implicit_wait(action_data.get("timeout", 10))
            
            elif action == "navigate_back":
                return self.navigate_back()
            
            else:
                raise Exception(f"Unknown action: {action}")
                
        except Exception as e:
            raise Exception(f"Action '{action}' failed: {e}")
    
    def close(self):
        """Close the driver connection"""
        if self.driver:
            try:
                self.driver.quit()
            except:
                pass
            self.driver = None


def main():
    parser = argparse.ArgumentParser(description="Execute Appium actions")
    parser.add_argument("--udid", required=True, help="Device UDID")
    parser.add_argument("--team-id", required=True, help="Apple Developer Team ID")
    parser.add_argument("--bundle-id", required=True, help="App bundle ID")
    parser.add_argument("--action", required=True, help="JSON string containing action data")
    parser.add_argument("--device-name", help="Device name")
    
    args = parser.parse_args()
    
    executor = None
    
    try:
        # Parse action JSON
        action_data = json.loads(args.action)
        
        # Create executor
        executor = AppiumExecutor(
            udid=args.udid,
            team_id=args.team_id,
            bundle_id=args.bundle_id,
            device_name=args.device_name
        )
        
        # Connect to Appium
        executor.connect()
        
        # Execute action
        result = executor.execute_action(action_data)
        
        # Output result as JSON
        print(json.dumps(result))
        
    except Exception as e:
        error_result = {
            "error": str(e),
            "success": False
        }
        print(json.dumps(error_result))
        sys.exit(1)
        
    finally:
        if executor:
            executor.close()


if __name__ == "__main__":
    main()
