import { useRef, useState, type FormEvent } from "react";
import { BookOpenCheck, Check, CirclePlus, Download, Minus, Plus, Scale, X } from "lucide-react";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { downloadTextFile } from "@/lib/launchlens/clipboard";
import {
  containsSample, outcomes, recordReview, reviewSignals, signals, weights,
} from "@/lib/launchlens/evidence-review";
import {
  MAX_ASSUMPTION_CHARS, MAX_EVIDENCE_PER_EXPERIMENT, EVIDENCE_SOURCE_MAX, EVIDENCE_NOTE_MAX, MAX_TEXT_CHARS,
  reviewBasis, taskIdentity, type EvidenceSignal, type EvidenceWeight,
  type ValidationExperiment, type WorkspaceExecutionState,
} from "@/lib/launchlens/execution";
import type { LaunchLensWorkspace } from "@/lib/launchlens/types";
import { validationExperimentFilename, validationExperimentToMarkdown } from "@/lib/launchlens/validation-export";

type Props = {
  execution: WorkspaceExecutionState;
  workspace: LaunchLensWorkspace;
  onChange: (next: WorkspaceExecutionState) => void;
  temporary: boolean;
};

const input = "mt-1.5 block min-h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 py-2 text-base font-normal text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-2 focus:outline-accent sm:text-sm";
const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-primary-text hover:bg-accent-hover";
const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold hover:border-accent hover:text-accent";
const tones = {
  supports: "text-signal-supports bg-signal-supports",
  challenges: "text-signal-challenges bg-signal-challenges",
  neutral: "text-signal-neutral bg-signal-neutral",
};
const icons = { supports: Plus, challenges: X, neutral: Minus };

function ObservationFields({ creating }: { creating: boolean }) {
  const { t } = useLocale();
  return (
    <div className="grid min-w-0 gap-4 text-sm font-semibold md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-x-6">
      {creating && (
        <label className="min-w-0 md:col-span-2">
          {t("review.question")}
          <input name="assumption" className={input} required minLength={5} maxLength={MAX_ASSUMPTION_CHARS} placeholder={t("review.example")} />
        </label>
      )}
      <div className="grid min-w-0 content-start gap-4">
        <label>
          {t("vBoard.sourceLabel")}
          <input name="source" className={input} required minLength={2} maxLength={EVIDENCE_SOURCE_MAX} placeholder={t("review.source")} />
        </label>
        <label>
          {t("review.observed")}
          <textarea name="note" rows={3} className={input} required minLength={8} maxLength={EVIDENCE_NOTE_MAX} placeholder={t("review.note")} />
        </label>
      </div>
      <div className="grid min-w-0 content-start gap-4">
        <fieldset className="min-w-0">
          <legend>{t("review.ask")}</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {signals.map((signal) => {
              const Icon = icons[signal];
              return (
                <label key={signal} className="relative grow cursor-pointer">
                  <input type="radio" name="signal" value={signal} required className="peer sr-only" />
                  <span className={`flex min-h-11 items-center justify-center gap-1 rounded-md border border-transparent px-2 text-xs peer-checked:border-current peer-checked:ring-1 peer-checked:ring-current peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 ${tones[signal]}`}>
                    <Icon className="size-4" aria-hidden="true" />{t(`vBoard.signal.${signal}`)}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <label className="min-w-0">
          {t("vBoard.weightLabel")}
          <select name="weight" className={input} defaultValue="moderate">
            {weights.map((weight) => <option key={weight} value={weight}>{t(`vBoard.weight.${weight}`)}</option>)}
          </select>
        </label>
        <p className="text-xs font-normal leading-5 text-muted">{t("review.hint")}</p>
      </div>
    </div>
  );
}

function EvidenceList({ card }: { card: ValidationExperiment }) {
  const { t } = useLocale();
  const { counts, guidance, repeated, total } = reviewSignals(card);
  return (
    <div className="min-w-0 space-y-3">
      {containsSample(card) && <p className="text-sm leading-6">{t("review.sample")}</p>}
      {total > 0 && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {signals.map((signal) => (
              <span key={signal} className={`rounded px-2 py-1 text-xs font-semibold ${tones[signal]}`}>
                {counts[signal]} {t(`vBoard.signal.${signal}`)}
              </span>
            ))}
          </div>
          <p className="text-sm leading-6">{t(`review.${guidance}`)}</p>
          {repeated && <p className="text-sm font-medium text-signal-neutral">{t("review.repeat")}</p>}
          {containsSample(card) && <p className="text-sm text-muted">{t("review.sampleNote")}</p>}
        </>
      )}
      <ol className="max-h-72 divide-y divide-card overflow-y-auto border-y border-card">
        {[...card.evidence].reverse().map((item) => (
          <li key={item.id} className="py-3 pr-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <strong className="text-foreground">{item.source}</strong>
              {item.origin && <strong>{t("evidence.builtInSample")}</strong>}
              <span className={`rounded px-1.5 py-0.5 ${tones[item.signal]}`}>{t(`vBoard.signal.${item.signal}`)}</span>
              <span>{t(`vBoard.weight.${item.weight}`)}</span>
              <time dateTime={item.observedAt}>{item.observedAt.slice(0, 10)}</time>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{item.note}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function DecisionFields({ card, workspace }: { card: ValidationExperiment; workspace: LaunchLensWorkspace }) {
  const { t } = useLocale();
  return (
    <div className="grid min-w-0 content-start gap-3 text-sm font-semibold">
      <label className="min-w-0">
        {t("review.outcome")}
        <select className={input} name="status" defaultValue={card.status === "untested" ? "testing" : card.status}>
          {outcomes.map((status) => <option key={status} value={status}>{t(`vBoard.status.${status}`)}</option>)}
        </select>
      </label>
      <label>
        {t("vBoard.decisionLabel")}
        <textarea name="decision" className={input} defaultValue={card.decision} rows={2} required maxLength={MAX_TEXT_CHARS} placeholder={t("vBoard.decisionPlaceholder")} />
      </label>
      <label>
        {t("vBoard.nextActionLabel")}
        <textarea name="nextAction" className={input} defaultValue={card.nextAction} rows={2} required maxLength={MAX_TEXT_CHARS} placeholder={t("vBoard.nextActionPlaceholder")} />
      </label>
      <label className="min-w-0">
        {t("vBoard.linkedTaskLabel")}
        <select name="task" className={input} defaultValue={card.linkedTaskId}>
          <option value="">{t("shareView.none")}</option>
          {workspace.tasks.map((task, i) => (
            <option key={i} value={taskIdentity(task, i)}>{task.title}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

type Mode = "observe" | "decide" | "summary";

function selection(card?: ValidationExperiment) {
  const basis = card && reviewBasis(card);
  const mode: Mode = !card?.evidence.length ? "observe"
    : containsSample(card) || card.review?.basis === basis ? "summary" : "decide";
  return { id: card?.id, basis, mode };
}

export function EvidenceReview({ execution, workspace, onChange, temporary }: Props) {
  const { t } = useLocale();
  const active = execution.experiments.filter((item) => !item.archived);
  const [view, setView] = useState(() => {
    const options = active.filter((item) => !containsSample(item));
    const latest = options.filter((item) => item.evidence.length)
      .sort((a, b) => (b.history?.at(-1)?.at ?? "").localeCompare(a.history?.at(-1)?.at ?? ""))[0];
    return selection(latest ?? (active.some(containsSample) ? undefined : options[0]));
  });
  const [error, setError] = useState("");
  const dirty = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const card = active.find((item) => item.id === view.id);
  const sample = card && containsSample(card);
  const stale = card?.review && card.review.basis !== reviewBasis(card);
  const changed = view.id !== undefined && (!card || reviewBasis(card) !== view.basis);
  const linkedTask = workspace.tasks.find((task, i) => taskIdentity(task, i) === card?.linkedTaskId);

  function open(next?: ValidationExperiment, mode?: Mode) {
    if (dirty.current && !window.confirm(t("review.discard"))) return;
    dirty.current = false;
    setError("");
    const nextView = selection(next);
    setView({ ...nextView, mode: mode ?? nextView.mode });
    window.requestAnimationFrame(() => {
      title.current?.focus({ preventScroll: true });
      if ((title.current?.getBoundingClientRect().top ?? 0) < 136) {
        title.current?.scrollIntoView({ block: "start" });
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "");
    const result = recordReview(execution, workspace, view.mode === "observe" ? {
      kind: "observe", id: view.id, assumption: field("assumption"),
      source: field("source"), note: field("note"),
      signal: field("signal") as EvidenceSignal, weight: field("weight") as EvidenceWeight,
    } : {
      kind: "decide", id: view.id ?? "", basis: view.basis ?? "",
      decision: field("decision"), nextAction: field("nextAction"),
      status: field("status") as (typeof outcomes)[number], linkedTaskId: field("task"),
    });
    if ("error" in result) return setError(t(`review.${result.error}`));
    dirty.current = false;
    onChange(result.execution);
    open(result.execution.experiments.find((item) => item.id === result.id));
  }

  function download(item: ValidationExperiment) {
    const notes = validationExperimentToMarkdown(item, { taskTitle: linkedTask?.title });
    if (!downloadTextFile(validationExperimentFilename(item, "md"), notes, "text/markdown;charset=utf-8")) {
      setError(t("review.failed"));
    }
  }

  return (
    <section id="evidence-review" aria-label={t("review.title")} className="grid min-w-0 scroll-mt-36 overflow-hidden rounded-xl border border-card bg-card [overflow-wrap:anywhere] lg:grid-cols-[minmax(17rem,26%)_minmax(0,1fr)]">
      <div className="min-w-0 border-b border-card bg-input/60 p-4 lg:border-r lg:border-b-0 lg:p-5">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <Scale className="size-5 text-accent" aria-hidden="true" />{t("review.title")}
        </h2>
        <select aria-label={t("review.choose")} value={card?.id ?? ""} className={`${input} lg:hidden`}
          onChange={(e) => open(active.find((item) => item.id === e.target.value))}>
          <option value="">{t("review.start")}</option>
          {active.map((item) => <option key={item.id} value={item.id}>
            {containsSample(item) ? t("evidence.builtInSample") + " · " : ""}{item.assumption}
          </option>)}
        </select>
        <div className="mt-4 hidden max-h-[28rem] space-y-1 overflow-y-auto p-1 lg:block">
          <button type="button" className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-sm font-semibold text-accent hover:bg-input aria-pressed:bg-accent aria-pressed:text-primary-text"
            aria-pressed={view.id === undefined} onClick={() => { if (view.id !== undefined) open(); }}>
            <CirclePlus className="size-4 stroke-current" aria-hidden="true" />{t("review.start")}
          </button>
          {active.map((item) => (
            <button key={item.id} type="button" aria-pressed={item === card} onClick={() => { if (item !== card || changed) open(item); }}
              className="block w-full rounded-md border-l-2 border-transparent px-3 py-2.5 text-left text-sm leading-5 hover:bg-input aria-pressed:border-accent aria-pressed:bg-card">
              <span className="line-clamp-2 font-medium">{item.assumption}</span>
              <span className="mt-1 block text-xs text-muted">
                {containsSample(item) ? t("evidence.builtInSample") : t(`vBoard.status.${item.status}`)}
                {" / "}{t("review.count", { count: item.evidence.length })}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="min-w-0 p-4 lg:p-6">
        <h3 ref={title} tabIndex={-1} className="mb-5 scroll-mt-44 text-xl font-semibold tracking-tight focus:outline-none md:text-2xl">
          {card?.assumption ?? t("review.record")}
        </h3>
        {temporary && <p role="alert" className="mb-3 font-semibold text-signal-challenges">{t("review.temporary")}</p>}
        {changed ? (
          <div className="space-y-3">
            <p role="status">{t("review.changed")}</p>
            <button type="button" className={secondary} onClick={() => open(card)}>{card ? t("review.revisit") : t("review.start")}</button>
          </div>
        ) : (
          <form key={JSON.stringify(view)} onSubmit={submit} onChange={() => { dirty.current = true; setError(""); }}>
            {stale && <p role="status" className="mb-3 rounded-md bg-signal-neutral p-3 text-sm text-signal-neutral">{t("review.stale")}</p>}
            {view.mode === "observe" && <ObservationFields creating={!card} />}
            {view.mode !== "observe" && card && (
              <div className="grid min-w-0 gap-5 md:grid-cols-2">
                <EvidenceList card={card} />
                {sample ? (
                  <div><button type="button" className={primary} onClick={() => open()}>{t("review.start")}</button></div>
                ) : view.mode === "decide" ? (
                  <DecisionFields card={card} workspace={workspace} />
                ) : (
                  <div className="space-y-3 leading-6">
                    <p role="status" className="flex items-center gap-2 font-semibold text-accent">
                      <BookOpenCheck className="size-5" aria-hidden="true" />{t("review.saved")}
                    </p>
                    <p><strong>{t(`vBoard.status.${card.status}`)}</strong> · {card.decision}</p>
                    <p><strong className="block text-sm">{t("vBoard.nextActionLabel")}</strong>{card.nextAction}</p>
                    {linkedTask && <p><strong className="block text-sm">{t("vBoard.linkedTaskLabel")}</strong><span>{linkedTask.title}</span></p>}
                  </div>
                )}
              </div>
            )}
            {error && <p className="mt-3 text-sm font-semibold text-signal-challenges" role="alert">{error}</p>}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {!sample && (view.mode === "summary" ? (
                <button type="button" className={secondary} onClick={() => open(card, "decide")}>{t("review.revisit")}</button>
              ) : (
                <button type="submit" className={primary}>
                  <Check aria-hidden="true" className="size-4" />{t(view.mode === "observe" ? "review.save" : "review.decision")}
                </button>
              ))}
              {card && !sample && view.mode !== "observe" && card.evidence.length < MAX_EVIDENCE_PER_EXPERIMENT &&
                <button type="button" className={secondary} onClick={() => open(card, "observe")}>{t("review.more")}</button>}
              {card && card.evidence.length > 0 && view.mode === "observe" &&
                <button type="button" className={secondary} onClick={() => open(card)}>{t("vBoard.cancel")}</button>}
              {card && view.mode !== "observe" &&
                <button type="button" className={secondary} onClick={() => download(card)}>
                  <Download aria-hidden="true" className="size-4" />{t("review.download")}
                </button>}
            </div>
            <p className="mt-3 max-w-[80ch] text-xs leading-5 text-muted">{t("review.privacy")}</p>
          </form>
        )}
      </div>
    </section>
  );
}
