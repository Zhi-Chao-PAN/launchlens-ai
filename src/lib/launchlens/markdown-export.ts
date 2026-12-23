import type { LaunchLensWorkspace } from "./types";
import { decisionBriefIsCurrent } from "./decision";
import { reviewNote } from "./validation-export";
import { formatEvidenceSource } from "./evidence-labels";
import {
  taskIdentity,
  type WorkspaceExecutionState,
} from "./execution";

function bullets(items: string[]) {
  return items.map((item) => `- ${item}`).join("\n");
}

export function safeMarkdownFilename(workspace: {
  projectName?: string | null;
  landingPage?: { headline?: string | null };
}) {
  const raw =
    workspace.projectName || workspace.landingPage?.headline || "launchlens-workspace";
  const base = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "launchlens-workspace"}.md`;
}

export function workspaceToMarkdown(
  workspace: LaunchLensWorkspace,
  execution?: WorkspaceExecutionState,
) {
  const backlog = workspace.backlog
    .map((item) => `- **${item.priority} ${item.feature}**: ${item.why}`)
    .join("\n");
  const content = workspace.contentCalendar
    .map(
      (item) =>
        `- **${item.channel}** (${item.cadence}): ${item.angle}`,
    )
    .join("\n");
  const tasks = workspace.tasks
    .map(
      (task) =>
        `- [${task.completed ? 'x' : ' '}] **${task.title}** | ${task.owner} | ${task.due} | ${task.outcome}`,
    )
    .join("\n");
  const validation = execution
    ? `${execution.experiments.length} hypotheses — ${execution.experiments.filter((e) => e.status === 'supported').length} supported, ${execution.experiments.filter((e) => e.status === 'refuted').length} refuted, ${execution.experiments.filter((e) => e.status === 'testing').length} testing, ${execution.experiments.filter((e) => e.status === 'untested').length} untested\n\n` + execution.experiments
        .map((experiment, index) => {
          const linkedTask = workspace.tasks.find(
            (task, taskIndex) =>
              taskIdentity(task, taskIndex) === experiment.linkedTaskId,
          );
          const evidence =
            experiment.evidence.length > 0
              ? experiment.evidence
                  .map(
                    (item) =>
                      `  - ${item.signal}: ${item.note} (${formatEvidenceSource(item)}, ${item.observedAt})`,
                  )
                  .join("\n")
              : "  - No evidence recorded";
          const decisionBrief = experiment.decisionBrief && decisionBriefIsCurrent(experiment)
            ? `
- AI recommendation: ${experiment.decisionBrief.recommendation}
- AI evidence strength: ${experiment.decisionBrief.evidenceStrength}
- AI headline: ${experiment.decisionBrief.headline}
- AI mode: ${experiment.decisionBrief.mode}${experiment.decisionBrief.usedFallback ? ` (fallback: ${experiment.decisionBrief.fallbackReason})` : ""}
- AI grounded claims:
${experiment.decisionBrief.claims.map((claim) => `  - [${claim.stance}] ${claim.text} (evidence: ${claim.evidenceIds.join(", ")})`).join("\n")}
- AI unresolved risks:
${experiment.decisionBrief.unresolvedRisks.map((item) => `  - ${item}`).join("\n")}
- AI next actions:
${experiment.decisionBrief.nextActions.map((item) => `  - ${item}`).join("\n")}`
            : "";

          const history =
            experiment.history && experiment.history.length > 0
              ? experiment.history
                  .slice()
                  .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
                  .map((evt) => {
                    const when = new Date(evt.at).toISOString();
                    const extras = evt.from ? ` ${evt.from} -> ${evt.to}` : evt.to ? ` ${evt.to}` : "";
                    const tgt = evt.targetId ? ` (id: ${evt.targetId.slice(0, 6)})` : "";
                    return `  - ${when}  ${evt.kind}${extras}${tgt}${evt.label ? ` - ${evt.label.replace(/\s+/g, " ").slice(0, 120)}` : ""}`;
                  })
                  .join("\n")
              : "  - No history recorded";
          return `### H${index + 1}: ${experiment.assumption}

- Status: ${experiment.status}
- Confidence: ${experiment.confidence}
- Decision: ${experiment.decision || "Pending"}${experiment.review ? "\n- " + reviewNote(experiment) : ""}
- Next action: ${experiment.nextAction || "Pending"}
- Linked task: ${linkedTask?.title ?? "None"}
- Evidence:
${evidence}
- Timeline:
${history}${decisionBrief}`;
        })
        .join("\n\n")
    : "";

  return `# ${workspace.landingPage.headline}

Generated with ${workspace.provider} provider on ${workspace.generatedAt}.

## Summary

${workspace.summary}

## Target Users

${bullets(workspace.targetUsers)}

## Pain Points

${bullets(workspace.pains)}

## MVP Scope

${bullets(workspace.mvpScope)}

## Feature Backlog

${backlog}

## Landing Page Copy

${workspace.landingPage.subheadline}

CTA: ${workspace.landingPage.cta}

${bullets(workspace.landingPage.proofBullets)}

## Pricing Hypothesis

${workspace.pricing.hypothesis}

${bullets(workspace.pricing.tiers)}

## Pricing Risks

${bullets(workspace.pricing.risks)}

## Launch Plan

${bullets(workspace.launchPlan)}

## Content Calendar

${content}

## Execution Tasks

${workspace.tasks.filter((t) => t.completed).length} of ${workspace.tasks.length} tasks complete.

${tasks}

## Assumptions To Validate

${bullets(workspace.assumptions)}

${validation ? `## Validation Decisions\n\n${validation}\n` : ""}
`;
}
