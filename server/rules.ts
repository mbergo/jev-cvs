import {
  type ControlPlaneRule,
  INITIAL_CONTROL_PLANE_RULES,
  type RuleEnforcementMode,
} from "../src/data/controlPlaneRules";

function parseDefaultMode(raw: string | undefined): RuleEnforcementMode | null {
  const v = raw?.trim().toLowerCase();
  if (!v) return null;
  if (v === "block" || v === "enforce") return "Block";
  if (v === "detect" || v === "alert") return "Detect";
  if (v === "ignore") return "Ignore";
  console.error(
    `GUARD_DEFAULT_MODE must be Block|Detect|Ignore (or Enforce|Alert) — got "${raw}", using per-rule defaults`
  );
  return null;
}

/**
 * Default enforcement state for ALL rules, set in .env (GUARD_DEFAULT_MODE).
 * null = each rule keeps its own default from controlPlaneRules.ts.
 */
export const DEFAULT_RULE_MODE = parseDefaultMode(
  process.env.GUARD_DEFAULT_MODE
);

/**
 * The server-side rule set used by /v1/guard and as the /api/evaluate fallback:
 * the 55 rules, with every mode forced to GUARD_DEFAULT_MODE when it is set.
 */
export const SERVER_RULES: ReadonlyArray<ControlPlaneRule> = DEFAULT_RULE_MODE
  ? INITIAL_CONTROL_PLANE_RULES.map((r) => ({ ...r, mode: DEFAULT_RULE_MODE }))
  : INITIAL_CONTROL_PLANE_RULES;
