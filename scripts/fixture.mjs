export const wheat = {
  event: "Canadian wheat harvest falls",
  origin: "CA",
  duration: 90,
  affected: ["JP", "US"],
  links: [
    {
      from: "CA",
      to: "JP",
      reason:
        "Japanese mills could seek replacement wheat if Canadian supplies tighten.",
    },
    {
      from: "CA",
      to: "US",
      reason: "Nearby suppliers could face more requests for wheat.",
    },
  ],
  assumptions: ["Milling demand stays steady."],
  uncertainty: "Can buyers draw on grain inventories?",
  stages: [
    {
      title: "Harvest loss",
      place: "CA",
      impact: "A smaller crop could limit wheat available for export.",
    },
    {
      title: "Supply pressure",
      place: "JP",
      impact: "Mills could compete for similar grades.",
    },
    {
      title: "Substitution",
      place: "US",
      impact: "Buyers might seek alternative suppliers.",
    },
  ],
  interventions: [
    {
      action: "Release stored grain",
      effect:
        "If authorities release stored grain, mills could keep operating because stored wheat reaches buyers while new supplies are scarce.",
    },
  ],
};

export const canada = {
  ...wheat,
  duration: 45,
  affected: ["US", "CN", "MX"],
  links: [
    wheat.links[1],
    {
      from: "CA",
      to: "CN",
      reason: "Millers could seek alternate wheat suppliers.",
    },
    { from: "CA", to: "MX", reason: "Buyers might need replacement grain." },
  ],
  stages: [
    wheat.stages[0],
    { ...wheat.stages[1], place: "US" },
    { ...wheat.stages[2], place: "MX" },
  ],
};
export const taiwan = {
  event: "Taiwan pauses semiconductor exports",
  origin: "TW",
  duration: 60,
  affected: ["US", "CN", "JP"],
  links: [
    {
      from: "TW",
      to: "US",
      reason: "Electronics makers could face delayed chip orders.",
    },
    {
      from: "TW",
      to: "CN",
      reason: "Assembly plants might have fewer components.",
    },
    {
      from: "TW",
      to: "JP",
      reason: "Vehicle makers could reschedule assembly.",
    },
  ],
  stages: [
    {
      place: "TW",
      title: "Export pause",
      impact: "Chip orders could accumulate at suppliers.",
    },
    {
      place: "US",
      title: "Component gaps",
      impact: "Manufacturers could exhaust chip inventories.",
    },
    {
      place: "JP",
      title: "Assembly changes",
      impact: "Plants may prioritize products with available parts.",
    },
  ],
  assumptions: ["Domestic production continues."],
  uncertainty: "How much inventory is available?",
  interventions: [
    {
      action: "Reallocate chips",
      effect:
        "If manufacturers reallocate chips, priority models could stay in production because parts move from lower-priority orders.",
    },
  ],
};
export const reserves =
  "How would the selected country cope if it had extra reserves?";
export const cars = "What happens to car manufacturers in Germany?";
export const reserveAnswer =
  "American mills could draw on extra wheat reserves to bridge the shortfall, until suitable grades run low.";
export const carAnswer =
  "German car manufacturers might prioritize models with available chips while waiting for qualified replacements.";
export const compactCanada = {
  event: canada.event,
  steps: [
    canada.stages[0],
    {
      ...canada.stages[1],
      impact:
        "American mills might compete for wheat to replace missing Canadian supplies.",
    },
    canada.stages[2],
  ],
  assumption: canada.assumptions[0],
  uncertainty: canada.uncertainty,
  ...canada.interventions[0],
};
export const buildWheat = {
  ...compactCanada,
  action: "Build temporary wheat reserves",
  effect:
    "If agencies build temporary wheat reserves, mills could face higher prices because purchases for storage compete with current demand.",
};
export const baselineHarm =
  "Higher food inflation and tighter feed supplies in import-dependent markets.";
