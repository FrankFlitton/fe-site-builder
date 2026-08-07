import { spawn } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const services = [
  ["API", ["run", "dev", "-w", "@fe-site-builder/api"]],
  ["APP", ["run", "dev", "-w", "site-builder"]],
];
const children = services.map(([name, args]) => {
  const child = spawn(npm, args, { stdio: ["inherit", "pipe", "pipe"] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => process.stdout.write(`[${name}] ${chunk}`));
  }
  child.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(`[${name}] exited unexpectedly (${signal ?? code ?? "unknown"}).`);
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
