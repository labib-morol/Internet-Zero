import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { CaseFileResponse } from "@iz/schema";
import { Stamp, announce, caseNumber, exhibits, fireBreach, useSessionStore, type Exhibit } from "@iz/ui";
import { useArtifactTitle } from "../notebook/titles.js";
import { fetchCaseFile } from "../services/case/case-api.js";

/**
 * "Case file" side panel (§11.1): open gates with answer + hint flows, the
 * "Open reports" section (report slot forms fed by GET /api/case — the client
 * never sees report ANSWERS, only slot definitions), accepted report groups,
 * hint status and score, derived from team state + the server projection.
 *
 * Data sources (frozen REST contract + /api/case, M1 task 8):
 * - GET /api/case → {openGates: [{gateId, title}], reports: [{reportId,
 *   title, groups: [{id, slots: [{id, label, type, options?, fact}]}]}]}.
 * - dispatch submitAnswer → GateSolved / AnswerRejected (rate-limits included).
 * - dispatch submitReport → ReportGroupAccepted (which groups accepted ONLY,
 *   §8 — never which individual slots were wrong) / ReportRejected.
 * - dispatch requestHint → result {gateId, tier, text, cost} (tier n requires
 *   tier n-1; costs are deducted server-side and mirrored into score).
 */

type Feedback = { kind: "ok" | "bad"; text: string };
type OpenGate = CaseFileResponse["openGates"][number];

/** Titles of gates seen open this session, so solved ones keep a readable name. */
const knownGateTitles = new Map<string, string>();

interface HintView {
  tier: 1 | 2 | 3;
  text: string;
  cost: number;
}

export function CaseFilePanel({ onClose, initialCase }: {
  onClose: () => void;
  /** Pre-loaded case data (static previews and tests); the panel still refreshes from the server. */
  initialCase?: CaseFileResponse;
}): ReactNode {
  const state = useSessionStore((s) => s.state);
  const world = useSessionStore((s) => s.world);
  const dispatch = useSessionStore((s) => s.dispatch);

  const [caseData, setCaseData] = useState<CaseFileResponse | undefined>(() => {
    for (const gate of [...(initialCase?.openGates ?? []), ...(initialCase?.solvedGates ?? [])]) knownGateTitles.set(gate.gateId, gate.title);
    return initialCase;
  });
  const [caseError, setCaseError] = useState<string | undefined>(undefined);
  const [caseLoading, setCaseLoading] = useState(false);

  // Per-target local UI state (answers, feedback, requested hints).
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [gateFeedback, setGateFeedback] = useState<Record<string, Feedback>>({});
  const [hints, setHints] = useState<Record<string, HintView[]>>({});
  const [reportSlots, setReportSlots] = useState<Record<string, string>>({});
  const [reportFeedback, setReportFeedback] = useState<Record<string, Feedback>>({});

  const solvedCount = Object.keys(state?.solvedGates ?? {}).length;
  const score = state?.score;

  const loadCase = useCallback(async (): Promise<void> => {
    setCaseLoading(true);
    try {
      const data = await fetchCaseFile();
      for (const gate of [...(data.openGates ?? []), ...(data.solvedGates ?? [])]) knownGateTitles.set(gate.gateId, gate.title);
      setCaseData(data);
      setCaseError(undefined);
    } catch (error) {
      setCaseError(error instanceof Error ? error.message : "The case file could not be loaded.");
    } finally {
      setCaseLoading(false);
    }
  }, []);

  // Initial load + reload whenever progress changes (new gates open, reports
  // get accepted). loadCase only sets local state, so this cannot loop.
  useEffect(() => {
    void loadCase();
  }, [loadCase, solvedCount, score]);

  // Hints the team already paid for are re-read for free (a reload or a
  // teammate never loses them): fetch any tier we have not shown yet.
  const hintsUsed = state?.hintsUsed;
  useEffect(() => {
    if (caseData === undefined || hintsUsed === undefined) return;
    for (const gate of caseData.openGates) {
      const used = hintsUsed[gate.gateId] ?? 0;
      for (let tier = 1; tier <= used; tier += 1) {
        if ((hints[gate.gateId] ?? []).some((h) => h.tier === tier)) continue;
        void dispatch({ type: "requestHint", gateId: gate.gateId, tier: tier as 1 | 2 | 3 }).then((response) => {
          const result = response.result as { text?: string; tier?: number } | undefined;
          if (response.rejection !== undefined || result?.text === undefined) return;
          const paid = gate.hints.find((h) => h.tier === tier)?.cost ?? 0;
          setHints((h) => {
            const existing = h[gate.gateId] ?? [];
            if (existing.some((x) => x.tier === tier)) return h;
            return { ...h, [gate.gateId]: [...existing, { tier: tier as 1 | 2 | 3, text: result.text!, cost: paid }].sort((a, b) => a.tier - b.tier) };
          });
        });
      }
    }
    // Runs when the case data or the paid tiers change; `hints` is read, not a trigger.
  }, [caseData, hintsUsed]);

  if (state === undefined) {
    return (
      <aside className="iz-casefile" aria-label="Case file">
        <div className="iz-casefile__head">
          <h2 className="iz-casefile__title">CASE FILE</h2>
        </div>
        <div className="iz-casefile__section">
          <p style={{ color: "var(--iz-faint)" }}>Loading case state…</p>
        </div>
      </aside>
    );
  }

  const solved = Object.entries(state.solvedGates).sort((a, b) => a[1].at.localeCompare(b[1].at));
  const solvedIds = new Set(solved.map(([id]) => id));
  const attempted = Object.keys(state.attempts).filter((id) => !solvedIds.has(id));
  const activeEvidence = Object.values(state.evidence).filter((e) => !e.archived);
  const openGates = caseData?.openGates ?? [];
  const reports = caseData?.reports ?? [];

  const submitAnswer = async (gateId: string): Promise<void> => {
    const answer = (answers[gateId] ?? "").trim();
    if (answer === "") {
      setGateFeedback((f) => ({ ...f, [gateId]: { kind: "bad", text: "Type an answer first." } }));
      return;
    }
    const response = await dispatch({ type: "submitAnswer", gateId, answer });
    setAnswers((a) => ({ ...a, [gateId]: "" }));
    if (response.rejection !== undefined) {
      const retry = response.rejection.retryAfterSeconds;
      if (response.rejection.code === "invalid_input" || response.rejection.code === "rate_limited") {
        fireBreach("denied", response.rejection.code === "rate_limited" ? "LOCKED OUT" : "WRONG KEY", retry !== undefined ? `retry in ${retry}s` : undefined);
      }
      setGateFeedback((f) => ({
        ...f,
        [gateId]: {
          kind: "bad",
          text: `${response.rejection!.message}${retry !== undefined ? ` Wait ${retry}s.` : ""}`,
        },
      }));
      return;
    }
    setGateFeedback((f) => ({ ...f, [gateId]: { kind: "ok", text: "Correct — gate solved." } }));
    announce(`Gate solved: ${knownGateTitles.get(gateId) ?? gateId}.`);
    void loadCase();
  };

  const requestHint = async (gateId: string, tier: 1 | 2 | 3): Promise<void> => {
    const response = await dispatch({ type: "requestHint", gateId, tier });
    if (response.rejection !== undefined) {
      setGateFeedback((f) => ({ ...f, [gateId]: { kind: "bad", text: `Hint: ${response.rejection!.message}` } }));
      return;
    }
    const result = response.result as { gateId?: string; tier?: number; text?: string; cost?: number } | undefined;
    if (result?.text === undefined) return;
    const hint: HintView = {
      tier: (result.tier ?? tier) as 1 | 2 | 3,
      text: result.text,
      cost: result.cost ?? 0,
    };
    setHints((h) => {
      const existing = h[gateId] ?? [];
      if (existing.some((x) => x.tier === hint.tier)) return h;
      return { ...h, [gateId]: [...existing, hint].sort((a, b) => a.tier - b.tier) };
    });
    announce(`Hint tier ${hint.tier} for ${gateId} (−${hint.cost} points).`);
  };

  const submitReportGroup = async (reportId: string, groupId: string): Promise<void> => {
    const slots: Record<string, string> = {};
    for (const [key, value] of Object.entries(reportSlots)) {
      if (key.startsWith(`${reportId}:${groupId}:`) && value.trim() !== "") {
        slots[key.split(":")[2]!] = value.trim();
      }
    }
    const response = await dispatch({ type: "submitReport", reportId, groupId, slots });
    if (response.rejection !== undefined) {
      // §8: the response says only that the group was rejected — never which
      // slot was wrong.
      setReportFeedback((f) => ({
        ...f,
        [`${reportId}:${groupId}`]: { kind: "bad", text: "Not accepted — one or more fields are incorrect." },
      }));
      fireBreach("denied", "REPORT REJECTED");
      return;
    }
    setReportFeedback((f) => ({ ...f, [`${reportId}:${groupId}`]: { kind: "ok", text: "Group accepted." } }));
    fireBreach("granted", "FILED", `report ${reportId} · group ${groupId}`);
    announce(`Report group accepted: ${groupId}.`);
    void loadCase();
  };

  const onReportSlot = (key: string, value: string): void => {
    setReportSlots((s) => ({ ...s, [key]: value }));
  };

  const onReportSubmit = (event: FormEvent, reportId: string, groupId: string): void => {
    event.preventDefault();
    void submitReportGroup(reportId, groupId);
  };

  const onGateSubmit = (event: FormEvent, gateId: string): void => {
    event.preventDefault();
    void submitAnswer(gateId);
  };

  return (
    <aside className="iz-casefile" aria-label="Case file">
      <div className="iz-casefile__head">
        <p className="iz-casefile__caseno">CASE No. {caseNumber(state.worldId, state.teamId, state.startedAt)}</p>
        <h2 className="iz-casefile__title">CASE FILE</h2>
        <p className="iz-casefile__world">{world?.title ?? state.worldId}</p>
        <p className="iz-casefile__opened">Opened {state.startedAt.slice(0, 10)}</p>
        <Stamp>CONFIDENTIAL</Stamp>
      </div>

      <div className="iz-casefile__section iz-casefile__stats">
        <div>
          <p className="iz-casefile__label">Score</p>
          <p className="iz-casefile__score" aria-live="polite">
            {state.score}
          </p>
        </div>
        <div>
          <p className="iz-casefile__label">Findings</p>
          <p className="iz-casefile__score iz-casefile__score--dim">{solved.length}</p>
        </div>
        <div>
          <p className="iz-casefile__label">Exhibits</p>
          <p className="iz-casefile__score iz-casefile__score--dim">{activeEvidence.length}</p>
        </div>
      </div>

      <EvidenceLocker items={exhibits(state)} />

      <div className="iz-casefile__section">
        <div className="iz-casefile__gatehead">
          <p className="iz-casefile__label" style={{ margin: 0 }}>
            Open questions ({openGates.length})
          </p>
          <button
            type="button"
            className="iz-btn iz-btn--quiet"
            style={{ padding: "1px 8px", fontSize: 11.5 }}
            onClick={() => void loadCase()}
            disabled={caseLoading}
          >
            {caseLoading ? "…" : "Refresh"}
          </button>
        </div>
        {caseError !== undefined && (
          <p className="iz-caseform__feedback iz-caseform__feedback--bad" role="status">
            {caseError}
          </p>
        )}
        {caseError === undefined && openGates.length === 0 && !caseLoading && (
          <p style={{ margin: 0, color: "var(--iz-faint)", fontSize: 12.5 }}>
            None open right now. New questions appear as evidence opens doors.
          </p>
        )}
        {openGates.map((gate) => (
          <OpenGateCard
            key={gate.gateId}
            gate={gate}
            answer={answers[gate.gateId] ?? ""}
            onAnswer={(value) => setAnswers((a) => ({ ...a, [gate.gateId]: value }))}
            onSubmit={(event) => onGateSubmit(event, gate.gateId)}
            feedback={gateFeedback[gate.gateId]}
            hints={hints[gate.gateId] ?? []}
            usedTier={state.hintsUsed[gate.gateId] ?? 0}
            onRequestHint={(tier) => void requestHint(gate.gateId, tier)}
          />
        ))}
      </div>

      <div className="iz-casefile__section">
        <p className="iz-casefile__label">Open reports</p>
        {reports.length === 0 ? (
          <p style={{ margin: 0, color: "var(--iz-faint)", fontSize: 12.5 }}>
            None yet.
          </p>
        ) : (
          reports.map((report) => {
            const accepted = state.reportGroupsAccepted[report.reportId] ?? [];
            const openGroups = report.groups.filter((g) => !accepted.includes(g.id));
            return (
              <div key={report.reportId} style={{ marginBottom: 10 }}>
                <p style={{ margin: "0 0 4px", fontSize: 12.5, fontWeight: 600 }}>{report.title}</p>
                {accepted.length > 0 && (
                  <p className="iz-casefile__filed">
                    <Stamp tone="blue">FILED</Stamp>
                    <span>Accepted: {accepted.join(", ")}</span>
                  </p>
                )}
                {openGroups.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 11.5, color: "var(--iz-faint)" }}>Every group is accepted.</p>
                ) : (
                  openGroups.map((group) => (
                    <form
                      key={group.id}
                      className="iz-caseform"
                      onSubmit={(event) => onReportSubmit(event, report.reportId, group.id)}
                      aria-label={`Report group ${group.id} of ${report.title}`}
                    >
                      {group.slots.map((slot) => {
                        const key = `${report.reportId}:${group.id}:${slot.id}`;
                        const value = reportSlots[key] ?? "";
                        return (
                          <label className="iz-caseform__field" key={slot.id}>
                            <span>{slot.label}</span>
                            {slot.type === "choice" && slot.options !== undefined ? (
                              <select className="iz-input" value={value} onChange={(e) => onReportSlot(key, e.target.value)}>
                                <option value="">Choose…</option>
                                {slot.options.map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                className="iz-input"
                                type="text"
                                value={value}
                                placeholder={slot.type === "date" ? "YYYY-MM-DD" : undefined}
                                onChange={(e) => onReportSlot(key, e.target.value)}
                              />
                            )}
                          </label>
                        );
                      })}
                      <div className="iz-caseform__row">
                        <button type="submit" className="iz-btn iz-btn--primary" style={{ padding: "3px 12px", fontSize: 12.5 }}>
                          Submit group {group.id}
                        </button>
                        {reportFeedback[`${report.reportId}:${group.id}`] !== undefined && (
                          <p
                            className={`iz-caseform__feedback ${
                              reportFeedback[`${report.reportId}:${group.id}`]!.kind === "ok"
                                ? "iz-caseform__feedback--ok"
                                : "iz-caseform__feedback--bad"
                            }`}
                            role="status"
                            style={{ margin: 0 }}
                          >
                            {reportFeedback[`${report.reportId}:${group.id}`]!.text}
                          </p>
                        )}
                      </div>
                    </form>
                  ))
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="iz-casefile__section">
        <p className="iz-casefile__label">Confirmed findings ({solved.length})</p>
        {solved.length === 0 ? (
          <p style={{ margin: 0, color: "var(--iz-faint)", fontSize: 12.5 }}>
            None yet.
          </p>
        ) : (
          <ul className="iz-casefile__list">
            {solved.map(([id, solve]) => (
              <li key={id} className="iz-casefile__solved">
                <span>
                  {knownGateTitles.has(id) && <span className="iz-casefile__solved-title">{knownGateTitles.get(id)} </span>}
                  <span>{id}</span>
                </span>
                <span>{solve.at.slice(11, 16)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {attempted.length > 0 && (
        <div className="iz-casefile__section">
          <p className="iz-casefile__label">Attempted, still open</p>
          <ul className="iz-casefile__list">
            {attempted.map((id) => (
              <li key={id}>
                <span>{knownGateTitles.get(id) ?? id}</span>
                <span>{state.attempts[id]?.length ?? 0} tries</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="iz-casefile__section">
        <p className="iz-casefile__label">Hints used</p>
        {Object.keys(state.hintsUsed).length === 0 ? (
          <p style={{ margin: 0, color: "var(--iz-faint)", fontSize: 12.5 }}>None.</p>
        ) : (
          <ul className="iz-casefile__list">
            {Object.entries(state.hintsUsed).map(([gateId, tier]) => (
              <li key={gateId}>
                <span>{knownGateTitles.get(gateId) ?? gateId}</span>
                <span>tier {tier}</span>
              </li>
            ))}
          </ul>
        )}
      </div>


      <div className="iz-casefile__section" style={{ marginTop: "auto" }}>
        <button type="button" className="iz-btn iz-btn--quiet" onClick={onClose} aria-label="Close case file panel">
          Close panel
        </button>
      </div>
    </aside>
  );
}

function OpenGateCard({ gate, answer, onAnswer, onSubmit, feedback, hints, usedTier, onRequestHint }: {
  gate: OpenGate;
  answer: string;
  onAnswer: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  feedback: Feedback | undefined;
  hints: HintView[];
  usedTier: number;
  onRequestHint: (tier: 1 | 2 | 3) => void;
}): ReactNode {
  const nextTier = (usedTier + 1) as 1 | 2 | 3;
  const nextCost = gate.hints.find((h) => h.tier === nextTier)?.cost;
  const canRequest = usedTier < 3 && (gate.hints.length === 0 || nextCost !== undefined);
  // How a question closes, as a short icon chip; the full sentence is its accessible name.
  const how: Record<OpenGate["kind"], { short: string; long: string; icon: ReactNode }> = {
    answer: { short: "answer", long: "Type the answer when you have it.", icon: <path d="M2 5h12v6H2z M4.5 8h1 M7.5 8h1 M10.5 8h1" /> },
    evidenceSet: {
      short: "bag + link",
      long: "Opens by itself once the right evidence is bagged, and linked on the board when the question asks for a link.",
      icon: <path d="M3 4h10l-1 9H4z M5.5 4V2.5h5V4 M5 7.5h6" />,
    },
    report: { short: "file report", long: "Opens when you file the report below.", icon: <path d="M4 2h6l3 3v9H4z M6 8h5 M6 11h5" /> },
    terminal: {
      short: gate.host ?? "terminal",
      long: gate.host !== undefined ? `Opens when you read the right file on ${gate.host}.` : "Opens when you read the right file on a node.",
      icon: <path d="M2 3h12v10H2z M4.5 6.5l2 1.5-2 1.5 M8 10h3.5" />,
    },
  };
  return (
    <div className={`iz-gatecard iz-gatecard--${gate.kind}`}>
      <p className="iz-gatecard__title">{gate.title}</p>
      <p className="iz-gatecard__id">{gate.gateId}</p>
      {gate.prompt !== undefined && <p className="iz-gatecard__prompt">{gate.prompt}</p>}
      <p className="iz-gatecard__how" aria-label={how[gate.kind].long} title={how[gate.kind].long}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          {how[gate.kind].icon}
        </svg>
        <span aria-hidden="true">{how[gate.kind].short}</span>
      </p>
      {gate.kind === "answer" && (
        <form className="iz-caseform" onSubmit={onSubmit} aria-label={`Answer gate ${gate.title}`}>
          <div className="iz-caseform__row">
            <input
              className="iz-input"
              value={answer}
              onChange={(e) => onAnswer(e.target.value)}
              placeholder="your answer"
              aria-label={`Answer for ${gate.title}`}
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className="iz-btn" style={{ padding: "4px 12px", fontSize: 12.5 }}>
              Answer
            </button>
          </div>
        </form>
      )}
      {feedback !== undefined && (
        <p className={`iz-caseform__feedback ${feedback.kind === "ok" ? "iz-caseform__feedback--ok" : "iz-caseform__feedback--bad"}`} role="status">
          {feedback.text}
        </p>
      )}
      {canRequest && (
        <div className="iz-gatecard__hintrow">
          <button
            type="button"
            className="iz-btn iz-btn--quiet iz-hintbtn"
            aria-label={`Request hint (tier ${nextTier})`}
            title={nextCost !== undefined ? `Hint ${nextTier} of 3 costs ${nextCost} points` : `Hint ${nextTier} of 3`}
            onClick={() => onRequestHint(nextTier)}
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
              <path d="M8 1.8a4.2 4.2 0 0 0-2.4 7.6V11h4.8V9.4A4.2 4.2 0 0 0 8 1.8Z M6 13.5h4" />
            </svg>
            <span aria-hidden="true">hint {nextTier}</span>
          </button>
          {nextCost !== undefined && <span className="iz-gatecard__cost">−{nextCost}</span>}
        </div>
      )}
      {hints.map((hint) => (
        <p key={hint.tier} className="iz-caseform__hint">
          {hint.text}
          <span className="iz-caseform__hintcost">
            tier {hint.tier} · −{hint.cost} points
          </span>
        </p>
      ))}
    </div>
  );
}

/** Bagged evidence, by exhibit number: the locker every teammate shares. */
function EvidenceLocker({ items }: { items: Exhibit[] }): ReactNode {
  return (
    <div className="iz-casefile__section">
      <p className="iz-casefile__label">Evidence locker ({items.length})</p>
      {items.length === 0 ? (
        <p style={{ margin: 0, color: "var(--iz-faint)", fontSize: 12.5 }}>
          Empty. Bag pages, mail and files you find.
        </p>
      ) : (
        <ol className="iz-locker" aria-label="Evidence locker">
          {items.map((item) => (
            <ExhibitRow key={item.evidenceId} item={item} />
          ))}
        </ol>
      )}
    </div>
  );
}

function ExhibitRow({ item }: { item: Exhibit }): ReactNode {
  const title = useArtifactTitle(item.host, item.path, item.artifactId);
  return (
    <li className="iz-locker__item">
      <span className="iz-locker__tag">{item.label}</span>
      <span className="iz-locker__what">{title ?? item.artifactId}</span>
      <span className="iz-locker__where">
        {item.service} · {item.host}
        {item.path} · bagged {item.collectedAt.slice(11, 16)}
      </span>
    </li>
  );
}
