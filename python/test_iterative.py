#!/usr/bin/env python3
"""
Quick test script for the Smart Iterative Workflow
"""

import subprocess
import sys
from pathlib import Path

def run_iterative_test():
    """Run the test using the iterative workflow mode"""
    
    # Configuration from user request
    config = {
        "udid": "00008140-000448C83613001C",
        "team_id": "U5SDW6Q82B",
        "bundle_id": "com.apple.Preferences",
        "prompt": "Open the Settings App, go to the Wifi tab and turn off the wifi",
        "max_iterations": 5,
        "workflow_mode": "iterative"
    }
    
    print("🚀 Starting Smart Iterative Workflow Test via main.py")
    print(f"📱 Device: {config['udid']}")
    print(f"📦 App: {config['bundle_id']}")
    print(f"🎯 Goal: {config['prompt']}")
    print(f"🔄 Max Iterations: {config['max_iterations']}")
    print(f"⚙️  Workflow Mode: {config['workflow_mode']}")
    print("\n" + "=" * 80 + "\n")
    
    # Build command
    main_script = Path(__file__).parent / "main.py"
    cmd = [
        "python3",
        str(main_script),
        "--udid", config["udid"],
        "--team-id", config["team_id"],
        "--bundle-id", config["bundle_id"],
        "--prompt", config["prompt"],
        "--max-iterations", str(config["max_iterations"]),
        "--workflow-mode", config["workflow_mode"]
    ]
    
    print("📡 Executing command:")
    print(" ".join(cmd))
    print("\n" + "=" * 80 + "\n")
    
    try:
        # Run the main script
        result = subprocess.run(cmd, check=False, cwd=Path(__file__).parent)
        
        if result.returncode == 0:
            print("\n🎉 Test completed successfully!")
            return True
        else:
            print(f"\n❌ Test failed with exit code: {result.returncode}")
            return False
            
    except KeyboardInterrupt:
        print("\n⏹️  Test interrupted by user")
        return False
    except Exception as e:
        print(f"\n💥 Error running test: {e}")
        return False

if __name__ == "__main__":
    success = run_iterative_test()
    sys.exit(0 if success else 1)
