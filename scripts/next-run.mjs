// Waits for the next update time, then starts the update workflow again.
// GitHub's own schedule is not reliable for this repo, so every run starts
// the next one. A job may run for at most 6 hours, so a long wait (the night)
// is split: after 5 hours it starts a run that only waits again.
//
//   GH_TOKEN=xxx REPO=owner/name node scripts/next-run.mjs

import { execFileSync } from "node:child_process";

const SLOTS = ["09:47", "11:47", "13:47", "15:47", "18:47"]; // IST
const IST = 330 * 60_000; // IST is UTC + 5:30
const MAX_WAIT = (Number(process.env.MAX_WAIT_MIN) || 300) * 60_000; // 300 min; lower only to test
const REPO = process.env.REPO;

function nextSlot(now) {
  const ist = new Date(now + IST);
  for (let day = 0; day < 2; day++) {
    for (const s of SLOTS) {
      const [h, m] = s.split(":").map(Number);
      const t = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + day, h, m) - IST;
      if (t > now + 5 * 60_000) return t;
    }
  }
}

const now = Date.now();
const slot = nextSlot(now);
const wait = slot - now;
const fetch = wait <= MAX_WAIT;
const sleep = Math.min(wait, MAX_WAIT);
const label = new Date(slot + IST).toISOString().slice(0, 16).replace("T", " ");
console.log(`Next update ${label} IST. Waiting ${Math.round(sleep / 60_000)} min, then ${fetch ? "update" : "wait again"}.`);

if (process.env.DRY) process.exit(0); // print the plan only
await new Promise((r) => setTimeout(r, sleep));
for (let i = 1; ; i++) {
  try {
    execFileSync("gh", ["workflow", "run", "update.yml", "-R", REPO, "--ref", "main", "-f", `fetch=${fetch}`], { stdio: "inherit" });
    console.log("Started the next run.");
    break;
  } catch (e) {
    if (i === 5) throw e;
    console.log(`Could not start the next run (try ${i}), retrying in a minute.`);
    await new Promise((r) => setTimeout(r, 60_000));
  }
}
