"""Dispatch one offline ADC job and watch the same USB port for its result."""
import argparse
import fcntl
import json
import os
import re
import time
import uuid
from datetime import datetime, timezone
from http.client import HTTPConnection
from pathlib import Path
from tempfile import NamedTemporaryFile

from serial import Serial, SerialException

TASK = "USB通信が止まったらESP32-S3の内蔵温度ADCを8回記録する"
TEMPLATE = "mii-sensor-observation"


def save(path, state):
    with NamedTemporaryFile("w", dir=path.parent, delete=False) as file:
        json.dump(state, file, ensure_ascii=False)
        file.flush()
        os.fsync(file.fileno())
    os.replace(file.name, path)


def api(state, method="GET", payload=None):
    port = state["api"]
    connection = HTTPConnection("127.0.0.1", port, timeout=10)
    headers = {"Origin": f"http://127.0.0.1:{port}", "Content-Type": "application/json",
               "Cookie": os.environ["NOAH_LOCAL_COOKIE"]}
    if "owner" in state:
        headers["X-Rock-Owner-Scope"] = state["owner"]
    path = "/api/work-jobs"
    if method == "GET":
        path += "?id=" + state["id"]
    try:
        connection.request(method, path, json.dumps(payload) if payload else None, headers)
        response = connection.getresponse()
        if response.status not in (200, 201):
            raise RuntimeError(f"Noah {method} HTTP {response.status}")
        return json.load(response)
    finally:
        connection.close()


def sync(state, path):
    data = api(state)
    owner = data.get("ownerScope")
    if not re.fullmatch(r"owner-v1:[0-9a-f]{64}", owner or "") or owner != state.get("owner", owner):
        raise RuntimeError("Noah owner mismatch")
    if "owner" not in state:
        state["owner"] = owner
        save(path, state)
    jobs = data["jobs"]
    if not jobs and "result" not in state and not state.get("registered"):
        api(state, "POST", {"id": state["id"], "templateId": TEMPLATE, "title": "Noah · mii ADC",
                            "plan": {"schemaVersion": 1, "objective": TASK}})
        data = api(state)
        if data["ownerScope"] != owner:
            raise RuntimeError("Noah owner changed")
        jobs = data["jobs"]
    if len(jobs) != 1 or jobs[0]["id"] != state["id"] or jobs[0]["templateId"] != TEMPLATE:
        raise RuntimeError("Noah job missing or mismatched")
    job = jobs[0]
    if job["status"] != "active":
        raise RuntimeError("Noah job is no longer active")
    objective = job["plan"]["objective"]
    if "result" in state:
        target = TASK + "\n回収結果（未校正ADC） " + ", ".join(map(str, state["result"]["samples"]))
        command = {"id": state["command"], "action": "edit_plan", "schemaVersion": 1, "objective": target}
        if objective == target and any(e["command"] == command for e in job["events"]):
            return
        if objective != TASK or job["revision"] != 0:
            raise RuntimeError("Noah plan changed; local result retained")
        api(state, "PATCH", {"jobId": state["id"], "revision": 0, "command": command})
        read = api(state)
        if read["ownerScope"] != owner or len(read["jobs"]) != 1:
            raise RuntimeError("Noah readback failed")
        saved = read["jobs"][0]
        if saved["id"] != state["id"] or saved["plan"]["objective"] != target or not any(
                e["command"] == command for e in saved["events"]):
            raise RuntimeError("Noah result not confirmed")
    elif objective != TASK or job["revision"] != 0:
        raise RuntimeError("Noah plan changed")
    else:
        state["registered"] = True
        save(path, state)


class USBTimeout(TimeoutError):
    pass


def exchange(port, op, identity):
    port.write(f"\n{op} {identity}\n".encode())
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        line = port.read_until(b"\n", 128)
        if not line.startswith(b"NOAH ") or not line.endswith(b"\n"):
            continue
        if line.rstrip(b"\r\n") == b"NOAH REJECT":
            raise RuntimeError(f"{op}: NOAH REJECT (check stored job ID and phase)")
        if line.rstrip(b"\r\n") == b"NOAH ERROR":
            raise RuntimeError(f"{op}: NOAH ERROR (check storage, sensor and command)")
        parts = line.decode("ascii").split()
        if len(parts) < 3 or parts[1] != identity:
            raise RuntimeError(f"{op}: invalid USB reply or job ID mismatch")
        if parts[2] == "DONE" and len(parts) == 11:
            values = [int(value) for value in parts[3:]]
            if all(0 <= value <= 255 for value in values):
                return "DONE", values
        if len(parts) == 3 and parts[2] in ("WAITING", "RELEASED", "FAILED", "STOPPED"):
            return parts[2], None
        raise RuntimeError("Invalid USB response")
    raise USBTimeout("Noah firmware did not respond")


def run(device, path, api_port, stop):
    if path.exists():
        state = json.loads(path.read_text())
        if api_port != state["api"]:
            raise RuntimeError("Use the original --api-port")
    else:
        if stop:
            raise RuntimeError("No saved job to stop")
        state = {"id": str(uuid.uuid4()), "command": str(uuid.uuid4()), "api": api_port}
        save(path, state)
    identity = uuid.UUID(state["id"]).hex
    if state.get("released"):
        if api_port and "result" in state and not stop:
            sync(state, path)
        print(state["id"], state.get("result", state.get("terminal")))
        return
    if api_port and not stop:
        sync(state, path)
        print(f"http://127.0.0.1:{api_port}/noah/activity?miiJob={state['id']}", flush=True)
    print("Job", state["id"], flush=True)
    announced = False
    while True:
        try:
            with Serial(port=None, baudrate=115200, timeout=0.4, write_timeout=2) as port:
                port.port = device
                port.dtr = port.rts = False
                port.open()
                while True:
                    op = "STOP" if stop else ("GET" if state.get("armed") else "ARM")
                    phase, values = exchange(port, op, identity)
                    if phase == "WAITING":
                        if not state.get("armed"):
                            state["armed"] = True
                            save(path, state)
                        if not announced:
                            print("USBを抜き、電源を入れたまま15秒後に再接続してください。", flush=True)
                            announced = True
                        time.sleep(1)
                        continue
                    if phase == "DONE":
                        if "result" in state and values != state["result"]["samples"]:
                            raise RuntimeError("Result mismatch")
                        if "result" not in state:
                            state["result"] = {"samples": values, "receivedAt": datetime.now(timezone.utc).isoformat()}
                            save(path, state)
                        if api_port and not stop:
                            sync(state, path)
                    elif phase in ("FAILED", "STOPPED"):
                        state["terminal"] = phase
                        save(path, state)
                    elif "result" not in state and "terminal" not in state:
                        raise RuntimeError("Missing local result")
                    if exchange(port, "ACK", identity)[0] != "RELEASED":
                        raise RuntimeError("Release failed")
                    state["released"] = True
                    save(path, state)
                    print(state.get("result", state.get("terminal")))
                    return
        except (SerialException, USBTimeout) as error:
            if not announced and not state.get("armed"):
                raise
            print("USB再接続待ち", error, flush=True)
            time.sleep(2)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("device")
    parser.add_argument("job", type=Path)
    parser.add_argument("--api-port", type=int)
    parser.add_argument("--stop", action="store_true")
    args = parser.parse_args()
    with open(str(args.job) + ".lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(args.device, args.job, args.api_port, args.stop)
