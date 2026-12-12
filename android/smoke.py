"""Disposable emulator only. Send one synthetic question, never device or user data."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path


def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=25)


def screen(name):
    Path("android-" + name + ".png").write_bytes(adb("exec-out", "screencap", "-p"))


def find(label, seconds=45, tap=False):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
        raw = adb("exec-out", "cat", "/sdcard/ui.xml")
        for node in ET.fromstring(raw).iter("node"):
            if label in (node.get("text", "").strip(), node.get("content-desc", "").strip()):
                if tap:
                    x, y, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
                    adb("shell", "input", "tap", str((x+right)//2), str((y+bottom)//2))
                return True
        time.sleep(1)
    screen("timeout")
    return False


component = "app.kernel.axiom.preview/app.kernel.axiom.MainActivity"
adb("shell", "am", "start", "-W", "-n", component)
assert find("Start chatting", tap=True), "Onboarding did not load"
assert find("Explain"), "Home did not render"
screen("home")
query = "Reply with only the number equal to 367 plus 124."
adb("shell", "am", "start", "-W", "-n", component, "-a", "android.intent.action.SEND",
    "-t", "text/plain", "--es", "android.intent.extra.TEXT", "'" + query + "'")
assert find("Add to draft", tap=True), "Missing share review"
assert find(query), "Draft was lost or submitted automatically"
screen("draft")
assert find("Send", tap=True), "No send control"
if find("491", seconds=100):
    print("Live free chat returned the expected arithmetic result on Android.")
    assert find("Read aloud") and find("Share reply"), "Reply controls missing"
else:
    print("::warning::Live free reply unverified. Inspect emulator evidence and provider limits.")
screen("reply")
