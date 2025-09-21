## Appium iOS Automation — Ultra‑Short Guide

Demo video: https://youtu.be/AEJ8DlPfmio

### Start the 3 services
```bash
# Terminal 1 (Appium)
appium --address 127.0.0.1 --port 4723

# Terminal 2 (Python FastAPI)
cd python && source env/bin/activate && python3 appium_fastapi_server.py

# Terminal 3 (Mastra)
cd mastra && npm run dev
```

### Run a workflow
```bash
cd python && source env/bin/activate
python3 main.py \
  --udid "YOUR_DEVICE_UDID" \
  --team-id "YOUR_TEAM_ID" \
  --bundle-id "com.apple.Preferences" \
  --prompt "Your goal here" \
  --workflow-mode iterative \
  --max-iterations 5
```

Tip: For heavy apps (e.g., WhatsApp), add:
```bash
--max-page-source-size 50000
```

### Improvements

1. It doesn't way for apps to load... or screens to have the actual information
2. Prompt needs to be extremely clear as the agent isn't able to trackback the actions taken, and don't understand the app tree

### Last prompts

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