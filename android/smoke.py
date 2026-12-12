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
        tree = ET.fromstring(raw)
        # Wait out a known Pixel Launcher cold-boot ANR on disposable runners.
        if any("Pixel Launcher isn" in n.get("text", "") for n in tree.iter("node")):
            wait = next((n for n in tree.iter("node") if n.get("text") == "Wait"), None)
            if wait is not None:
                left, top, right, bottom = map(int, re.findall(r"\d+", wait.get("bounds")))
                adb("shell", "input", "tap", str((left+right)//2), str((top+bottom)//2))
                time.sleep(2)
                continue
        for node in tree.iter("node"):
            if label in (node.get("text", "").strip(), node.get("content-desc", "").strip()):
                if tap:
                    x, y, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
                    adb("shell", "input", "tap", str((x+right)//2), str((y+bottom)//2))
                return True
        time.sleep(1)
    screen("timeout")
    return False


component = "app.kernel.axiom.peek/app.kernel.axiom.MainActivity"
adb("shell", "am", "start", "-W", "-n", component)
assert find("Start chatting", seconds=75, tap=True), "Onboarding did not load"
assert find("Explain"), "Home did not render"
screen("home")
providers = adb("shell", "dumpsys", "appwidget").decode()
assert "AxiomWidget" in providers and "WideWidget" in providers, "Widget providers missing"
assert find("Open Axiom Peek", tap=True), "Missing Peek control"
assert find("+ Wide"), "Missing Peek panel"
screen("peek")
assert find("Collapse Axiom Peek", tap=True), "Peek did not collapse"
query = "Reply with only the number equal to 367 plus 124."
adb("shell", "am", "start", "-W", "-n", component, "-a", "android.intent.action.SEND",
    "-t", "text/plain", "--es", "android.intent.extra.TEXT", "'" + query + "'")
assert find("Add to draft", tap=True), "Missing share review"
assert find(query), "Draft was lost or submitted automatically"
screen("draft")
assert find("Send", tap=True), "No send control"
answered = find("491", seconds=105)
screen("reply")
assert answered, "Live free reply unverified. Inspect emulator evidence and provider limits."
print("Live free chat returned the expected arithmetic result on Android.")
assert find("Read aloud") and find("Share reply"), "Reply controls missing"

# Exercise both app widget receivers with Android's system pin flow.
for kind in ("Square", "Wide"):
    adb("shell", "am", "start", "-W", "-n", component)
    if find("Open Axiom Peek", seconds=6, tap=True):
        assert find("+ " + kind, tap=True)
    else:
        assert find("+ " + kind, tap=True), "Peek pin control missing"
    if find("Add to home screen", seconds=7, tap=True) or find("Add automatically", seconds=5, tap=True):
        adb("shell", "input", "keyevent", "3")
        time.sleep(2)
        screen("pinned-" + kind.lower())
        if find("Done", seconds=7):
            print("Launcher showed a completed task after pinning " + kind)
        else:
            print("::warning::Confirm widget placement on another launcher page.")
    else:
        print("::warning::Pin dialog unavailable. Verify placement on a phone.")
        break
