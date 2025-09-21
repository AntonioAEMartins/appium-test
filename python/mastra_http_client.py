#!/usr/bin/env python3
"""
Simple HTTP client to call the Mastra workflow server.

Usage:
  python mastra_http_client.py --udid <UDID> --team-id <TEAM_ID> --bundle-id <BUNDLE_ID> --prompt "..." [--device-name NAME] [--server-url URL] [--max-iterations N]

Defaults:
  --server-url http://localhost:4111
  --max-iterations 3
"""
import argparse
import json
import sys
import os
from typing import Any, Dict

import requests


def run_agentic_workflow(
    server_url: str,
    udid: str,
    team_id: str,
    bundle_id: str,
    prompt: str,
    device_name: str = None,
    max_iterations: int = 3,
) -> Dict[str, Any]:
    url = server_url.rstrip("/") + "/run-agentic"
    payload = {
        "udid": udid,
        "teamId": team_id,
        "bundleId": bundle_id,
        "deviceName": device_name,
        "prompt": prompt,
        "maxIterations": max_iterations,
    }
    resp = requests.post(url, json=payload, timeout=None)  # Infinite timeout
    resp.raise_for_status()
    return resp.json()


def main():
    parser = argparse.ArgumentParser(description="Call Mastra agentic workflow via HTTP")
    parser.add_argument("--server-url", default=os.environ.get("MASTRA_SERVER_URL", "http://localhost:4111"))
    parser.add_argument("-u", "--udid", required=True)
    parser.add_argument("-t", "--team-id", required=True)
    parser.add_argument("-b", "--bundle-id", required=True)
    parser.add_argument("-p", "--prompt", required=True)
    parser.add_argument("--device-name")
    parser.add_argument("--max-iterations", type=int, default=3)

    args = parser.parse_args()
    try:
        result = run_agentic_workflow(
            server_url=args.server_url,
            udid=args.udid,
            team_id=args.team_id,
            bundle_id=args.bundle_id,
            prompt=args.prompt,
            device_name=args.device_name,
            max_iterations=args.max_iterations,
        )
        print(json.dumps(result, indent=2))
        sys.exit(0)
    except Exception as e:
        print(f"ERROR: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()


