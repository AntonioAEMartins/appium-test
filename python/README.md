# Appium iOS Test Setup

## Overview
This project automates iOS applications using Appium with a physical iPhone device. The setup requires two components running simultaneously:

1. **Appium Server** (localhost:4723)
2. **Python Test Script** (main.py)

## Prerequisites

- macOS with Xcode installed
- iPhone connected via USB
- iPhone configured for development (Developer Mode enabled)
- Python 3.x with virtual environment
- Appium server installed globally
- Apple Developer account (free or paid)

## Installation

### 1. Install Appium
```bash
npm install -g appium
appium driver install xcuitest
```

### 2. Setup Python Environment
```bash
# Create virtual environment
python3 -m venv env

# Activate virtual environment
source env/bin/activate

# Install dependencies
pip install appium-python-client
pip install requests
```

### 3. Configure iPhone
- Connect iPhone via USB
- Enable Developer Mode: Settings → Privacy & Security → Developer Mode
- Trust the computer when prompted
- Keep iPhone unlocked during testing

## Running the Automation

### Step 1: Install WebDriverAgent on iPhone
When you run the automation for the first time, Appium will automatically:
- Build WebDriverAgent with your Apple Developer credentials
- Install WebDriverAgent app on your iPhone
- Sign the app with your Team ID

You'll see the WebDriverAgent app icon on your iPhone home screen after the first successful run.

### Step 2: Start Appium Server
Open a terminal and run:
```bash
appium --address 127.0.0.1 --port 4723
```
Keep this terminal window open. You should see:
```json
{"value":{"ready":true,"message":"The server is ready to accept new connections"}}
```

### Step 3: Run the Test Script
In a new terminal:
```bash
# Activate virtual environment
source env/bin/activate

# Run the test
python main.py
```

## Expected Output

The script will:
1. Connect to Appium server at localhost:4723
2. Appium automatically launches WebDriverAgent on your iPhone
3. Open the Settings app
4. Print the XML page source showing all UI elements
5. Close the session gracefully

You'll see output like:
```xml
<?xml version="1.0" encoding="UTF-8"?>
<AppiumAUT>
  <XCUIElementTypeApplication type="XCUIElementTypeApplication" name="Settings" ...>
    <!-- Full UI hierarchy -->
  </XCUIElementTypeApplication>
</AppiumAUT>
```

## Configuration

The `main.py` script uses these capabilities:
```python
{
    "platformName": "iOS",
    "automationName": "XCUITest",
    "udid": "00008140-000448C83613001C",  # Your iPhone's UDID
    "deviceName": "Antonio's iPhone",
    "bundleId": "com.apple.Preferences",  # App to automate
    "xcodeOrgId": "U5SDW6Q82B",           # Your Team ID
    "xcodeSigningId": "Apple Development",
    "updatedWDABundleId": "com.antonio.WebDriverAgentRunner",
    "wdaLaunchTimeout": 60000,
    "showXcodeLog": True
}
```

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
├── env/                    # Python virtual environment
├── main.py                # Main test script
├── README.md              # This file
└── scripts/               # Utility scripts directory
    └── run_wda.sh        # WebDriverAgent runner (used internally by Appium)
```

## Important Notes

- Keep iPhone unlocked during test execution
- WebDriverAgent app must remain installed on your iPhone
- With free Apple Developer account, you may need to reinstall WebDriverAgent weekly
- Appium server must be running before executing tests
- The first run takes longer as it installs WebDriverAgent

## Next Steps

1. Modify `main.py` to add your test logic
2. Use Appium Inspector to identify UI elements
3. Implement page object pattern for complex tests
4. Add assertions and test validations