#!/usr/bin/env node
// PreToolUse hook de FlowFix. Aplica dos reglas de CLAUDE.md de forma automática:
//  1. Nadie lee ni escribe archivos .env* (salvo .env.example)  -> deny
//  2. Operaciones de Git/GitHub que cambian historial, ramas o el remoto
//     requieren autorización explícita de Alicia                -> ask
// Entrada: JSON del evento por stdin. Salida: decisión JSON por stdout (o nada = sin opinión).

const ENV_FILE = /(^|[\s'"=/\\:])\.env(?!\.example\b)(\.[\w.-]+)?(?=$|[\s'"/\\;|&)*])/;
const GIT_PROTECTED =
  /\bgit\b[^|;&\n]*?\s(commit|push|merge|rebase|reset|checkout|switch|stash|clean|cherry-pick|revert|tag|branch\s+-[dDmM])\b/;
const GH_PROTECTED = /\bgh(\.exe)?["']?\s+(pr\s+(create|merge|close|edit)|issue\s+(create|close|edit|delete)|label\s+(create|delete|edit)|repo\s+(create|delete|edit)|release)\b/;

function decide(event) {
  const { tool_name: tool, tool_input: input = {} } = event;

  const paths = [input.file_path, input.path, input.notebook_path].filter(Boolean);
  if (paths.some((p) => ENV_FILE.test(p.replace(/\\/g, "/").replace(/^.*\//, " ")))) {
    return ["deny", "FlowFix: los archivos .env* contienen secretos y no se leen ni se escriben (solo .env.example)."];
  }
  if (tool === "Grep" && input.glob && ENV_FILE.test(" " + input.glob)) {
    return ["deny", "FlowFix: no se buscan contenidos en archivos .env*."];
  }

  if (tool === "Bash" || tool === "PowerShell") {
    const cmd = String(input.command ?? "");
    if (ENV_FILE.test(cmd)) {
      return ["deny", "FlowFix: el comando hace referencia a un archivo .env*; los secretos no se leen ni se escriben."];
    }
    if (GIT_PROTECTED.test(cmd) || GH_PROTECTED.test(cmd)) {
      return ["ask", "FlowFix: operación de Git/GitHub protegida. Requiere autorización explícita de Alicia (docs/GIT-WORKFLOW.md §7)."];
    }
  }
  return null;
}

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (raw += chunk));
process.stdin.on("end", () => {
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    process.exit(0); // entrada ilegible: no bloquear el trabajo
  }
  const result = decide(event);
  if (result) {
    const [permissionDecision, permissionDecisionReason] = result;
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason },
      }),
    );
  }
  process.exit(0);
});
