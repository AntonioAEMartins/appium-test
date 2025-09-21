#!/usr/bin/env python3
"""
Appium Test Application Entry Point

This script serves as the main entry point for the Appium test application.
It handles WebDriverAgent setup, Appium connection, and test execution.

Usage:
    python main.py --udid <device_udid> --team-id <team_id> --bundle-id <app_bundle_id> --prompt <test_prompt>

Examples:
    python main.py --udid 00008140-000448C83613001C --team-id U5SDW6Q82B --bundle-id com.apple.Preferences --prompt "Test Settings app"
    python main.py -u 00008140-000448C83613001C -t U5SDW6Q82B -b com.apple.Calculator -p "Calculator automation test"
"""

import argparse
import subprocess
import sys
import time
import os
import signal
import requests
from pathlib import Path
from typing import Optional
from appium import webdriver
from appium.options.ios import XCUITestOptions


class AppiumTestOrchestrator:
    """Main orchestrator for Appium test execution."""
    
    def __init__(self, udid: str, team_id: str, bundle_id: str, prompt: str, 
                 port: int = 8100, device_name: Optional[str] = None,
                 max_iterations: int = 3, workflow_mode: str = "agentic",
                 max_page_source_size: Optional[int] = None):
        self.udid = udid
        self.team_id = team_id
        self.bundle_id = bundle_id
        self.prompt = prompt
        self.port = port
        self.device_name = device_name or f"Device-{udid[:8]}"
        self.max_iterations = max_iterations
        self.workflow_mode = workflow_mode
        self.max_page_source_size = max_page_source_size
        self.wda_process: Optional[subprocess.Popen] = None
        self.driver: Optional[webdriver.Remote] = None
        
    def setup_wda(self) -> bool:
        """Launch WebDriverAgent using the run_wda.sh script."""
        script_path = Path(__file__).parent / "scripts" / "run_wda.sh"
        
        if not script_path.exists():
            print(f"ERROR: WebDriverAgent script not found at {script_path}")
            return False
            
        print(f"Starting WebDriverAgent for device {self.udid}...")
        
        # Make script executable
        os.chmod(script_path, 0o755)
        
        # Launch WDA script
        cmd = [
            str(script_path),
            "--udid", self.udid,
            "--team", self.team_id,
            "--port", str(self.port)
        ]
        
        try:
            self.wda_process = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                universal_newlines=True,
                preexec_fn=os.setsid  # Create new process group
            )
            
            # Wait for WDA to be ready (look for success indicators)
            timeout = 120  # 2 minutes
            start_time = time.time()
            
            while time.time() - start_time < timeout:
                if self.wda_process.poll() is not None:
                    print("ERROR: WebDriverAgent process terminated unexpectedly")
                    return False
                    
                # Check if WDA is responsive
                try:
                    import requests
                    response = requests.get(f"http://127.0.0.1:{self.port}/status", timeout=2)
                    if response.status_code == 200:
                        print("✓ WebDriverAgent is ready!")
                        return True
                except:
                    pass
                    
                time.sleep(2)
                print(".", end="", flush=True)
            
            print("\nERROR: Timeout waiting for WebDriverAgent to become ready")
            return False
            
        except Exception as e:
            print(f"ERROR: Failed to start WebDriverAgent: {e}")
            return False
    
    def create_appium_connection(self) -> bool:
        """Create Appium WebDriver connection."""
        print(f"Connecting to Appium server for {self.bundle_id}...")
        
        # Use the exact same configuration that worked in test.py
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
            "showXcodeLog": True
        })
        
        try:
            self.driver = webdriver.Remote("http://127.0.0.1:4723", options=options)
            print("✓ Appium connection established!")
            return True
        except Exception as e:
            print(f"ERROR: Failed to connect to Appium: {e}")
            return False
    
    def execute_test(self) -> bool:
        """Execute the test based on the provided prompt."""
        if not self.driver:
            print("ERROR: No Appium driver available")
            return False
            
        print(f"Executing test: '{self.prompt}'")
        
        try:
            # Basic test execution - get page source
            print("Getting application page source...")
            page_source = self.driver.page_source
            print(f"✓ Page source retrieved ({len(page_source)} characters)")
            
            # Here you can add more sophisticated test logic based on the prompt
            # For now, we'll just print some basic info
            print("\n" + "="*50)
            print("TEST EXECUTION RESULTS")
            print("="*50)
            print(f"Target App: {self.bundle_id}")
            print(f"Device: {self.device_name} ({self.udid})")
            print(f"Test Prompt: {self.prompt}")
            print(f"Page Source Length: {len(page_source)} characters")
            print("="*50)
            
            return True
            
        except Exception as e:
            print(f"ERROR: Test execution failed: {e}")
            return False

    def run_mastra_workflow(self) -> bool:
        """Run the Mastra workflow via HTTP API or direct execution."""
        workflow_names = {
            "agentic": "Agentic",
            "iterative": "Smart Iterative", 
            "enhanced": "Enhanced Agentic with Recovery",
            "direct": "Direct Agentic"
        }
        workflow_name = workflow_names.get(self.workflow_mode, "Agentic")
        
        # Use direct execution for high iteration counts or "direct" mode to avoid timeouts
        if self.workflow_mode == "direct" or self.max_iterations > 20:
            return self.run_mastra_direct(workflow_name)
        else:
            return self.run_mastra_http(workflow_name)
    
    def run_mastra_direct(self, workflow_name: str) -> bool:
        """Execute the Mastra workflow directly using Node.js subprocess to avoid HTTP timeouts."""
        print(f"Starting Mastra {workflow_name} workflow via direct execution...")
        print("Using direct execution to avoid HTTP timeouts...")
        
        mastra_dir = Path(__file__).parent.parent / "mastra"
        if not mastra_dir.exists():
            print(f"ERROR: Mastra directory not found at {mastra_dir}")
            return False
        
        # Set environment variables for the workflow
        env = os.environ.copy()
        env.update({
            "APPIUM_UDID": self.udid,
            "APPIUM_TEAM_ID": self.team_id,
            "APPIUM_BUNDLE_ID": self.bundle_id,
            "APPIUM_DEVICE_NAME": self.device_name,
            "TEST_PROMPT": self.prompt,
            "MAX_ITERS": str(self.max_iterations),
        })
        
        # Add max page source size if specified
        if self.max_page_source_size is not None:
            env["MAX_PAGE_SOURCE_SIZE"] = str(self.max_page_source_size)
        
        try:
            print("Executing Mastra workflow directly...")
            result = subprocess.run(
                ["npm", "run", "dev", "--", "--file", "src/mastra/run-workflow.ts"],
                cwd=mastra_dir,
                env=env,
                capture_output=True,
                text=True,
                timeout=None  # No timeout for direct execution
            )
            
            if result.returncode == 0:
                print(f"✓ Mastra {workflow_name} workflow completed successfully!")
                print(f"Output:\n{result.stdout}")
                return True
            else:
                print(f"ERROR: Mastra workflow failed with return code {result.returncode}")
                print(f"STDOUT: {result.stdout}")
                print(f"STDERR: {result.stderr}")
                return False
                
        except Exception as e:
            print(f"ERROR: Failed to execute Mastra workflow directly: {e}")
            return False
    
    def run_mastra_http(self, workflow_name: str) -> bool:
        """Execute the Mastra workflow via HTTP API."""
        print(f"Starting Mastra {workflow_name} workflow via HTTP API...")
        
        # Prepare the payload for the HTTP request
        payload = {
            "udid": self.udid,
            "teamId": self.team_id,
            "bundleId": self.bundle_id,
            "deviceName": self.device_name,
            "prompt": self.prompt,
            "maxIterations": self.max_iterations
        }
        
        # Add max page source size if specified
        if self.max_page_source_size is not None:
            payload["maxPageSourceSize"] = self.max_page_source_size
        
        # Select endpoint based on workflow mode
        endpoint_map = {
            "agentic": "run-agentic",
            "iterative": "run-smart-iterative",
            "enhanced": "run-enhanced-agentic"
        }
        endpoint = endpoint_map.get(self.workflow_mode, "run-agentic")
        
        try:
            # Make HTTP POST request to Mastra server
            mastra_url = f"http://127.0.0.1:4111/{endpoint}"
            print(f"Workflow Mode: {self.workflow_mode}")
            print(f"Sending request to {mastra_url}...")
            print(f"Payload: {payload}")
            
            response = requests.post(
                mastra_url,
                json=payload,
                timeout=None  # Infinite timeout for the workflow
            )
            
            if response.status_code == 200:
                result = response.json()
                print(f"✓ Mastra {workflow_name} workflow completed successfully!")
                
                # Enhanced output for iterative and enhanced workflows
                if self.workflow_mode in ["iterative", "enhanced"] and result.get("status") == "success":
                    output = result.get("result", {})
                    print("\n" + "="*60)
                    print("ITERATIVE WORKFLOW RESULTS")
                    print("="*60)
                    print(f"Goal Achieved: {'YES' if output.get('success') else 'NO'}")
                    print(f"Final Progress: {output.get('goal_progress', 0)}%")
                    print(f"Iterations Used: {output.get('iterations', 0)}")
                    print(f"Report: {output.get('report', 'No report')}")
                    
                    action_history = output.get('action_history', [])
                    if action_history:
                        print("\nAction History:")
                        for i, action in enumerate(action_history, 1):
                            print(f"  {i}. {action}")
                    print("="*60)
                else:
                    print("Response:", result)
                    
                return True
            else:
                print(f"ERROR: Mastra server returned status {response.status_code}")
                print("Response:", response.text)
                return False
                
        except requests.exceptions.ConnectionError:
            print("ERROR: Could not connect to Mastra server at http://127.0.0.1:4111")
            print("Make sure the Mastra server is running with: npm run dev")
            return False
        except requests.exceptions.Timeout:
            print(f"ERROR: Mastra {workflow_name} workflow timed out after 5 minutes")
            return False
        except Exception as e:
            print(f"ERROR: Failed to call Mastra {workflow_name} workflow: {e}")
            return False
    
    def cleanup(self):
        """Clean up resources."""
        print("\nCleaning up...")
        
        if self.driver:
            try:
                self.driver.quit()
                print("✓ Appium driver closed")
            except:
                pass
                
        if self.wda_process:
            try:
                # Terminate the entire process group
                os.killpg(os.getpgid(self.wda_process.pid), signal.SIGTERM)
                self.wda_process.wait(timeout=10)
                print("✓ WebDriverAgent process terminated")
            except:
                try:
                    os.killpg(os.getpgid(self.wda_process.pid), signal.SIGKILL)
                except:
                    pass
    
    def run(self) -> int:
        """Main execution flow."""
        try:
            print("="*60)
            print("APPIUM TEST APPLICATION")
            print("="*60)
            
            print(f"Target App: {self.bundle_id}")
            print(f"Device: {self.device_name} ({self.udid})")
            print(f"Test Prompt: {self.prompt}")
            print(f"Workflow Mode: {self.workflow_mode}")
            print("="*60)
            
            # Run selected workflow (agentic or iterative)
            if not self.run_mastra_workflow():
                return 1
                
            workflow_name = "Smart Iterative" if self.workflow_mode == "iterative" else "Agentic"
            print(f"\n✓ {workflow_name} test execution completed successfully!")
            return 0
            
        except KeyboardInterrupt:
            print("\n\nInterrupted by user")
            return 130
        except Exception as e:
            print(f"\nERROR: Unexpected error: {e}")
            return 1
        finally:
            self.cleanup()


def main():
    """Entry point with argument parsing."""
    parser = argparse.ArgumentParser(
        description="Appium Test Application Entry Point",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  %(prog)s --udid 00008140-000448C83613001C --team-id U5SDW6Q82B --bundle-id com.apple.Preferences --prompt "Open Settings and turn off WiFi"
  %(prog)s -u 00008140-000448C83613001C -t U5SDW6Q82B -b com.apple.Calculator -p "Open calculator and add 2+2" --workflow-mode iterative
  %(prog)s --udid 00008140-000448C83613001C --team-id U5SDW6Q82B --bundle-id com.apple.Preferences --prompt "Go to WiFi settings" --workflow-mode iterative --max-iterations 5
        """
    )
    
    parser.add_argument(
        "-u", "--udid",
        required=True,
        help="iOS device UDID"
    )
    
    parser.add_argument(
        "-t", "--team-id",
        required=True,
        help="Apple Developer Team ID (e.g., U5SDW6Q82B)"
    )
    
    parser.add_argument(
        "-b", "--bundle-id",
        required=True,
        help="Target app bundle ID (e.g., com.apple.Preferences)"
    )
    
    parser.add_argument(
        "-p", "--prompt",
        required=True,
        help="Test prompt describing what to test"
    )
    
    parser.add_argument(
        "--port",
        type=int,
        default=8100,
        help="WebDriverAgent port (default: 8100)"
    )
    
    parser.add_argument(
        "--device-name",
        help="Device name (optional, will be auto-generated if not provided)"
    )
    
    parser.add_argument(
        "--max-iterations",
        type=int,
        default=3,
        help="Maximum planning/execution iterations for the workflow (default: 3)"
    )
    
    parser.add_argument(
        "--workflow-mode",
        choices=["agentic", "iterative", "enhanced", "direct"],
        default="agentic",
        help="Workflow mode: 'agentic' for original, 'iterative' for smart iterative, 'enhanced' for enhanced with recovery, 'direct' for direct execution avoiding HTTP timeouts (default: agentic)"
    )
    
    parser.add_argument(
        "--max-page-source-size",
        type=int,
        help="Maximum page source size in characters to limit accessibility tree for performance (e.g., 50000 for WhatsApp)"
    )
    
    args = parser.parse_args()
    
    # Create and run orchestrator
    orchestrator = AppiumTestOrchestrator(
        udid=args.udid,
        team_id=args.team_id,
        bundle_id=args.bundle_id,
        prompt=args.prompt,
        port=args.port,
        device_name=args.device_name,
        max_iterations=args.max_iterations,
        workflow_mode=args.workflow_mode,
        max_page_source_size=args.max_page_source_size
    )
    
    sys.exit(orchestrator.run())


if __name__ == "__main__":
    main()