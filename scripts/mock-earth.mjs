// Recorded responses exclusively for local demonstration and browser tests.
// This entry point never loads credentials or contacts a provider.
import { createServer } from "../server.mjs";
import { runtime } from "../reasoning.mjs";
const network = [
  "Dakar",
  "Lagos",
  "Kinshasa",
  "Nairobi",
  "Addis Ababa",
  "Cairo",
];
const africa = { op: "camera", place: "Africa", zoom: 1.35 };
export const examples = [
  [
    "Unite Africa",
    "Imagine a federation of African states. A shared parliament could handle cross-border issues while regional governments keep local powers. The first decision would be how to balance representation between large and small states.",
    [
      {
        op: "put",
        id: "union",
        kind: "area",
        label: "African federation",
        places: ["Africa"],
        color: "ice",
      },
      africa,
    ],
  ],
  [
    "What would its capital be?",
    "Addis Ababa offers diplomatic continuity. Lagos has commercial reach and a coastal location. Nairobi could bring East African institutions closer to the center. A rotating seat could spread influence, though it would complicate administration.",
    [
      {
        op: "put",
        id: "capital",
        kind: "marker",
        places: ["Addis Ababa", "Lagos", "Nairobi"],
        label: "Possible capitals",
        color: "white",
      },
      africa,
    ],
  ],
  [
    "Choose Lagos",
    "Lagos is now the hypothetical capital. A federal district could house the legislature while other cities host the courts and central bank.",
    [
      {
        op: "put",
        id: "capital",
        kind: "marker",
        places: ["Lagos"],
        label: "Capital",
        color: "gold",
      },
    ],
  ],
  [
    "Connect several cities by high-speed rail",
    "A possible network runs from Dakar through Lagos, Kinshasa, Nairobi and Addis Ababa to Cairo. The line shows the cities to connect. Engineers would need to investigate terrain and rights of way before choosing a route.",
    [
      {
        op: "put",
        id: "transport",
        kind: "path",
        places: network,
        label: "High-speed rail",
        color: "white",
      },
    ],
  ],
  [
    "How much would it cost?",
    "A defensible price would need a surveyed route, track length and local construction rates. Tunnels, bridges and land acquisition could dominate some sections. I’d price each segment separately, then add stations, trains and maintenance.",
  ],
  [
    "Replace only the rail with free flights",
    "The same cities are linked by fare-free flights. Passengers would pay no fare, but a public subsidy would still have to cover fuel, crews, aircraft and airport charges.",
    [
      {
        op: "put",
        id: "transport",
        kind: "flow",
        places: network,
        label: "Fare-free flights",
        color: "ice",
      },
    ],
  ],
  [
    "How would Europe react?",
    "European airlines might seek partnerships with the federation’s carriers. Governments could press for reciprocal access to aviation markets. Reactions would likely vary with each country’s trade ties and the subsidy rules.",
    [{ op: "camera", place: "Europe", zoom: 1.09 }],
  ],
  ["Undo", "Restored the last visual edit.", [{ op: "undo" }]],
  [
    "Remove the transport links",
    "The capital and federation remain visible.",
    [{ op: "remove", id: "transport" }],
  ],
  [
    "Restore the transport links",
    "The transport layer is back.",
    [{ op: "restore", id: "transport" }],
  ],
  [
    "Why does bread rise?",
    "Yeast consumes sugars and releases carbon dioxide. Gluten traps the gas in small bubbles, expanding the dough. In the oven, heat expands those bubbles further before the crumb sets.",
  ],
  [
    "What if Earth lost all sunlight?",
    "Without sunlight, photosynthesis would stop and the surface would cool. Stored heat would slow the initial cooling. The faint outlines are a map reference, not a prediction of visible light.",
    [
      {
        op: "put",
        kind: "light",
        id: "night",
        label: "Global darkness",
        places: ["Earth"],
        level: 0,
      },
      { op: "camera", place: "Earth", zoom: 1 },
    ],
  ],
  [
    "Bring back the light",
    "The global dimming layer has been removed.",
    [{ op: "remove", id: "night" }],
  ],
  [
    "Highlight Japan and label Tokyo",
    "Japan is highlighted, with Tokyo marked on the main island of Honshu.",
    [
      {
        op: "put",
        id: "islands",
        kind: "area",
        places: ["Japan"],
        label: "Japan",
        color: "violet",
      },
      {
        op: "put",
        id: "city",
        kind: "label",
        label: "Tokyo",
        places: ["Tokyo"],
      },
      { op: "camera", place: "Japan", zoom: 2.6 },
    ],
  ],
  [
    "Simulate a Suez closure for 30 days",
    "This calculation diverts one daily service via the Cape. Apply the proposal to open it.",
    [],
    { scenario: "suez", days: 30 },
  ],
];
export function mockServer(observe = () => {}, fixture = null) {
  const config = runtime(
    {
      RIPPLE_PROVIDER: "nexus",
      RIPPLE_NEXUS_KEY: "offline",
      RIPPLE_AI: "enabled",
    },
    async (_, init) => {
      const request = JSON.parse(init.body);
      const context = JSON.parse(request.messages[1].content);
      observe(context, request);
      if (fixture) {
        const data = fixture(context, request);
        if (data)
          return Response.json({
            choices: [{ message: { content: JSON.stringify(data) } }],
          });
      }
      const aliases = new Map([
        ["which cities could be the capital?", 1],
        ["how would europe react?", 6],
        ["make the whole earth dark", 11],
      ]);
      const row =
        examples[aliases.get(context.prompt.toLowerCase())] ??
        examples.find(
          ([text]) => text.toLowerCase() === context.prompt.toLowerCase(),
        );
      const [, answer, ops, simulation] = row ?? [
        null,
        "This offline mock only knows the sample conversation. Open Browse offline examples to choose a recorded reply.",
      ];
      return Response.json({
        choices: [
          { message: { content: JSON.stringify({ answer, ops, simulation }) } },
        ],
      });
    },
  );
  return createServer({
    mock: true,
    earth: config.earth,
    examples: examples.map(([q]) => q),
  });
}
if (import.meta.main)
  mockServer().listen(4184, "127.0.0.1", () =>
    console.log("RIPPLE · offline mock only · http://127.0.0.1:4184"),
  );
