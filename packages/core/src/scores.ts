import type { EventId } from "./events.js";

export type Importance = 1 | 2 | 3 | 4 | 5;
export type Signal = "importance" | "relevance" | "influence" | "statistical";
export type RankingWeights = Readonly<Partial<Record<Signal, number>>>;

export interface ScoreProvenance {
  readonly engine: string;
  readonly engineVersion: string;
  readonly rubricVersion: string;
  readonly modelVersion?: string;
  readonly datasetId: string;
  readonly datasetVersion: string;
  readonly contextId?: string;
}

/** Absent signals are unknown. Relevance, influence and statistical signals use [0,1]. */
export interface EventScores {
  readonly eventId: EventId;
  readonly provenance: ScoreProvenance;
  readonly importance?: Importance;
  readonly relevance?: number;
  readonly influence?: number;
  readonly statistical?: number;
  readonly evidence?: {
    readonly examined: number;
    readonly confirmed: number;
    readonly stoppedBy: "saturation" | "budget" | "exhausted";
  };
  readonly override?: { readonly importance: Importance; readonly rationale: string };
}

export interface ScoreExplanation {
  readonly scores: EventScores;
  readonly weights: RankingWeights;
  readonly contributions: Readonly<Partial<Record<Signal, number>>>;
}
