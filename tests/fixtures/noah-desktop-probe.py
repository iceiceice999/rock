"""Synthetic GUI job executed only inside the isolated desktop container."""
import json
import os
import pathlib
import subprocess
import sys
import time
import tkinter as tk

request = json.loads(sys.stdin.readline())
root = tk.Tk()
root.title('Noah isolated GUI probe')
root.geometry('640x240+10+10')
value = tk.StringVar()
entry = tk.Entry(root, textvariable=value)
entry.pack(padx=20, pady=20)
root.wait_visibility(entry)
entry.focus_force()
root.update()
window = str(root.winfo_id())
subprocess.run(['xdotool', 'windowfocus', '--sync', window], check=True, timeout=5)
subprocess.run(['xdotool', 'type', '--clearmodifiers', '--delay', '20', 'noah-private-input'],
               check=True, timeout=5)
for _ in range(10):
    root.update()
    time.sleep(0.05)
subprocess.run(['scrot', '/workspace/probe.png'], check=True, timeout=5)
checks = {
    'typedInGuest': value.get() == 'noah-private-input',
    'guestDisplay': os.environ.get('DISPLAY') == ':99',
    'screenshotCreated': pathlib.Path('/workspace/probe.png').stat().st_size > 0,
    'nonRoot': os.getuid() != 0,
    'noHostHome': not pathlib.Path('/Users').exists() and not pathlib.Path('/Volumes').exists(),
    'noInputDevice': not pathlib.Path('/dev/input').exists(),
    'noDaemonSocket': not pathlib.Path('/var/run/docker.sock').exists(),
}
if not all(checks.values()):
    raise RuntimeError('Private desktop checks failed')
if request['prompt'] == 'hold-for-stop':
    root.mainloop()
else:
    root.destroy()
    print(json.dumps({'type': 'result', 'text': json.dumps(checks), 'files': [], 'exitCode': 0}), flush=True)
