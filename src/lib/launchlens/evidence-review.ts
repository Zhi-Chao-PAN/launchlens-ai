import {
  MAX_ASSUMPTION_CHARS, MAX_EVIDENCE_PER_EXPERIMENT, MAX_EXPERIMENTS,
  EVIDENCE_SOURCE_MAX, EVIDENCE_NOTE_MAX, MAX_TEXT_CHARS, computeExperimentConfidence,
  normalizeExecutionState, reviewBasis, taskIdentity,
  type EvidenceSignal, type EvidenceWeight, type HypothesisChangeEvent,
  type ValidationExperiment, type WorkspaceExecutionState,
} from "./execution";
import { evidenceId } from "./evidence-id";
import { createNewValidationExperiment, isDuplicateAssumption } from "./new-validation-experiment";
import type { LaunchLensWorkspace } from "./types";

export const signals = ["supports", "challenges", "neutral"] as const;
export const weights = ["anecdotal", "moderate", "strong"] as const;
export const outcomes = ["testing", "supported", "refuted"] as const;

export function containsSample(card: ValidationExperiment) {
  return card.evidence.some((item) => item.origin === "built-in-sample");
}

export function reviewSignals(card: ValidationExperiment) {
  const counts = { supports: 0, challenges: 0, neutral: 0 };
  const sources = new Set<string>();
  let total = 0;
  for (const item of card.evidence) {
    if (item.origin === "built-in-sample") continue;
    counts[item.signal]++;
    sources.add(item.source.trim().toLowerCase().replace(/\s+/g, " "));
    total++;
  }
  const guidance = counts.supports && counts.challenges ? "mixed"
    : counts.supports ? "positive" : counts.challenges ? "negative"
    : total ? "neutral" : "empty";
  return { counts, guidance, repeated: total > sources.size, total };
}

type Observation = {
  kind: "observe";
  id?: string;
  assumption: string;
  source: string;
  note: string;
  signal: EvidenceSignal;
  weight: EvidenceWeight;
};

type Decision = {
  kind: "decide";
  id: string;
  basis: string;
  status: (typeof outcomes)[number];
  decision: string;
  nextAction: string;
  linkedTaskId: string;
};

type Result =
  | { error: "unavailable" | "duplicate" | "incomplete" | "full" | "limit" | "changed" | "overflow" }
  | { execution: WorkspaceExecutionState; id: string };

/** Validate the entire change before committing either the observation or the new hypothesis. */
export function recordReview(
  current: WorkspaceExecutionState, workspace: LaunchLensWorkspace,
  change: Observation | Decision, at = new Date().toISOString(),
): Result {
  const existing = current.experiments.find((item) => item.id === change.id);
  let card: ValidationExperiment;
  const events: HypothesisChangeEvent[] = [];
  if (existing) {
    if (existing.archived || containsSample(existing)) return { error: "unavailable" };
    card = existing;
  } else {
    if (change.kind !== "observe" || change.id !== undefined) return { error: "unavailable" };
    if (current.experiments.length >= MAX_EXPERIMENTS) return { error: "full" };
    const assumption = change.assumption.trim();
    if (assumption.length < 5 || assumption.length > MAX_ASSUMPTION_CHARS) return { error: "incomplete" };
    if (isDuplicateAssumption(assumption, current.experiments)) return { error: "duplicate" };
    card = createNewValidationExperiment({ assumption, index: current.experiments.length });
    events.push({ id: evidenceId(), kind: "created", at });
  }

  if (change.kind === "observe") {
    if (card.evidence.length >= MAX_EVIDENCE_PER_EXPERIMENT) return { error: "limit" };
    const source = change.source.trim();
    const note = change.note.trim();
    if (source.length < 2 || note.length < 8 || source.length > EVIDENCE_SOURCE_MAX || note.length > EVIDENCE_NOTE_MAX ||
        !signals.includes(change.signal) || !weights.includes(change.weight)) {
      return { error: "incomplete" };
    }
    const id = evidenceId();
    const evidence = [...card.evidence, {
      id, source, note, weight: change.weight, signal: change.signal, observedAt: at,
    }];
    events.push({ id: evidenceId(), kind: "evidence_added", at, source, targetId: id, label: note.slice(0, 60) });
    card = {
      ...card, evidence,
      confidence: card.confidenceManual ? card.confidence : computeExperimentConfidence(evidence),
      status: card.status === "untested" ? "testing" : card.status,
    };
  } else {
    if (change.basis !== reviewBasis(card)) return { error: "changed" };
    const decision = change.decision.trim();
    const nextAction = change.nextAction.trim();
    if (!card.evidence.length || !decision || !nextAction ||
        decision.length > MAX_TEXT_CHARS || nextAction.length > MAX_TEXT_CHARS ||
        !outcomes.includes(change.status)) return { error: "incomplete" };
    if (change.linkedTaskId && !workspace.tasks.some((task, i) =>
      taskIdentity(task, i) === change.linkedTaskId)) return { error: "changed" };
    if (change.status !== card.status) {
      events.push({ id: evidenceId(), kind: "status", at, from: card.status, to: change.status });
    }
    events.push({ id: evidenceId(), kind: "decision", at, from: card.decision, to: decision });
    card = { ...card, status: change.status, decision, nextAction, linkedTaskId: change.linkedTaskId };
    card.review = { at, basis: reviewBasis(card) };
  }
  card = { ...card, history: [...(card.history ?? []), ...events].slice(-50) };
  const experiments = existing
    ? current.experiments.map((item) => item === existing ? card : item)
    : [...current.experiments, card];
  const execution = { experiments, updatedAt: at };
  if (!normalizeExecutionState(execution, workspace)) return { error: "overflow" };
  return { execution, id: card.id };
}
