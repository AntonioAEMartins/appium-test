#!/usr/bin/env python3
"""
FastAPI Server for Appium Operations

This server provides a REST API interface to execute Appium operations
on iOS devices, making it easier for Mastra to control the device.
"""

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import Optional, Dict, Any, Union
import asyncio
import subprocess
import json
import logging
from pathlib import Path

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="Appium Control Server", version="1.0.0")

class DeviceConfig(BaseModel):
    udid: str
    team_id: str
    bundle_id: str
    device_name: Optional[str] = None

class ElementSelector(BaseModel):
    strategy: str  # id, xpath, class_name, accessibility_id, name, etc.
    value: str

class Coordinates(BaseModel):
    x: int
    y: int

class AppiumAction(BaseModel):
    action: str
    element: Optional[ElementSelector] = None
    anchorElement: Optional[ElementSelector] = None
    targetElement: Optional[ElementSelector] = None
    coordinates: Optional[Coordinates] = None
    start_coordinates: Optional[Coordinates] = None
    end_coordinates: Optional[Coordinates] = None
    text: Optional[str] = None
    direction: Optional[str] = None  # up, down, left, right
    distance: Optional[int] = None
    timeout: Optional[int] = None
    attribute: Optional[str] = None
    max_page_source_size: Optional[int] = None

class AppiumRequest(BaseModel):
    device_config: DeviceConfig
    action: AppiumAction

class AppiumResponse(BaseModel):
    success: bool
    result: Optional[Any] = None
    error: Optional[str] = None
    raw_output: Optional[str] = None

# Global device sessions to reuse connections
active_sessions: Dict[str, Any] = {}

@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy", "message": "Appium FastAPI server is running"}

@app.post("/execute", response_model=AppiumResponse)
async def execute_appium_action(request: AppiumRequest):
    """Execute an Appium action on the specified device"""
    try:
        logger.info(f"Executing action: {request.action.action} for device: {request.device_config.udid}")
        
        # Prepare the action data for the Python script
        action_data = {
            "action": request.action.action,
            "element": request.action.element.dict() if request.action.element else None,
            "anchorElement": request.action.anchorElement.dict() if request.action.anchorElement else None,
            "targetElement": request.action.targetElement.dict() if request.action.targetElement else None,
            "coordinates": request.action.coordinates.dict() if request.action.coordinates else None,
            "startCoordinates": request.action.start_coordinates.dict() if request.action.start_coordinates else None,
            "endCoordinates": request.action.end_coordinates.dict() if request.action.end_coordinates else None,
            "text": request.action.text,
            "direction": request.action.direction,
            "distance": request.action.distance,
            "timeout": request.action.timeout,
            "attribute": request.action.attribute,
            "max_page_source_size": request.action.max_page_source_size,
        }
        
        # Build command to execute the Python script
        script_path = Path(__file__).parent / "appium_executor.py"
        cmd = [
            "python3",
            str(script_path),
            "--udid", request.device_config.udid,
            "--team-id", request.device_config.team_id,
            "--bundle-id", request.device_config.bundle_id,
            "--action", json.dumps(action_data)
        ]
        
        if request.device_config.device_name:
            cmd.extend(["--device-name", request.device_config.device_name])
        
        logger.info(f"Executing command: {' '.join(cmd)}")
        
        # Execute the Python script
        process = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=Path(__file__).parent
        )
        
        stdout, stderr = await process.communicate()
        
        stdout_text = stdout.decode() if stdout else ""
        stderr_text = stderr.decode() if stderr else ""
        
        logger.info(f"Process exit code: {process.returncode}")
        logger.info(f"Stdout: {stdout_text[:500]}...")  # Log first 500 chars
        if stderr_text:
            logger.warning(f"Stderr: {stderr_text}")
        
        if process.returncode == 0:
            try:
                # Parse the JSON response from the Python script
                result = json.loads(stdout_text) if stdout_text.strip() else {}
                return AppiumResponse(
                    success=True,
                    result=result,
                    raw_output=stdout_text
                )
            except json.JSONDecodeError as e:
                logger.error(f"Failed to parse JSON response: {e}")
                return AppiumResponse(
                    success=False,
                    error=f"Invalid JSON response: {e}",
                    raw_output=stdout_text
                )
        else:
            error_msg = stderr_text or f"Process failed with exit code {process.returncode}"
            return AppiumResponse(
                success=False,
                error=error_msg,
                raw_output=stdout_text
            )
            
    except Exception as e:
        logger.error(f"Error executing Appium action: {e}")
        return AppiumResponse(
            success=False,
            error=str(e)
        )

@app.post("/get_page_source")
async def get_page_source(device_config: DeviceConfig):
    """Convenience endpoint to get page source"""
    action = AppiumAction(action="get_page_source")
    request = AppiumRequest(device_config=device_config, action=action)
    return await execute_appium_action(request)

@app.post("/tap")
async def tap_element(device_config: DeviceConfig, element: ElementSelector):
    """Convenience endpoint to tap an element"""
    action = AppiumAction(action="tap", element=element)
    request = AppiumRequest(device_config=device_config, action=action)
    return await execute_appium_action(request)

@app.post("/send_keys")
async def send_keys(device_config: DeviceConfig, element: ElementSelector, text: str):
    """Convenience endpoint to send keys to an element"""
    action = AppiumAction(action="send_keys", element=element, text=text)
    request = AppiumRequest(device_config=device_config, action=action)
    return await execute_appium_action(request)

@app.get("/sessions")
async def list_active_sessions():
    """List active device sessions"""
    return {"active_sessions": list(active_sessions.keys())}

if __name__ == "__main__":
    import uvicorn
    # Set infinite timeout (None means no timeout)
    uvicorn.run(
        app, 
        host="127.0.0.1", 
        port=8000, 
        log_level="info",
        timeout_keep_alive=0,  # Infinite keep-alive timeout
        timeout_graceful_shutdown=None,  # No timeout for graceful shutdown
    )
