import assert from "node:assert/strict";
import test from "node:test";
import { isApplicableToComponent } from "./applicability.ts";
const map={ prescribedTextId:"work", mappingVersion:"knec-2026.1", componentCode:"101/3", effectiveFromYear:2026, effectiveToYear:2030, verificationStatus:"verified_official" as const, lifecycleStatus:"active" as const, sourceReference:"KNEC source" };
test("KNEC applicability changes do not alter KICD prescription identity",()=>{ assert.equal(isApplicableToComponent(map,"101/3",2026),true); assert.equal(isApplicableToComponent({...map,componentCode:"101/2"},"101/3",2026),false); });
