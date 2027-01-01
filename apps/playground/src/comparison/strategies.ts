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
    policy: { version: "prominence-3" },
    description:
      "Only a neighbor ahead by at least the selected priority gap can suppress an event. Set the gap to zero to compare the original prominence rule, including its tie handling.",
  },
] as const;
