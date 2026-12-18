import * as v from "valibot";
import type { ValidateDataset, TimelineEvent, ValidationIssue } from "./events.js";
import { dateSchema, extent, normalizeRange, normalizeEventTime } from "./temporal.js";

const text = v.pipe(
  v.string(),
  v.nonEmpty(),
  v.check((s) => s.trim().length > 0),
);
const envelope = v.object({
  datasetId: text,
  version: text,
  context: v.optional(v.object({ title: text, description: v.optional(v.string()) })),
  bounds: v.optional(v.object({ start: text, end: text })),
  events: v.array(v.unknown()),
});
const strings = v.optional(v.array(text));
const row = v.object({
  id: text,
  title: text,
  time: v.strictObject({ start: dateSchema, end: v.optional(dateSchema) }),
  summary: v.optional(v.string()),
  significance: v.optional(v.string()),
  categories: strings,
  tags: strings,
  entities: strings,
  metadata: v.optional(v.record(v.string(), v.unknown())),
  citations: v.optional(
    v.array(
      v.object({ url: v.pipe(text, v.url(), v.regex(/^https?:\/\//i)), title: v.optional(text) }),
    ),
  ),
  observations: v.optional(
    v.array(
      v.object({
        source: text,
        metric: text,
        value: v.pipe(v.number(), v.finite()),
        observedAt: v.pipe(
          text,
          v.check((value) => {
            try {
              extent(value);
              return true;
            } catch {
              return false;
            }
          }, "Invalid observation time"),
        ),
      }),
    ),
  ),
  scores: v.optional(v.unknown()),
});

const importance = v.picklist([1, 2, 3, 4, 5]);
const signal = v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(1)));
const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const ratings = v.object({
  eventId: text,
  provenance: v.object({
    engine: text,
    engineVersion: text,
    rubricVersion: text,
    modelVersion: v.optional(text),
    datasetId: text,
    datasetVersion: text,
    contextId: v.optional(text),
  }),
  importance: v.optional(importance),
  relevance: signal,
  influence: signal,
  statistical: signal,
  override: v.optional(v.object({ importance, rationale: text })),
  evidence: v.optional(
    v.pipe(
      v.object({
        examined: count,
        confirmed: count,
        stoppedBy: v.picklist(["saturation", "budget", "exhausted"]),
      }),
      v.check((e) => e.confirmed <= e.examined),
    ),
  ),
});

function path(issue: v.BaseIssue<unknown>) {
  return issue.path?.map((p) => (typeof p.key === "number" ? p.key : String(p.key))) ?? [];
}

export const validateDataset: ValidateDataset = (input) => validateWithTimes(input);

export function validateWithTimes(
  input: unknown,
  times?: Map<string, ReturnType<typeof normalizeEventTime>>,
): ReturnType<ValidateDataset> {
  const issues: ValidationIssue[] = [];
  const result = v.safeParse(envelope, input);
  if (!result.success)
    return {
      dataset: null,
      issues: result.issues.map((i) => ({
        code: "invalid-dataset",
        message: i.message,
        path: path(i),
      })),
    };
  if (result.output.bounds) {
    try {
      normalizeRange(result.output.bounds);
    } catch (error) {
      return {
        dataset: null,
        issues: [{ code: "invalid-dataset", path: ["bounds"], message: String(error) }],
      };
    }
  }
  const events: TimelineEvent[] = [];
  const seen = new Set<string>();
  for (const [index, item] of result.output.events.entries()) {
    const prefix = ["events", index];
    const parsed = v.safeParse(row, item);
    if (!parsed.success) {
      for (const i of parsed.issues) {
        const keys = path(i);
        issues.push({
          code: keys[0] === "time" ? "invalid-time" : "invalid-event",
          path: [...prefix, ...keys],
          message: i.message,
        });
      }
      continue;
    }
    const { scores, ...event } = parsed.output;
    let normalized;
    try {
      normalized = normalizeEventTime(event.time);
    } catch (error) {
      let field = "end";
      try {
        extent(event.time.start);
      } catch {
        field = "start";
      }
      issues.push({
        code: "invalid-time",
        path: [...prefix, "time", field],
        message: String(error),
      });
      continue;
    }
    if (seen.has(event.id)) {
      issues.push({
        code: "duplicate-id",
        path: [...prefix, "id"],
        message: "Event ID already used",
      });
      continue;
    }
    seen.add(event.id);
    times?.set(event.id, normalized);
    if (scores !== undefined) {
      const checked = v.safeParse(ratings, scores);
      if (checked.success) {
        const { eventId, provenance } = checked.output;
        if (
          eventId === event.id &&
          provenance.datasetId === result.output.datasetId &&
          provenance.datasetVersion === result.output.version
        ) {
          events.push({ ...event, scores: checked.output });
          continue;
        }
        issues.push({
          code: "invalid-score",
          path: [...prefix, "scores"],
          message: "Scores belong to another event or snapshot",
        });
      } else {
        for (const i of checked.issues)
          issues.push({
            code: "invalid-score",
            path: [...prefix, "scores", ...path(i)],
            message: i.message,
          });
      }
    }
    events.push(event);
  }
  return { dataset: { ...result.output, events }, issues };
}
