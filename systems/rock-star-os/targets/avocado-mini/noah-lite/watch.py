"""Run one local step, show its progress on the device, and end it when the owner says stop."""
import json
import queue
import selectors
import subprocess
import threading
import time

IDLE = 230     # The longest wait for the next line. One model reply is at most 180 seconds.
WHOLE = 1560   # Ten tries at the most.


class Stopped(Exception):
    """The owner ended the work before anything could be saved."""


class Watch:
    """The serial loop reads lines and sets stop. The worker thread writes lines and reads stop."""
    def __init__(self):
        self.lines = queue.SimpleQueue()
        self.stop = threading.Event()

    def latest(self):
        text = None
        while not self.lines.empty():
            text = self.lines.get()
        return text


def run(args, data, watch=None):
    """Return the last JSON line. Everything before it is progress."""
    if watch is None:
        done = subprocess.run(args, input=json.dumps(data), text=True, capture_output=True, timeout=WHOLE, check=True)
        return json.loads(done.stdout.splitlines()[-1])
    if watch.stop.is_set():
        raise Stopped
    child = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    text, rest, result, saving, stopped = "", b"", None, False, False
    started = heard = time.monotonic()

    def take(line):
        nonlocal text, result, saving
        row = json.loads(line)
        if "progress" not in row:
            result = row
            return
        saving = saving or bool(row["progress"].get("saving"))
        text = row["progress"].get("text", text)
        watch.lines.put(text)

    try:
        child.stdin.write(json.dumps(data).encode())
        child.stdin.close()
        with selectors.DefaultSelector() as ready:
            ready.register(child.stdout, selectors.EVENT_READ)
            while True:
                now = time.monotonic()
                if now - heard > IDLE or now - started > WHOLE:
                    raise subprocess.TimeoutExpired(args[0], IDLE)
                # Once a save has begun it is left to finish, so that the answer is what really happened.
                if watch.stop.is_set() and not saving and not stopped:
                    stopped = True
                    child.terminate()
                if not ready.select(.2):
                    continue
                chunk = child.stdout.read1(65536)
                if not chunk:
                    break
                heard = now
                *lines, rest = (rest + chunk).split(b"\n")
                for line in lines:
                    take(line)
        code = child.wait(timeout=10)
        if code == 0 and rest:
            take(rest)
        if result is not None and code == 0:
            return result
        if stopped and not saving:
            raise Stopped
        raise subprocess.CalledProcessError(code, args[0])
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()
        child.stdout.close()
