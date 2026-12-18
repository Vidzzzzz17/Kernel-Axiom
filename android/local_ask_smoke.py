import subprocess,time,xml.etree.ElementTree as ET,re
def adb(*a): return subprocess.check_output(["adb",*a],timeout=30)
def find(label,tap=False,seconds=40):
 end=time.monotonic()+seconds
 while time.monotonic()<end:
  adb("shell","uiautomator","dump","/sdcard/localui.xml")
  tree=ET.fromstring(adb("exec-out","cat","/sdcard/localui.xml"))
  for n in tree.iter("node"):
   if label.lower() in [n.get("text","").strip().lower(),n.get("content-desc","").strip().lower()]:
    if tap:
     if n.get("enabled") != "true": continue
     x,y,r,b=map(int,re.findall(r"\d+",n.get("bounds")));adb("shell","input","tap",str((x+r)//2),str((y+b)//2))
    return True
  time.sleep(1)
 print("Missing",label,[(n.get("text"),n.get("content-desc")) for n in tree.iter("node")]);return False
package="app.kernel.axiom.routines.localask"
component=package+"/app.kernel.axiom.MainActivity"
adb("shell","am","force-stop",package);adb("shell","am","start","-W","-n",component)
assert find("Local Ask",tap=True)
assert find("Type a local question",tap=True)
adb("shell","input","text","SyntheticQuestion")
assert find("Review in local model",tap=True)
assert find("Local model not installed")
assert find("OK",tap=True)
assert find("Cancel",tap=True)
adb("install","android/fixture/build/outputs/apk/debug/fixture-debug.apk")
assert find("Local Ask",tap=True)
assert find("Type a local question",tap=True)
adb("shell","input","text","SyntheticQuestion")
assert find("Review in local model",tap=True)
assert find("SIMULATED LOCAL MODEL FIXTURE")
assert find("SyntheticQuestion")
assert find("Generate fixture answer",tap=True)
assert find("Return fixture answer",tap=True)
# The fixture is a different Activity; await result dispatch. If the UI still shows its
# enabled return button, tap once more after the window transition has settled.
if not find("Local model answer",seconds=4):
 assert find("Return fixture answer",tap=True,seconds=5)
assert find("Local model answer")
assert find("SIMULATED fixture response")
print("SIMULATED runtime contract tested in actual Android UI; no actual inference in this test")
