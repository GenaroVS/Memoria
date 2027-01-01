export const steps = [
  [100, 1],
  [65, 4.5],
  [32, 5.5],
  [16, 7],
  [9, 10],
  [5, 18],
  [3, 32],
  [0, 85],
] as const;
export const stationPolicy = {
  version: "station-v1",
  separations: steps.map(([years]) => BigInt(years) * 365n * 86400000n),
};
