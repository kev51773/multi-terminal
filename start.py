import subprocess
import json
import os
import webbrowser
import time
import sys

script_dir = os.path.dirname(os.path.abspath(__file__))
os.chdir(script_dir)

settings_path = os.path.join(script_dir, 'settings.json')
port = 3000
if os.path.exists(settings_path):
    try:
        with open(settings_path, 'r') as f:
            settings = json.load(f)
            port = settings.get('port', 3000)
    except:
        pass

print(f"Starting Multi Terminal on port {port}...")
subprocess.Popen(['node', 'server.js'], cwd=script_dir)

time.sleep(2)

url = f"http://localhost:{port}"
webbrowser.open(url)
print(f"Server started at {url}")
