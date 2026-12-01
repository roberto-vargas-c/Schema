"use client";

import { useState } from "react";
import styles from "./landing.module.css";

type Case = { id: string; label: string; title: string; body: string; steps: string[] };

const CASES: Case[] = [
  {
    id: "concept",
    label: "Concept design",
    title: "Find the scheme before you draw it properly.",
    body: "Import the survey, lay trace over it and sketch options side by side. Everyone in the studio can add a line, a note or a precedent while the idea is still soft.",
    steps: ["Import the survey PDF and set its scale", "Add a tracing sheet and sketch in pencil", "Overlay option A on option B to compare", "Clip precedents next to the sketch"],
  },
  {
    id: "review",
    label: "Design review",
    title: "Pin up, mark up, decide, and keep the record.",
    body: "Put the sheets up on a crit wall, redline them with revision clouds, and stamp each one. The decision log writes itself, with who said what and when.",
    steps: ["Pin the sheets up on a crit wall", "Redline with clouds, red pen and comments", "Stamp Approved, Revise or Question", "Present frame by frame to everyone"],
  },
  {
    id: "workshop",
    label: "Client workshop",
    title: "Turn a room full of opinions into a brief.",
    body: "Collect ideas on sticky notes, keep them private until the reveal, vote on what matters, and let AI assist group the notes into themes you can build on.",
    steps: ["Gather notes in private mode, then reveal", "Run a timed vote", "Group notes by theme with AI assist", "Turn the brief into a bubble diagram"],
  },
  {
    id: "teaching",
    label: "Studio teaching",
    title: "One board for the whole studio group.",
    body: "Students pin up their work, tutors follow along or bring everyone to their view, and every crit is saved as a version you can go back to.",
    steps: ["One frame per student, in reading order", "Bring everyone to your view", "Leave comments on the drawings", "Name a version after each crit"],
  },
];

/** Tabs that switch between the studio's typical boards. */
export function UseCases() {
  const [active, setActive] = useState(CASES[0].id);
  const current = CASES.find((c) => c.id === active) ?? CASES[0];
  return (
    <div>
      <div className={styles.tabs} role="tablist" aria-label="Use cases">
        {CASES.map((c) => (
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
        <ol className={styles.caseSteps}>
          {current.steps.map((s, i) => (
            <li key={s}><span>{String(i + 1).padStart(2, "0")}</span>{s}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
