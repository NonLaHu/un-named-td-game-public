#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const serverDir = path.join(root, "app", "server");
const serverEntry = path.join(serverDir, "build", "index.js");

function resolveNpm() {
  if (process.env.npm_execpath && fs.existsSync(process.env.npm_execpath)) {
    return { command: process.execPath, args: [process.env.npm_execpath] };
  }

  const binDir = path.dirname(process.execPath);
  const candidates = [
    path.join(binDir, "npm"),
    path.join(binDir, "npm.cmd"),
    path.join(binDir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
  ];

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    if (candidate.endsWith(".js")) {
      return { command: process.execPath, args: [candidate] };
    }
    return { command: candidate, args: [] };
  }

  return {
    command: process.platform === "win32" ? "npm.cmd" : "npm",
    args: [],
  };
}

const npm = resolveNpm();

function run(label, args, cwd) {
  console.log(`\n==> ${label}`);
  console.log(`    ${npm.command} ${[...npm.args, ...args].join(" ")}`);
  console.log(`    cwd: ${cwd}\n`);

  const result = spawnSync(npm.command, [...npm.args, ...args], {
    cwd,
    stdio: "inherit",
    env: {
      ...process.env,
      npm_config_audit: "false",
      npm_config_fund: "false",
      npm_config_yes: "true",
    },
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    const reason = result.signal
      ? `terminated by ${result.signal}`
      : `exited with code ${result.status}`;
    throw new Error(`${label} ${reason}`);
  }
}

function main() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 22) {
    console.warn(
      `WARNING: Node.js ${process.version} is older than the required >=22. Select Node 22+ in cPanel if possible.`,
    );
  }

  console.log("cPanel deployment build");
  console.log(`Node.js: ${process.version}`);
  console.log(`npm: ${npm.command} ${npm.args.join(" ")}`.trim());
  console.log(`Project root: ${root}`);

  run("Installing root + workspace dependencies", ["install", "--include=dev"], root);
  run("Building packages/shared", ["run", "build", "--workspace=packages/shared"], root);
  run("Installing app/server dependencies", ["install", "--include=dev"], serverDir);
  run("Building app/server", ["run", "build"], serverDir);

  if (!fs.existsSync(serverEntry)) {
    throw new Error(`Build finished but ${serverEntry} was not created.`);
  }

  console.log("\nBuild complete.");
  console.log(`Server entry: ${serverEntry}`);
  console.log("\nNext steps in cPanel > Setup Node.js App:");
  console.log("  1. Set Application startup file to: app/server/build/index.js");
  console.log("  2. Add environment variables: NODE_ENV=production, MONGO_URI, JWT_SECRET");
  console.log("  3. Click Restart (or Stop then Start).");
  console.log("\nDo not run `npm start` from Run JS Script:");
  console.log("  app/server's start script is `tsx watch src/index.ts` (development only),");
  console.log("  and cPanel/Passenger manages the long-running process via the startup file.");
}

try {
  main();
} catch (error) {
  console.error("\nDeployment build failed:");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

