import type { TimelineEvent } from "@memoria/core";

// Fictional entries from a complete station log. Every reading is at midnight UTC.
const entries: [number, string, string][] = [
  [1840, "First soundings", "A lead line traces the channel through the outer shoals."],
  [1846, "Granite benchmark", "The survey crew cuts a datum mark above the high tide line."],
  [1852, "North inlet mapped", "Two boats chart the narrow passage behind Gull Rock."],
  [1858, "Winter tide table", "The harbor office prints its first seasonal predictions."],
  [1864, "Sandbar migration", "The western bar has shifted thirty yards toward the pier."],
  [1870, "A second gauge", "A sheltered gauge records the inner basin."],
  [1876, "New lantern room", "The upper gallery opens above the keeper’s quarters."],
  [1880, "Storm glass installed", "The keepers begin comparing pressure with swell height."],
  [1882, "Fog bell tested", "The bell carries three miles across the sound."],
  [1886, "Last winter watch", "The station closes after the final set of readings."],
  [1950, "Station reopens", "A new crew recovers the original granite benchmark."],
  [1954, "Channel survey", "The launch completes six transects across the channel."],
  [1954, "New rain gauge", "A copper collector joins the instruments in the yard."],
  [1954, "First salinity sample", "The laboratory takes a surface sample at the jetty."],
  [1958, "Radio link", "Readings now reach the mainland by shortwave."],
  [1964, "Aerial survey", "Photographs reveal the changing shape of the marsh."],
  [1970, "Buoy network", "Three weather buoys extend the station offshore."],
  [1976, "Eelgrass beds", "Divers map the sheltered beds along the south shore."],
  [1982, "Digital tide recorder", "An electronic sensor replaces the paper drum."],
  [1988, "New breakwater", "The team begins monitoring waves behind the stone wall."],
  [1994, "First satellite fix", "The survey ties the old benchmark to satellite coordinates."],
  [2000, "Harbor atlas", "The station publishes an atlas of the changing coast."],
  [2006, "Shoreline cameras", "Fixed cameras record the beach at low tide."],
  [2012, "Acoustic survey", "An underwater recorder follows the spring migration."],
  [2018, "Reef restoration", "The crew measures flow around the new oyster reef."],
  [2024, "Open archive", "The station releases its digitized observation books."],
];
export const station = { datasetId: "station", version: "1" };
const landmarks = new Set([
  "First soundings",
  "Last winter watch",
  "Channel survey",
  "Open archive",
]);
export const observations: TimelineEvent[] = entries.map(([year, title, summary], i) => ({
  id: String(i),
  title,
  summary,
  scores: landmarks.has(title)
    ? {
        eventId: String(i),
        importance: 5,
        provenance: {
          datasetId: station.datasetId,
          datasetVersion: station.version,
          engine: "editorial",
          engineVersion: "1",
          rubricVersion: "landmarks-v1",
        },
      }
    : undefined,
  time: { start: year + "-01-01T00:00:00Z" },
}));
