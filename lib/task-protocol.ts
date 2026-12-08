/// <reference types="vite/client" />
import cycling from "../public/cycling-analysis.md?raw";
import daily from "../public/photo-agent.md?raw";
import weekly from "../public/weekly-agent.md?raw";

export function taskProtocol(task: "daily" | "weekly") {
  // The public guides append the REST equivalents for clients using the HTTP API.
  return (task === "daily" ? daily : weekly).split("\n## HTTP API 调用对照\n")[0].replace("[骑行分析规则](./cycling-analysis.md)", cycling.trim()).trimEnd();
}
