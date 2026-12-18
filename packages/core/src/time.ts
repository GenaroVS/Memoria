/** ISO calendar year, year-month, date, or timestamp with an explicit offset.
 * Signed expanded years use astronomical numbering (0000 = 1 BCE).
 * The written digits determine precision. Calendar dates never shift zones.
 */
export type TimeValue = string;

export type EventDate =
  | TimeValue
  | {
      readonly earliest?: never;
      readonly latest?: never;
      readonly value: TimeValue;
      readonly precision?: "century" | "millennium" | "million-years" | "billion-years";
      readonly approximate?: boolean;
      readonly timeZone?: string;
    }
  | { readonly earliest: TimeValue; readonly latest: TimeValue; readonly value?: never };

export interface Point {
  readonly start: EventDate;
  readonly end?: never;
}

export interface Duration {
  readonly start: EventDate;
  readonly end: EventDate;
}

export type EventTime = Point | Duration;

/** Half-open interval [start, end). Include intersecting spans even when their start is offscreen. */
export interface TimeRange {
  readonly start: TimeValue;
  readonly end: TimeValue;
}
