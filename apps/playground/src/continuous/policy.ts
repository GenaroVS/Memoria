// Retained only to decode saved v1 camera positions.
export const stationPolicy = {
  version: "station-v1",
  separations: [100, 65, 32, 16, 9, 5, 3, 0].map((years) => BigInt(years) * 365n * 86400000n),
};
