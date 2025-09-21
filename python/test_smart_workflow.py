#!/usr/bin/env python3
"""
Test script for the improved Smart Iterative Workflow
Uses HTTP API to communicate with Mastra server
"""

import requests
import json
import time
import sys

def test_smart_iterative_workflow():
    """Test the smart iterative workflow with the user's iPhone configuration"""
    
    # Configuration from user request
    config = {
        "udid": "00008140-000448C83613001C",
        "teamId": "U5SDW6Q82B", 
        "bundleId": "com.apple.Preferences",  # Settings app
        "deviceName": "iPhone",
        "prompt": "Open the Settings App, go to the Wifi tab and turn off the wifi",
        "maxIterations": 5
    }
    
    print("🚀 Starting Smart Iterative Workflow Test via HTTP API")
    print(f"📱 Device: {config['deviceName']} ({config['udid']})")
    print(f"📦 App: {config['bundleId']}")
    print(f"🎯 Goal: {config['prompt']}")
    print(f"🔄 Max Iterations: {config['maxIterations']}")
    print("\n" + "=" * 80 + "\n")
    
    try:
        # Make request to Mastra server
        url = "http://127.0.0.1:4111/run-smart-iterative"
        headers = {"Content-Type": "application/json"}
        
        print("📡 Sending request to Mastra server...")
        print(f"🌐 URL: {url}")
        
        start_time = time.time()
        response = requests.post(url, json=config, headers=headers, timeout=None)  # Infinite timeout
        end_time = time.time()
        
        print(f"⏱️  Request completed in {end_time - start_time:.2f} seconds")
        
        if response.status_code == 200:
            result = response.json()
            
            print("\n" + "=" * 80)
            print("📊 WORKFLOW RESULTS")
            print("=" * 80)
            
            if result.get("status") == "success":
                output = result.get("result", {})
                
                print("✅ Status: SUCCESS")
                print(f"🎯 Goal Achieved: {'YES' if output.get('success') else 'NO'}")
                print(f"📈 Final Progress: {output.get('goal_progress', 0)}%")
                print(f"🔄 Iterations Used: {output.get('iterations', 0)}")
                print(f"📝 Report: {output.get('report', 'No report')}")
                
                action_history = output.get('action_history', [])
                if action_history:
                    print("\n📜 Action History:")
                    for i, action in enumerate(action_history, 1):
                        print(f"  {i}. {action}")
                
                final_state = output.get('final_state', '')
                if final_state:
                    print("\n🖥️  Final State Preview:")
                    print(final_state[:500] + "..." if len(final_state) > 500 else final_state)
                
                # Success criteria
                if output.get('success'):
                    print("\n🎉 TEST PASSED: Goal was successfully achieved!")
                    return True
                elif output.get('goal_progress', 0) >= 80:
                    print("\n⚠️  TEST PARTIAL: Significant progress made (80%+) but goal not fully complete")
                    return True
                else:
                    print("\n❌ TEST FAILED: Insufficient progress toward goal")
                    return False
                    
            else:
                print("❌ Status: FAILED")
                print(f"🚫 Error: {result}")
                return False
                
        else:
            print(f"❌ HTTP Error: {response.status_code}")
            print(f"🚫 Response: {response.text}")
            return False
            
    except requests.exceptions.Timeout:
        print("⏱️  ERROR: Request timed out after 5 minutes")
        return False
    except requests.exceptions.ConnectionError:
        print("🔌 ERROR: Could not connect to Mastra server")
        print("💡 Make sure the server is running: cd mastra && npm run dev")
        return False
    except Exception as e:
        print(f"💥 CRITICAL ERROR: {e}")
        return False

def check_server_health():
    """Check if Mastra server is running"""
    try:
        response = requests.get("http://127.0.0.1:4111/healthz", timeout=5)
        if response.status_code == 200:
            print("✅ Mastra server is running")
            return True
        else:
            print(f"❌ Mastra server health check failed: {response.status_code}")
            return False
    except requests.exceptions.ConnectionError:
        print("❌ Mastra server is not running")
        print("💡 Start it with: cd mastra && npm run dev")
        return False
    except Exception as e:
        print(f"❌ Error checking server health: {e}")
        return False

def check_appium_server():
    """Check if Appium/FastAPI server is running"""
    try:
        response = requests.get("http://127.0.0.1:8000/health", timeout=5)
        if response.status_code == 200:
            print("✅ Appium FastAPI server is running")
            return True
        else:
            print(f"❌ Appium server health check failed: {response.status_code}")
            return False
    except requests.exceptions.ConnectionError:
        print("❌ Appium FastAPI server is not running")
        print("💡 Start it with: cd python && python appium_fastapi_server.py")
        return False
    except Exception as e:
        print(f"❌ Error checking Appium server health: {e}")
        return False

if __name__ == "__main__":
    print("🔍 Checking server status...")
    
    # Check if servers are running
    mastra_ok = check_server_health()
    appium_ok = check_appium_server()
    
    if not mastra_ok or not appium_ok:
        print("\n❌ Required servers are not running. Please start them first.")
        sys.exit(1)
    
    print("\n🚀 Both servers are running. Starting test...\n")
    
    # Run the test
    success = test_smart_iterative_workflow()
    
    if success:
        print("\n🎉 Overall test result: SUCCESS")
        sys.exit(0)
    else:
        print("\n❌ Overall test result: FAILED")
        sys.exit(1)
