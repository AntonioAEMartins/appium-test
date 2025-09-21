# Intelligent Appium iOS Automation System

## Overview
This project provides an intelligent iOS automation system using Appium with AI-powered workflow orchestration. The system consists of multiple components working together to provide advanced mobile app testing capabilities with goal-oriented automation.

### System Architecture

The system has three main components that must run simultaneously:

1. **Appium Server** (localhost:4723) - iOS device communication
2. **Python FastAPI Server** (localhost:8000) - Appium action executor
3. **Mastra Workflow Server** (localhost:4111) - AI workflow orchestration

### Key Features

- **Smart Iterative Workflows**: AI agents that plan, execute, and evaluate actions
- **State Validation**: Accessibility tree analysis for action verification  
- **Goal Progress Tracking**: Percentage-based progress monitoring
- **Retry Logic**: Fallback selectors and error recovery
- **Multiple Workflow Modes**: Choose between agentic and iterative approaches

## Prerequisites

- macOS with Xcode installed
- iPhone connected via USB
- iPhone configured for development (Developer Mode enabled)
- Python 3.x with virtual environment
- Node.js and npm
- Appium server installed globally
- Apple Developer account (free or paid)

## Installation

### 1. Install System Dependencies

**Install Appium:**
```bash
npm install -g appium
appium driver install xcuitest
```

**Install Node.js dependencies (Mastra):**
```bash
cd ../mastra
npm install
```

### 2. Setup Python Environment
```bash
# Navigate to python directory
cd python

# Create virtual environment
python3 -m venv env

# Activate virtual environment
source env/bin/activate

# Install dependencies
pip install -r requirements.txt
```

### 3. Environment Configuration

**Required Environment Variables for Mastra (optional):**
```bash
# In mastra directory, create .env file:
OPENAI_API_KEY=your_openai_api_key_here
```

### 4. Configure iPhone
- Connect iPhone via USB
- Enable Developer Mode: Settings → Privacy & Security → Developer Mode
- Trust the computer when prompted
- Keep iPhone unlocked during testing

## System Startup (Execution Order)

The system requires three servers to run simultaneously. Start them in this order:

### Step 1: Start Appium Server
Open **Terminal 1** and start Appium:
```bash
appium --address 127.0.0.1 --port 4723
```
✅ **Wait for**: `"The server is ready to accept new connections"`

### Step 2: Start Python FastAPI Server  
Open **Terminal 2** and start the Python bridge:
```bash
cd python
source env/bin/activate
python3 appium_fastapi_server.py
```
✅ **Wait for**: `"Uvicorn running on http://127.0.0.1:8000"`

### Step 3: Start Mastra Workflow Server
Open **Terminal 3** and start Mastra:
```bash
cd mastra  
npm run dev
```
✅ **Wait for**: `"Local server started on port 4111"`

### Step 4: Verify All Services
Check that all services are running:
```bash
# Test Appium (should return status)
curl http://127.0.0.1:4723/status

# Test FastAPI (should return health status) 
curl http://127.0.0.1:8000/health

# Test Mastra (should return {"ok":true})
curl http://127.0.0.1:4111/healthz
```

## Running Automation Tests

### Method 1: Using main.py (Recommended)

**Agentic Workflow (Original):**
```bash
cd python
source env/bin/activate

python3 main.py \
  --udid "YOUR_DEVICE_UDID" \
  --team-id "YOUR_TEAM_ID" \
  --bundle-id "com.apple.Preferences" \
  --prompt "Open Settings and go to WiFi settings" \
  --workflow-mode agentic \
  --max-iterations 3
```

**Smart Iterative Workflow (Enhanced):**
```bash
python3 main.py \
  --udid "YOUR_DEVICE_UDID" \
  --team-id "YOUR_TEAM_ID" \
  --bundle-id "com.apple.Preferences" \
  --prompt "Open the Settings App, go to the Wifi tab and turn off the wifi" \
  --workflow-mode iterative \
  --max-iterations 5
```

### Method 2: Direct HTTP API Calls

**Test Agentic Workflow:**
```bash
curl -X POST http://127.0.0.1:4111/run-agentic \
  -H "Content-Type: application/json" \
  -d '{
    "udid": "YOUR_DEVICE_UDID",
    "teamId": "YOUR_TEAM_ID", 
    "bundleId": "com.apple.Preferences",
    "prompt": "Open Settings and navigate to WiFi",
    "maxIterations": 3
  }'
```

**Test Smart Iterative Workflow:**
```bash
curl -X POST http://127.0.0.1:4111/run-smart-iterative \
  -H "Content-Type: application/json" \
  -d '{
    "udid": "YOUR_DEVICE_UDID",
    "teamId": "YOUR_TEAM_ID",
    "bundleId": "com.apple.Preferences", 
    "prompt": "Turn off WiFi in Settings",
    "maxIterations": 5
  }'
```

## Expected Output

### Successful Test Execution

**Agentic Workflow Output:**
```
============================================================
APPIUM TEST APPLICATION
============================================================
Target App: com.apple.Preferences
Device: iPhone (00008140-000448C83613001C)
Test Prompt: Open Settings and go to WiFi settings
Workflow Mode: agentic
============================================================
Starting Mastra Agentic workflow via HTTP API...
✓ Mastra Agentic workflow completed successfully!
✓ Agentic test execution completed successfully!
```

**Smart Iterative Workflow Output:**
```
============================================================
APPIUM TEST APPLICATION  
============================================================
Target App: com.apple.Preferences
Device: iPhone (00008140-000448C83613001C)
Test Prompt: Open the Settings App, go to the Wifi tab and turn off the wifi
Workflow Mode: iterative
============================================================

ITERATIVE WORKFLOW RESULTS
============================================================
Goal Achieved: YES
Final Progress: 100%
Iterations Used: 3
Report: ✅ Goal successfully completed in 3 iterations

Action History:
  1. Iteration 1: Tap on Wi-Fi settings - SUCCESS
  2. Iteration 2: Locate WiFi toggle switch - SUCCESS  
  3. Iteration 3: Turn off WiFi switch - SUCCESS
============================================================
```

### Detailed Execution Logs

During execution, you'll see detailed logs showing:
- **State Analysis**: Current accessibility tree analysis
- **Action Planning**: AI reasoning for next steps
- **Progress Tracking**: Percentage completion toward goal
- **Error Recovery**: Fallback strategies when actions fail

## Configuration

### Device Configuration Parameters

The system requires these device-specific parameters:

```bash
# Required for all workflows
--udid "00008140-000448C83613001C"     # Your iPhone's UDID
--team-id "U5SDW6Q82B"                 # Your Apple Developer Team ID  
--bundle-id "com.apple.Preferences"     # Target app bundle ID

# Optional parameters
--device-name "iPhone"                  # Device display name
--max-iterations 5                      # Maximum workflow iterations
--workflow-mode iterative               # 'agentic' or 'iterative'
```

### Workflow Mode Comparison

| Feature | Agentic Workflow | Smart Iterative Workflow |
|---------|------------------|---------------------------|
| **Planning** | Single plan execution | Step-by-step adaptive planning |
| **State Validation** | Basic | Advanced accessibility tree analysis |
| **Progress Tracking** | Limited | Percentage-based with detailed reporting |
| **Error Recovery** | Basic retry | Intelligent fallback selectors |
| **Goal Evaluation** | Simple satisfaction check | Comprehensive goal progress assessment |
| **Best For** | Simple tasks | Complex multi-step goals |

### Finding Your Configuration Values

**iPhone UDID:**
```bash
system_profiler SPUSBDataType | grep -A 10 "iPhone:" | grep "Serial Number"
```

**Team ID:**
```bash
security find-identity -v -p codesigning | grep "Apple Development"
```

## Troubleshooting

### Appium Server Not Running
Error: `Connection refused (port 4723)`
- Solution: Start Appium server with `appium --address 127.0.0.1 --port 4723`

### WebDriverAgent Installation Issues
Error: `No signing certificate "iOS Development" found`
- Open Xcode → Settings → Accounts
- Add your Apple ID
- Download manual profiles if needed

### Trust Issues
Error: `Unable to launch because it has an invalid code signature`
- This usually resolves automatically after the first successful run
- If persistent: iPhone Settings → General → VPN & Device Management → Trust your developer certificate

### Device Not Found
- Ensure iPhone is connected via USB
- iPhone must be unlocked
- Trust the computer if prompted

## Automating Other Apps

To automate a different app, change the `bundleId` in main.py:
```python
"bundleId": "com.example.yourapp",  # Replace with your target app
```

Common Apple app bundle IDs:
- Safari: `com.apple.mobilesafari`
- Messages: `com.apple.MobileSMS`
- Photos: `com.apple.mobileslideshow`
- Calendar: `com.apple.mobilecal`

## Project Structure

```
appium-test/
├── python/                           # Python FastAPI server & test scripts
│   ├── env/                         # Python virtual environment
│   ├── main.py                      # Main test orchestrator script
│   ├── appium_fastapi_server.py     # FastAPI bridge server
│   ├── appium_executor.py           # Appium action executor
│   ├── requirements.txt             # Python dependencies
│   ├── README.md                    # This documentation
│   └── scripts/                     # Utility scripts
│       └── run_wda.sh              # WebDriverAgent runner
├── mastra/                          # Mastra AI workflow orchestration
│   ├── src/
│   │   └── mastra/
│   │       ├── agents/              # AI agents
│   │       │   ├── planner-agent.ts        # Action planning
│   │       │   ├── execution-agent.ts      # Action execution
│   │       │   └── evaluation-agent.ts     # State evaluation
│   │       ├── workflows/           # Workflow definitions
│   │       │   ├── agentic-workflow.ts     # Original workflow
│   │       │   └── smart-iterative-workflow.ts  # Enhanced workflow
│   │       ├── tools/               # Tools for device interaction
│   │       │   └── appium-tool.ts          # Appium integration
│   │       └── index.ts             # Mastra server configuration
│   ├── package.json                # Node.js dependencies
│   └── tsconfig.json               # TypeScript configuration
```

### Component Communication Flow

```
[User Request] 
    ↓
[main.py] → HTTP → [Mastra Server:4111] 
                        ↓ 
                   [AI Workflow Planning]
                        ↓ HTTP
                   [FastAPI Server:8000]
                        ↓
                   [Appium Server:4723]
                        ↓ USB
                   [iPhone Device]
```

## Important Notes

### System Requirements
- **All three servers must be running** for the system to work
- Keep iPhone **unlocked** during test execution
- WebDriverAgent app must remain installed on your iPhone
- With free Apple Developer account, you may need to reinstall WebDriverAgent weekly
- **First run takes longer** as it installs WebDriverAgent

### AI Workflow Considerations
- **OpenAI API Key** required for AI agents (GPT-5-nano model)
- Smart iterative workflow provides **better debugging** with detailed logs
- **Progress tracking** helps identify where complex tasks get stuck
- **Fallback selectors** improve reliability for dynamic UIs

## Troubleshooting

### Server Connection Issues

**Mastra server not responding (404 errors):**
```bash
# Check if workflow is registered
curl http://127.0.0.1:4111/healthz

# If smart-iterative returns 404, restart Mastra server
cd mastra && npm run dev
```

**FastAPI server connection refused:**
```bash
# Verify FastAPI server is running
curl http://127.0.0.1:8000/health

# If not running, start it
cd python && python3 appium_fastapi_server.py
```

**Appium connection issues:**
```bash
# Check Appium server status
curl http://127.0.0.1:4723/status

# Restart if needed
appium --address 127.0.0.1 --port 4723
```

### iPhone/WebDriverAgent Issues

**WebDriverAgent installation fails:**
- Open Xcode → Settings → Accounts → Add Apple ID
- Ensure Team ID is correct in your command
- Try manual WebDriverAgent build in Xcode first

**Device not found:**
- Verify iPhone is connected via USB
- iPhone must be unlocked and trusted
- Check UDID with: `system_profiler SPUSBDataType | grep -A 10 "iPhone"`

### Workflow Execution Issues

**AI planning failures:**
- Verify OpenAI API key is set (for enhanced workflows)
- Check accessibility tree is being captured correctly
- Try reducing `max-iterations` if goal is too complex

**Action execution failures:**
- UI elements might have changed - check accessibility tree
- Try using agentic workflow first for simpler goals
- Verify app is in expected state before starting

## Advanced Usage

### Custom Workflows
1. **Modify prompts** for different automation goals
2. **Adjust max-iterations** based on task complexity  
3. **Use iterative mode** for complex multi-step tasks
4. **Switch to agentic mode** for simple single-step actions

### Debugging
1. **Screenshots** are automatically captured during execution
2. **Console logs** show detailed AI reasoning and progress
3. **Action history** provides step-by-step execution trace
4. **Accessibility trees** help understand current app state

### Performance Optimization
- Use **lower max-iterations** for faster execution
- **Agentic workflow** is faster for simple tasks
- **Smart iterative** provides better success rates for complex goals

---

## Quick Start Guide

### 1. One-Time Setup
```bash
# Install global dependencies
npm install -g appium
appium driver install xcuitest

# Setup Python environment
cd python && python3 -m venv env && source env/bin/activate
pip install -r requirements.txt

# Setup Node.js environment  
cd ../mastra && npm install
```

### 2. Start All Servers (3 terminals)
```bash
# Terminal 1: Appium
appium --address 127.0.0.1 --port 4723

# Terminal 2: FastAPI  
cd python && source env/bin/activate && python3 appium_fastapi_server.py

# Terminal 3: Mastra
cd mastra && npm run dev
```

### 3. Run Your First Test
```bash
cd python && source env/bin/activate

python3 main.py \
  --udid "YOUR_DEVICE_UDID" \
  --team-id "YOUR_TEAM_ID" \
  --bundle-id "com.apple.Preferences" \
  --prompt "Open WiFi settings" \
  --workflow-mode iterative \
  --max-iterations 3
```

### 4. Find Your Device Values
```bash
# Get iPhone UDID
system_profiler SPUSBDataType | grep -A 10 "iPhone:" | grep "Serial Number"

# Get Team ID  
security find-identity -v -p codesigning | grep "Apple Development"
```

**🎉 You're ready to automate!**

# Improvements

1. It doesn't way for apps to load... or screens to have the actual information
2. Prompt needs to be extremely clear as the agent isn't able to trackback the actions taken, and don't understand the app tree

```bash
python3 main.py --udid "00008140-000448C83613001C" --team-id "U5SDW6Q82B" --bundle-id "doordash.DoorDashConsumer" --prompt "Open Doordash, navigate to profile/me on the nav bar and click it, then go to orders, and open the Walgreens receipt" --workflow-mode agentic --max-iterations 40
```

This prompt will cause the agent to open the Walgreens page, instead of the receipt.

```bash
python3 main.py --udid "00008140-000448C83613001C" --team-id "U5SDW6Q82B" --bundle-id "doordash.DoorDashConsumer" --prompt "Open Doordash, navigate to me tab, click on orders, find the walgreens sections and click on View Receipt (make sure it is the right receipt as there can be multiple same buttons, located on different orders), then scroll down click on View store" --workflow-mode agentic --max-iterations 40
```

```bash
python3 main.py --udid "00008140-000448C83613001C" --team-id "U5SDW6Q82B" --bundle-id "doordash.DoorDashConsumer" --prompt "Open Doordash, navigate to me tab, click on orders, click on the wallgreens, search for water bottles, choose a random one, and add it to the cart." --workflow-mode agentic --max-iterations 40
```

```bash
python3 main.py --udid "00008140-000448C83613001C" --team-id "U5SDW6Q82B" --bundle-id "doordash.DoorDashConsumer" --prompt "Open Doordash, navigate to me tab, click on Settings, click on Manage account, select the Last Name field and change it to Amaral" --workflow-mode agentic --max-iterations 4
```

```bash
python3 main.py --udid "00008140-000448C83613001C" --team-id "U5SDW6Q82B" --bundle-id "com.apple.MobileAddressBook" --prompt "Open the app, go to Contacts, Search for Pedro Stanzani, Open His Contact, Call him" --workflow-mode iterative --max-iterations 15
```