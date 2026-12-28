import type { ReactNode, Ref } from "react";
import type {
  EventDateCaptions,
  EventSummary,
  TimelinePayload,
  TimelineController,
  RankingWeights,
} from "@memoria/core";

export interface TimelineSettings {
  readonly orientation?: "auto" | "vertical" | "horizontal";
  readonly verticalPlacement?: "left" | "right" | "both";
  readonly spacing?: "adaptive" | "proportional";
  readonly timeZone?: string;
  readonly theme?: "system" | "light" | "dark";
  readonly style?: {
    readonly accentColor?: string;
    readonly eventGap?: number;
    readonly labelSize?: number;
  };
  readonly controls?: Readonly<
    Partial<Record<"overview" | "search" | "filters" | "navigation", boolean>>
  >;
  readonly animation?: boolean;
  readonly prefetch?: boolean;
  readonly scoring?: { readonly weights?: RankingWeights };
  readonly debug?: { readonly scoring?: boolean };
}

export interface MemoriaProps {
  readonly payload: TimelinePayload;
  readonly settings?: TimelineSettings;
  readonly renderEvent?: (
    event: EventSummary,
    detail: "compact" | "expanded",
    dates: EventDateCaptions,
  ) => ReactNode;
  readonly ref?: Ref<TimelineController>;
}
export { Memoria } from "./memoria.js";
