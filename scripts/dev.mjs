import { spawn } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const reset = "\x1b[0m";
const dim = "\x1b[2m";
const colors = { API: "\x1b[38;5;141m", HOST: "\x1b[38;5;80m", APP: "\x1b[38;5;221m" };
const services = [
  ["API", ["run", "dev", "-w", "@fe-site-builder/api"]],
  ["HOST", ["run", "dev", "-w", "@fe-site-builder/preview-host"]],
  ["APP", ["run", "dev", "-w", "site-builder"]],
];

function prefix(name) {
  return `${colors[name]}▸ ${name.padEnd(4)}${reset}`;
}

function write(name, chunk) {
  for (const line of String(chunk).split(/(?<=\n)/)) if (line) process.stdout.write(`${prefix(name)} ${line}`);
}

console.log(`\n\x1b[1m✦ Site Builder local stack${reset}\n${dim}  app      http://portico.localhost:5173\n  api      http://app.portico.localhost:8787\n  previews http://<chat-id>--<revision>.portico.localhost:8788${reset}\n`);
const children = services.map(([name, args]) => {
  const child = spawn(npm, args, { stdio: ["inherit", "pipe", "pipe"] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => write(name, chunk));
  }
  child.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(`${prefix(name)} exited unexpectedly (${signal ?? code ?? "unknown"}).`);
      stop(code ?? 1);
    }
  });
  return child;
});

let stopping = false;
function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(exitCode), 250).unref();
}

process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
