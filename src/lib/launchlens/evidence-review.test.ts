import { describe, expect, it } from "vitest";
import { recordReview, reviewSignals } from "./evidence-review";
import { exampleWorkspaces } from "./example-workspaces";
import {
  createExecutionState, normalizeExecutionState, reviewBasis, summarizeExecutionState,
  type ValidationExperiment,
} from "./execution";
import { decisionBriefIsCurrent } from "./decision";
import { workspaceFromJson, workspaceToJson } from "./json-export";
import { workspaceToMarkdown } from "./markdown-export";
import { validationBoardToMarkdown, validationExperimentToMarkdown } from "./validation-export";

const { workspace, execution: sample } = exampleWorkspaces[0];
const base = createExecutionState(workspace);
const observation = {
  kind: "observe", assumption: "Participants will book a second walkthrough",
  source: "Pilot A", note: "Selected Tuesday on the calendar.",
  signal: "supports", weight: "strong",
} as const;
const at = "2026-02-17T12:30:00.000Z";

function success(result: ReturnType<typeof recordReview>) {
  if ("error" in result) throw new Error(result.error);
  const card = result.execution.experiments.find((item) => item.id === result.id);
  if (!card) throw new Error("The saved hypothesis is missing");
  return { ...result, card };
}

function decide(card: ValidationExperiment) {
  return {
    kind: "decide", id: card.id, basis: reviewBasis(card), status: "testing",
    decision: "Offer two time slots.", nextAction: "Check attendance.", linkedTaskId: "task-2",
  } as const;
}

describe("founder evidence review", () => {
  it("records the first observation and its history atomically beside an unchanged sample", () => {
    const before = structuredClone(sample);
    const { execution, card } = success(recordReview(sample, workspace, observation, at));
    expect(card).toMatchObject({ status: "testing", confidence: "medium", decision: "", nextAction: "" });
    expect(card.history?.map((item) => item.kind)).toEqual(["created", "evidence_added"]);
    expect(card.history?.[1].targetId).toBe(card.evidence[0].id);
    expect(execution.experiments.slice(0, -1)).toEqual(before.experiments);
    expect(sample).toEqual(before);
    expect(normalizeExecutionState(execution, workspace)?.experiments.at(-1)).toMatchObject(card);
  });

  it("counts opposed signals without inferring independent participants or choosing an outcome", () => {
    const first = success(recordReview(base, workspace, observation));
    const mixed = success(recordReview(first.execution, workspace, {
      ...observation, id: first.id, signal: "challenges", source: "PILOT   A",
    }));
    expect(reviewSignals(mixed.card)).toMatchObject({
      guidance: "mixed", counts: { supports: 1, challenges: 1, neutral: 0 }, repeated: true,
    });
    expect(mixed.card.decision).toBe("");
    expect(reviewSignals(sample.experiments[0])).toMatchObject({ total: 0, guidance: "empty" });
    const neutral = success(recordReview(base, workspace, { ...observation, signal: "neutral" }));
    expect(reviewSignals(neutral.card).guidance).toBe("neutral");
  });

  it("preserves manual confidence and the latest fifty history events", () => {
    const existing = { ...base.experiments[0], confidenceManual: true };
    existing.history = Array.from({ length: 50 }, (_, i) => ({ id: String(i), kind: "created", at }));
    const result = success(recordReview({ ...base, experiments: [existing] }, workspace, {
      ...observation, id: existing.id,
    }));
    expect(result.card.confidence).toBe(existing.confidence);
    const saved = normalizeExecutionState(result.execution, workspace)?.experiments[0];
    expect(saved?.history).toHaveLength(50);
    expect(saved?.history?.at(-1)?.kind).toBe("evidence_added");
  });

  it("round-trips the review privately and flags changed observations, decisions and task links", () => {
    const first = success(recordReview(base, workspace, observation));
    const { card, execution } = success(recordReview(first.execution, workspace, decide(first.card), at));
    const restored = workspaceFromJson(workspaceToJson(workspace, execution));
    const saved = normalizeExecutionState(restored.execution, workspace)?.experiments.at(-1);
    if (!saved) throw new Error("The imported review is missing");
    expect(saved.review).toEqual({ at, basis: reviewBasis(saved) });
    expect(saved.review).toEqual(card.review);
    const shared = JSON.stringify(summarizeExecutionState(execution));
    for (const privatePart of [observation.source, observation.note, '"review"', '"history"']) {
      expect(shared).not.toContain(privatePart);
    }
    for (const edited of [
      { ...card, linkedTaskId: "" }, { ...card, decision: "A different choice" },
      { ...card, evidence: [] }, { ...card, evidence: [{ ...card.evidence[0], note: "Edited" }] },
    ]) {
      expect(reviewBasis(edited)).not.toBe(card.review?.basis);
      for (const text of [
        validationExperimentToMarkdown(edited), validationBoardToMarkdown([edited]),
        workspaceToMarkdown(workspace, { ...execution, experiments: [edited] }),
      ]) expect(text).toContain("Review needed");
    }
    expect(reviewBasis({ ...card, pinned: true })).toBe(card.review?.basis);
  });

  it("leaves the board unchanged on a failed save, including an oversized backup", () => {
    const first = success(recordReview(base, workspace, observation));
    const before = structuredClone(first.execution);
    const { id, card, execution } = first;
    const action = decide(card);
    for (const grant of [
      { ...observation, source: " " }, { ...observation, note: "n".repeat(501) },
      { ...observation, source: "a".repeat(81) }, { ...observation, note: "short" },
      { ...observation, assumption: "X" }, { ...observation, assumption: "X".repeat(2001) },
    ]) expect(recordReview(base, workspace, grant)).toEqual({ error: "incomplete" });
    expect(recordReview(execution, workspace, observation)).toEqual({ error: "duplicate" });
    expect(recordReview(execution, workspace, { ...action, basis: "old" })).toEqual({ error: "changed" });
    expect(recordReview(execution, workspace, { ...action, linkedTaskId: "task-50" })).toEqual({ error: "changed" });
    expect(recordReview(execution, workspace, { ...action, nextAction: "" })).toEqual({ error: "incomplete" });
    expect(recordReview(base, workspace, decide(base.experiments[0]))).toEqual({ error: "incomplete" });
    expect(recordReview(sample, workspace, decide(sample.experiments[0]))).toEqual({ error: "unavailable" });
    const change = { ...observation, id };
    for (const edit of [{ archived: true }, { id: "removed" }]) {
      const current = { ...execution, experiments: [{ ...card, ...edit }] };
      expect(recordReview(current, workspace, change)).toEqual({ error: "unavailable" });
    }
    const full = { ...card, evidence: Array.from({ length: 8 }, (_, i) => ({ ...card.evidence[0], id: String(i) })) };
    expect(recordReview({ ...base, experiments: [full] }, workspace, change)).toEqual({ error: "limit" });
    const many = Array.from({ length: 24 }, (_, i) => ({
      ...base.experiments[0], id: String(i), assumption: String(i).padEnd(2000, "x"),
      nextAction: "n".repeat(800), decision: "d".repeat(800),
    }));
    expect(recordReview({ ...base, experiments: many }, workspace, observation)).toEqual({ error: "full" });
    expect(recordReview({ ...base, experiments: many }, workspace, { ...change, id: "1" })).toEqual({ error: "overflow" });
    expect(execution).toEqual(before);
  });

  it("invalidates an AI brief after a weight change and omits stale recommendations from Markdown", () => {
    const copy = structuredClone(sample);
    const item = copy.experiments[0];
    expect(decisionBriefIsCurrent(item)).toBe(true);
    item.evidence[0].weight = "anecdotal";
    expect(decisionBriefIsCurrent(item)).toBe(false);
    expect(workspaceToMarkdown(workspace, copy)).not.toContain("AI recommendation:");
  });
});
