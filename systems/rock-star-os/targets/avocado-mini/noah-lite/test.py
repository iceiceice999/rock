"""Hardware-free integration test with two PTYs and the real WorkJob state transitions."""
import json
import os
import pty
import subprocess
import sys
import tempfile
import threading
import time
import tty
from pathlib import Path

ROOT = Path(__file__).resolve().parents[5]
SERVER = """
import { createServer } from 'node:http';
import { createWorkJob, applyWorkCommand, parseWorkCommand } from './lib/workflow.ts';
let job;
const ownerScope = 'owner-v1:' + 'a'.repeat(64);
createServer(async (req, res) => {
  let bytes = '';
  for await (const data of req) bytes += data;
  const body = JSON.parse(bytes || '{}');
  if (req.method !== 'GET' && req.headers['x-rock-owner-scope'] !== ownerScope) throw Error('owner');
  if (req.method === 'POST') job = createWorkJob(body);
  if (req.method === 'PATCH') {
    if (job.id !== body.jobId || job.revision !== 0) throw Error('duplicate');
    job = applyWorkCommand(job, parseWorkCommand(body.command), body.revision);
    console.log(JSON.stringify(job));
  }
  res.end(JSON.stringify({ownerScope, jobs: job ? [job] : []}));
}).listen(0, '127.0.0.1', function () { console.log(this.address().port); });
"""


def bridge(master, worker, disconnected):
    with os.fdopen(master, "r+b", buffering=0) as link:
        try:
            while line := link.readline():
                if line.strip():
                    worker.stdin.write(line)
                    worker.stdin.flush()
                    reply = worker.stdout.readline()
                    if not disconnected.is_set():
                        link.write(reply)
        except OSError:
            pass


def attach(device, worker):
    master, slave = pty.openpty()
    tty.setraw(slave)
    device.symlink_to(os.ttyname(slave))
    disconnected = threading.Event()
    threading.Thread(target=bridge, args=(master, worker, disconnected), daemon=True).start()
    return slave, disconnected


def test(tmp, restart):
    binary = tmp / "runner"
    subprocess.run(["c++", "-std=c++17", "-Itests", "tests/team.cpp", "-lz", "-o", binary], check=True)
    subprocess.run([binary], check=True)
    subprocess.run(["c++", "-std=c++17", "-Itests", "tests/resident.cpp", "-lz", "-o", binary], check=True)
    subprocess.run([binary], check=True)
    subprocess.run(["c++", "-std=c++17", "tests/local_focus.cpp", "-o", binary], check=True)
    subprocess.run([binary], check=True)
    subprocess.run(["c++", "-std=c++17", "tests/approval.cpp", "-o", binary], check=True)
    subprocess.run([binary], check=True)
    subprocess.run(["c++", "-std=c++17", "-Itests", "tests/frame.cpp", "-lz", "-o", binary], check=True)
    subprocess.run([binary], check=True)
    subprocess.run(["c++", "-std=c++17", "-Itests", "tests/outbox.cpp", "-lz", "-o", binary], check=True)
    subprocess.run([binary], check=True)
    subprocess.run(["c++", "-std=c++17", "tests/hold.cpp", "-o", binary], check=True)
    subprocess.run([binary], check=True)
    subprocess.run(["c++", "-std=c++17", "-Itests", "tests/storage.cpp", "-lz", "-o", binary], check=True)
    subprocess.run([binary], check=True)
    subprocess.run(["c++", "-std=c++17", "-Itests", "tests/inbox.cpp", "-lz", "-o", binary], check=True)
    subprocess.run([binary], check=True)
    subprocess.run(["c++", "-std=c++17", "-Wall", "-Wextra", "-Werror", "test.cpp", "-o", binary], check=True)
    server = subprocess.Popen(["node", "--experimental-strip-types", "--input-type=module", "-e", SERVER],
                              cwd=ROOT, stdout=subprocess.PIPE)
    worker = subprocess.Popen([binary], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    try:
        port = server.stdout.readline().decode().strip()
        device, job = tmp / "usb", tmp / "job.json"
        slave, disconnected = attach(device, worker)
        args = [sys.executable, "noah.py", str(device), str(job), "--api-port", port]
        env = dict(os.environ, NOAH_LOCAL_COOKIE="test=local")
        client = subprocess.Popen(args, env=env, stdout=subprocess.PIPE)
        try:
            for _ in range(100):
                if job.exists() and json.loads(job.read_text()).get("armed"):
                    break
                time.sleep(0.05)
            else:
                raise AssertionError("job never armed")
            disconnected.set()
            device.unlink()
            os.close(slave)
            if restart:
                client.terminate()
                client.wait(timeout=5)
            worker.stdin.write(b"DETACH now\n")
            worker.stdin.flush()
            if restart:
                client = subprocess.Popen(args, env=env, stdout=subprocess.PIPE)
            else:
                # Leave the original PTY open but silent until the bridge times out.
                time.sleep(1.2)
            time.sleep(0.5)
            slave, disconnected = attach(device, worker)
            output = client.communicate(timeout=12)[0]
            assert client.returncode == 0, output
            os.close(slave)
            state = json.loads(job.read_text())
            assert state["released"] and state["result"]["samples"] == list(range(100, 108))
            saved = json.loads(server.stdout.readline())
            assert saved["id"] == state["id"] and saved["revision"] == 1
            assert "100, 101, 102, 103, 104, 105, 106, 107" in saved["plan"]["objective"]
            subprocess.run(args, env=env, check=True, stdout=subprocess.PIPE, timeout=5)
            print("PASS: simulated detach/reconnect, one WorkJob update, restart =", restart, saved["id"])
        finally:
            if client.poll() is None:
                client.kill()
                client.wait()
    finally:
        for process in (worker, server):
            process.terminate()
            process.wait()


if __name__ == "__main__":
    os.chdir(Path(__file__).parent)
    for restart in (False, True):
        with tempfile.TemporaryDirectory() as directory:
            test(Path(directory), restart)
