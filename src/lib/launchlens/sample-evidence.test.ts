import { describe, expect, it } from "vitest";

import { exampleWorkspaces } from "./example-workspaces";
import { normalizeExecutionState, summarizeExecutionState } from "./execution";
import { workspaceFromJson, workspaceToJson } from "./json-export";
import { workspaceToMarkdown } from "./markdown-export";
import {
  validationBoardToJson,
  validationBoardToMarkdown,
  validationExperimentToJson,
  validationExperimentToMarkdown,
} from "./validation-export";

const sampleOrigin = "built-in-sample";

describe("sample evidence provenance", () => {
  it("identifies all four observations in the three built-in workspaces", () => {
    const evidence = exampleWorkspaces.flatMap(({ execution }) =>
      execution.experiments.flatMap((experiment) => experiment.evidence),
    );
    expect(evidence.map(({ id }) => id).sort()).toEqual([
      "activation-interviews", "activation-prototype", "clinic-shadowing", "creator-message-test",
    ]);
    for (const item of evidence) expect(item).toHaveProperty("origin", sampleOrigin);
  });

  it("preserves marked and unmarked observations through import, restore and private exports", () => {
    const { workspace, execution } = structuredClone(exampleWorkspaces[0]);
    const evidence = execution.experiments[0].evidence;
    const userItem = {
      id: "practice-observation",
      source: evidence[0].source,
      note: "A synthetic participant chose the weekly digest.",
      observedAt: execution.updatedAt,
      signal: "supports" as const,
      weight: "moderate" as const,
    };
    evidence.push(userItem);

    const imported = workspaceFromJson(workspaceToJson(workspace, execution));
    const restored = normalizeExecutionState(imported.execution, imported.workspace);
    expect(restored).not.toBeNull();
    const experiments = restored!.experiments;
    const card = experiments[0];

    for (const exported of [
      JSON.parse(workspaceToJson(workspace, restored!)).execution.experiments[0],
      JSON.parse(validationBoardToJson(experiments))[0],
      JSON.parse(validationExperimentToJson(card)),
    ]) {
      expect(exported.evidence).toMatchObject([
        { id: "activation-interviews", origin: sampleOrigin },
        { id: "activation-prototype", origin: sampleOrigin },
        userItem,
      ]);
      expect(exported.evidence[2]).not.toHaveProperty("origin");
    }

    for (const blocks of [
      workspaceToMarkdown(workspace, restored!).split("\n"),
      validationBoardToMarkdown(experiments).split(/^### /m),
      validationExperimentToMarkdown(card).split(/^### /m),
    ]) {
      for (const sample of evidence.slice(0, 2)) {
        const block = blocks.find((part) => part.includes(sample.note));
        expect(block).toContain(sample.source);
        expect(block).toContain("Built-in sample");
      }
      const userBlock = blocks.find((part) => part.includes(userItem.note));
      expect(userBlock).toContain(userItem.source);
      expect(userBlock).not.toContain("Built-in sample");
    }

    const summary = summarizeExecutionState(restored!);
    expect(summary.experiments[0].evidenceCount).toBe(3);
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain(sampleOrigin);
    expect(serialized).not.toContain(userItem.source);
    expect(serialized).not.toContain(userItem.note);
    expect(serialized).not.toContain("decisionBrief");
  });

  it.each([undefined, "unknown-origin"])(
    "does not infer the source of old or unrecognized records (origin %s)",
    (origin) => {
      for (const { workspace, execution } of exampleWorkspaces) {
        const json = JSON.parse(workspaceToJson(workspace, execution));
        for (const experiment of json.execution.experiments) {
          for (const item of experiment.evidence) item.origin = origin;
        }
        const imported = workspaceFromJson(JSON.stringify(json));
        const restored = normalizeExecutionState(imported.execution, imported.workspace);
        expect(restored).not.toBeNull();
        const card = restored!.experiments[0];
        expect(card.evidence).toHaveLength(execution.experiments[0].evidence.length);
        for (const item of card.evidence) expect(item).not.toHaveProperty("origin");
        for (const markdown of [
          workspaceToMarkdown(workspace, restored!),
          validationBoardToMarkdown(restored!.experiments),
          validationExperimentToMarkdown(card),
        ]) {
          expect(markdown).toContain(card.evidence[0].note);
          expect(markdown).not.toContain("Built-in sample");
        }
      }
    },
  );
});
