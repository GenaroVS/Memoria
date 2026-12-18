import type {
  Cancellation,
  EventDataset,
  EventScores,
  Importance,
  ScoreExplanation,
  TimelineContext,
  TimelineEvent,
} from "@memoria/core";

export type DependencyStrength = "minor" | "material" | "strong" | "essential";

export type DependencyJudgment =
  | { readonly status: "insufficient-evidence" }
  | {
      readonly status: "assessed";
      readonly strength: DependencyStrength | "none";
      readonly confidence: number;
    };

export type EventJudgment =
  | { readonly status: "insufficient-evidence" }
  | { readonly status: "assessed"; readonly importance: Importance; readonly relevance: number };

/** Boundary for Jev adapters. Candidate selection and budgets belong to the scorer. */
export interface Classifier {
  assess(
    event: TimelineEvent,
    context: TimelineContext,
    signal?: Cancellation,
  ): Promise<EventJudgment>;
  assessDependency(
    pair: { readonly earlier: TimelineEvent; readonly dependent: TimelineEvent },
    context: TimelineContext,
    signal?: Cancellation,
  ): Promise<DependencyJudgment>;
}

export type ScoringOptions =
  | { readonly strategy: "external" | "deterministic" }
  | {
      readonly strategy: "full" | "selective";
      readonly classifier: Classifier;
      readonly context: TimelineContext;
      readonly maxCandidatesPerEvent?: number;
      readonly strengthWeights?: Readonly<Partial<Record<DependencyStrength, number>>>;
    };

export interface Scorer {
  score(
    dataset: EventDataset,
    options: ScoringOptions,
    signal?: Cancellation,
  ): Promise<readonly EventScores[]>;
}
export type ExplainScore = (
  scores: EventScores,
  weights: ScoreExplanation["weights"],
) => ScoreExplanation;
