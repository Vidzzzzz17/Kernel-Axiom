import fs from "node:fs";
const files = ["src/lib/server/agent-runtime.server.ts", "src/lib/server/tool-registry.server.ts", "src/lib/server/service-database.server.ts", "src/lib/server/worker.server.ts", "src/lib/server/cloud.server.ts", "src/components/kernel/CloudWorkspace.tsx", "src/components/kernel/CloudAgentControls.tsx", "tests/agent-runtime.node.test.ts"];
console.log("FORMATTED_RUNTIME=" + JSON.stringify(files.map(path => ({ path, base64: fs.readFileSync(path).toString("base64") }))));
