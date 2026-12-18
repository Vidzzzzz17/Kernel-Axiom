import subprocess,time,xml.etree.ElementTree as ET,re
def adb(*a): return subprocess.check_output(["adb",*a],timeout=35)
def tree():
 adb("shell","uiautomator","dump","/sdcard/realui.xml")
 return ET.fromstring(adb("exec-out","cat","/sdcard/realui.xml"))
def find(label,tap=False,seconds=60):
 end=time.monotonic()+seconds
 while time.monotonic()<end:
  t=tree()
  for n in t.iter("node"):
   if label.lower() in [n.get("text","").strip().lower(),n.get("content-desc","").strip().lower()]:
    if tap:
     x,y,r,b=map(int,re.findall(r"\d+",n.get("bounds")));adb("shell","input","tap",str((x+r)//2),str((y+b)//2))
    return True
  time.sleep(1)
 print("Missing",label,[(n.get("text"),n.get("content-desc")) for n in t.iter("node")]);return False
pkg="app.kernel.axiom.routines.localask"
adb("shell","am","start","-W","-n",pkg+"/app.kernel.axiom.MainActivity")
assert find("Start chatting",tap=True)
assert find("Local Ask",tap=True)
assert find("Type a local question",tap=True)
adb("shell","input","text","'What%sis%s2+2?%sReply%swith%sonly%sthe%snumber.'")
assert find("Review in local model",tap=True)
assert find("Substrate Local Model")
assert find("What is 2+2? Reply with only the number.")
assert find("Generate on this device",tap=True)
assert find("Generated locally; review before returning.",seconds=240)
assert find("Return answer to requesting app",tap=True)
assert find("Local model answer")
t=tree()
assert any(re.search(r"\b4\b",n.get("text","")) for n in t.iter("node")),"Expected actual arithmetic result"
print("PASS real Axiom -> local Qwen -> explicit return, arithmetic 4")
