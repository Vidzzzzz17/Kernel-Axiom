export type GuideControl = {
  name: string; type: string; className?:string; automationId: string; x: number; y: number; enabled: boolean;
};
type WindowBounds = { left:number; top:number; right:number; bottom:number };

function words(text:string) {
  return text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function guideMatches(query:string, controls:GuideControl[], bounds:WindowBounds) {
  const phrase = query.trim().replace(/^(?:please\s+)?(?:where (?:is|are)|point (?:at|to)|show me|find|highlight|locate)\s+(?:the\s+)?/i,"");
  const terms = words(phrase);
  if (!terms.length || terms.length > 24) return [];
  const exact = terms.join(" ");
  return controls.flatMap(c => {
    if (c.enabled === false || !c.name?.trim() || c.type === "ControlType.Window" ||
      !Number.isInteger(c.x) || !Number.isInteger(c.y) ||
      !(c.x >= bounds.left && c.y >= bounds.top && c.x < bounds.right && c.y < bounds.bottom)) return [];
    const name = words(c.name).join(" ");
    // Legacy WinForms often reports a Button as a Pane in UI Automation.
    const role = c.type.replace(/^ControlType\./,"");
    const generic = ["Pane","Custom","Group","Text"].includes(role);
    const kind = generic && /button/i.test(c.className ?? "") ? "Button" : role;
    const label = name + " " + kind.toLowerCase();
    const labelOnly = terms.length > 1 && terms.at(-1) === "button" &&
      name === terms.slice(0,-1).join(" ");
    if (!labelOnly && !terms.every(t => label.includes(t))) return [];
    const score = name === exact || label === exact ? 0 : name.startsWith(exact) ? 1 : name.includes(exact) ? 2 : 3;
    return [{control:c, score, kind}];
  }).sort((a,b) => a.score - b.score || a.control.name.length - b.control.name.length).slice(0,6);
}

// An old list position must never resolve to another control after the app changes.
export function sameGuideControl(a:GuideControl, b:GuideControl) {
  return a.name === b.name && a.type === b.type && a.automationId === b.automationId &&
    a.x === b.x && a.y === b.y && b.enabled !== false;
}
