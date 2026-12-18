"""Disposable emulator only. Send synthetic inputs, never device or user data."""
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
    print("Timeout looking for", label, "visible labels:", [(n.get("text"), n.get("content-desc")) for n in tree.iter("node") if n.get("text") or n.get("content-desc")])
    return False



component = "app.kernel.axiom.routines.localask/app.kernel.axiom.MainActivity"
adb("shell", "am", "start", "-W", "-n", component)
assert find("Start chatting", seconds=75, tap=True), "Onboarding did not load"
assert find("Explain"), "Home did not render"
screen("home")
# This test uses no external provider, never sends a chat or runs a routine.
adb("shell", "pm", "grant", "app.kernel.axiom.routines.localask", "android.permission.POST_NOTIFICATIONS")
assert find("Open daily brief", tap=True), "Missing companion"
assert find("New check-in"), "Missing check-ins"
assert find("Open routines", tap=True), "Missing routine shortcut"
assert find("New routine", tap=True), "Missing routine editor"
assert find("Approve schedule"), "Missing approval"
screen("approval")
# Back out of template without triggering network.
adb("shell", "input", "keyevent", "4")
adb("shell", "am", "force-stop", "app.kernel.axiom.routines.localask")
adb("shell", "am", "start", "-W", "-n", component)
assert find("Open My Day", tap=True), "Calendar shortcut missing"
assert find("Add task"), "My Day did not open"
assert find("Saved", tap=True), "Missing saved replies"
assert find("Close", tap=True), "Cannot dismiss My Day"
providers = adb("shell", "dumpsys", "appwidget").decode()
assert "AxiomWidget" in providers and "WideWidget" in providers, "Widget providers missing"
query = "Synthetic offline example. Do not send."
adb("shell", "am", "start", "-W", "-n", component, "-a", "android.intent.action.SEND",
    "-t", "text/plain", "--es", "android.intent.extra.TEXT", "'" + query + "'")
assert find("Add to draft", tap=True), "Missing share review"
assert find(query), "Draft was lost or submitted automatically"
screen("draft")
# Check the actual launcher, not an in-app "Done" label or the default home page.
def launcher_tree():
    adb("shell", "uiautomator", "dump", "/sdcard/launcher.xml")
    return ET.fromstring(adb("exec-out", "cat", "/sdcard/launcher.xml"))


def tap(node):
    left, top, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
    adb("shell", "input", "tap", str((left+right)//2), str((top+bottom)//2))


def confirm_pin():
    for _ in range(5):
        tree = launcher_tree()
        for n in tree.iter("node"):
            label = (n.get("text") or n.get("content-desc") or "").strip().lower()
            if label in ("add automatically", "add to home screen", "add", "add widget") and (
                n.get("clickable") == "true" or n.get("class") == "android.widget.Button"
            ):
                tap(n)
                return
        time.sleep(1)
    screen("pin-failure")
    raise AssertionError("No launcher confirmation button")


def verify_placement(kind):
    # Pixel usually pins widgets on the second page. Avoid resetting that page with HOME.
    detail = "Axiom" if kind == "Square" else "Open Kernel Axiom"
    time.sleep(3)
    for attempt in range(6):
        tree = launcher_tree()
        labels = {n.get("text") for n in tree.iter("node") if "launcher" in n.get("package", "")
                  or n.get("resource-id", "").endswith(("/peek_label", "/peek_detail"))}
        if "Ready" in labels and detail in labels:
            screen("widget-" + kind.lower())
            print("Verified launcher " + kind + " with status Ready and detail " + detail)
            return
        if attempt == 0:
            adb("shell", "input", "keyevent", "3")
        else:
            adb("shell", "input", "swipe", "923", "1200", "150", "1200", "320")
        time.sleep(1)
    screen("missing-" + kind.lower())
    raise AssertionError("Launcher did not show " + kind + " and its detail")


for kind in ("Square", "Wide"):
    adb("shell", "am", "start", "-W", "-n", component)
    if not find("+ " + kind, seconds=4):
        assert find("Open Axiom Peek", tap=True)
    assert find("+ " + kind, tap=True)
    confirm_pin()
    verify_placement(kind)

# Launcher is on the actual Wide widget page. Tap its native Brief button.
assert find("Open daily brief", tap=True), "Wide widget Brief control absent"
assert find("New check-in"), "Widget shortcut failed to open daily brief"
screen("widget-brief")
print("Verified actual wide-widget offline brief navigation and square placement")
