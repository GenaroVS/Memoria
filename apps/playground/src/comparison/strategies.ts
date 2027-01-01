import { progressive } from "../../../verification/src/progressive";
export const strategies = [
  {
    name: "Progressive",
    color: "#99521d",
    policy: { version: "progressive-2", order: progressive },
    description:
      "Starts with the strongest event. Each new choice balances priority and distance from the nearest revealed start.",
  },
  {
    name: "Prominence",
    color: "#785297",
    policy: { version: "prominence-2" },
    description:
      "Reveals candidates farthest from a higher-priority neighbor first. Equal scores use a fixed, dispersed tie order.",
  },
] as const;
