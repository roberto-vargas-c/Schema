"use client";

import { useState } from "react";
import styles from "./landing.module.css";
import { tr } from "@/lib/i18n";

type Case = { id: string; label: string; title: string; body: string; steps: string[] };

const CASES = (): Case[] => [
  {
    id: "concept",
    label: tr("Concept design"),
    title: tr("Find the scheme before you draw it properly."),
    body: tr("Import the survey, lay trace over it and sketch options side by side. Everyone in the studio can add a line, a note or a precedent while the idea is still soft."),
    steps: [tr("Import the survey PDF and set its scale"), tr("Add a tracing sheet and sketch in pencil"), tr("Overlay option A on option B to compare"), tr("Clip precedents next to the sketch")],
  },
  {
    id: "review",
    label: tr("Design review"),
    title: tr("Pin up, mark up, decide, and keep the record."),
    body: tr("Put the sheets up on a crit wall, redline them with revision clouds, and stamp each one. The decision log writes itself, with who said what and when."),
    steps: [tr("Pin the sheets up on a crit wall"), tr("Redline with clouds, red pen and comments"), tr("Stamp Approved, Revise or Question"), tr("Present frame by frame to everyone")],
  },
  {
    id: "workshop",
    label: tr("Client workshop"),
    title: tr("Turn a room full of opinions into a brief."),
    body: tr("Collect ideas on sticky notes, keep them private until the reveal, vote on what matters, and let AI assist group the notes into themes you can build on."),
    steps: [tr("Gather notes in private mode, then reveal"), tr("Run a timed vote"), tr("Group notes by theme with AI assist"), tr("Turn the program into a bubble diagram")],
  },
  {
    id: "teaching",
    label: tr("Studio teaching"),
    title: tr("One board for the whole studio group."),
    body: tr("Students pin up their work, tutors follow along or bring everyone to their view, and every crit is saved as a version you can go back to."),
    steps: [tr("One frame per student, in reading order"), tr("Bring everyone to your view"), tr("Leave comments on the drawings"), tr("Name a version after each crit")],
  },
];

/** Tabs that switch between the studio's typical boards. */
export function UseCases() {
  const [active, setActive] = useState(CASES()[0].id);
  const current = CASES().find((c) => c.id === active) ?? CASES()[0];
  return (
    <div>
      <div className={styles.tabs} role="tablist" aria-label={tr("Use cases")}>
        {CASES().map((c) => (
          <button
            key={c.id}
            id={`uc-tab-${c.id}`}
            role="tab"
            type="button"
            aria-selected={c.id === active}
            aria-controls={`uc-panel-${c.id}`}
            className={styles.tab}
            onClick={() => setActive(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className={styles.casePanel} role="tabpanel" id={`uc-panel-${current.id}`} aria-labelledby={`uc-tab-${current.id}`}>
        <div>
          <h3 className={styles.caseTitle}>{current.title}</h3>
          <p className={styles.body}>{current.body}</p>
        </div>
        <ul className={styles.caseSteps}>
          {current.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
