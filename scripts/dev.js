import { spawn } from "node:child_process";

const npmCli = process.env.npm_execpath;

if (!npmCli) {
  throw new Error("Run this script with `npm run dev`.");
}

const services = ["backend", "frontend"].map((directory) => {
  const child = spawn(process.execPath, [npmCli, "run", "dev", "--prefix", directory], {
    stdio: "inherit",
  });

  child.on("error", (error) => {
    console.error(`Failed to start ${directory}:`, error);
    stopServices(1);
  });
  child.on("exit", (code) => {
    if (!stopping) stopServices(code ?? 1);
  });
  return child;
});

let stopping = false;

function stopServices(exitCode) {
  if (stopping) return;
  stopping = true;
  for (const service of services) {
    if (service.exitCode === null) service.kill();
  }
  process.exitCode = exitCode;
}

process.on("SIGINT", () => stopServices(0));
process.on("SIGTERM", () => stopServices(0));
