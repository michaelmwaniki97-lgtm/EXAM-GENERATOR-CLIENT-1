import { readFileSync } from "node:fs";
import { describeStructuralViolations } from "../lib/ai/generation-core.ts";
import { describeSemanticViolations } from "../lib/ai/semantic-quality.ts";
import { describeUnusableMarkingEntries } from "../lib/ai/final-repair.ts";

const path = process.argv[2];
if (!path) throw new Error("Provide a local failure snapshot path.");
const snapshot = JSON.parse(readFileSync(path, "utf8"));
console.log(JSON.stringify({
  structural: describeStructuralViolations(snapshot.exam, snapshot.blueprint),
  semantic: describeSemanticViolations(snapshot.exam),
  unusable: describeUnusableMarkingEntries(snapshot.exam),
}, null, 2));
