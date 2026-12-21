import type { PublicJobCategory } from "@/services/publicSettings";

// Groups the Admin-managed trades for display only; the saved job category is unchanged.
export const OTHER_GROUP = "Other";

// Each group lists its trades by slug. Add new Admin trades here.
const GROUPS: Readonly<Record<string, readonly string[]>> = {
  "Construction & Civil": [
    "construction",
    "site-supervisor",
    "mason-rajmistri",
    "shuttering-carpenter",
    "bar-bender-steel-fixer",
    "concrete-worker",
    "scaffolder",
    "road-construction-worker",
    "paver-block-worker",
    "stone-cutter",
    "demolition-worker",
    "borewell-well-digger",
    "jcb-crane-operator",
  ],
  "Interior & Finishing": [
    "carpenter",
    "painter",
    "plasterer",
    "tile-marble-fitter",
    "false-ceiling-worker",
    "waterproofing-worker",
    "glass-aluminium-fitter",
    "door-window-fitter",
    "wallpaper-installer",
    "wallpaper-insataller",
  ],
  "Electrical & Installation": [
    "electrician",
    "wireman",
    "lineman-cable-puller",
    "solar-panel-insataller",
    "solar-panel-installer",
    "inverter-battery-technician",
    "generator-mechanic",
    "cctv-installer",
    "lift-technician",
  ],
  "Plumbing & Water": [
    "plumber",
    "sanitary-fitter",
    "pump-motor-mechanic",
    "ro-water-purifier-technician",
  ],
  "Appliance & Device Repair": [
    "ac-technician",
    "fridge-washing-machine-technician",
    "tv-appliance-repair",
    "mobile-repair-technician",
    "computer-laptop-technician",
  ],
  "Vehicle Repair": [
    "bike-mechanic",
    "car-mechanic",
    "truck-mechanic",
    "car-denter-painter",
    "tyre-puncture-repair",
  ],
  "Welding & Machines": [
    "welder",
    "fabricator",
    "lathe-turner",
    "machine-operator",
  ],
  "Driving & Delivery": ["driver", "delivery"],
  "Security & Housekeeping": ["security-guard", "housekeeping"],
  "Gardening & Outdoor": ["gardener", "gardening-worker", "landscaper"],
  "General Helpers": ["helper"],
};

export function workerGroupOf(slug: string): string {
  return (
    Object.keys(GROUPS).find((group) => GROUPS[group].includes(slug)) ??
    OTHER_GROUP
  );
}

/** Built-in type names, offered as suggestions in Admin Settings. */
export const DEFAULT_TYPES: readonly string[] = [
  ...Object.keys(GROUPS),
  OTHER_GROUP,
];

/** The type an Admin chose for this category, else the built-in group for its slug. */
export function categoryTypeOf(
  c: Pick<PublicJobCategory, "slug" | "type">,
): string {
  const chosen = c.type?.trim();
  if (chosen) {
    const canonical = DEFAULT_TYPES.find(
      (t) => t.toLowerCase() === chosen.toLowerCase(),
    );
    return canonical ?? chosen;
  }
  return workerGroupOf(c.slug);
}

/** Non-empty groups: built-in order first, then Admin-created types, with "Other" last. */
export function groupWorkers(list: PublicJobCategory[]) {
  const extra = list
    .map(categoryTypeOf)
    .filter((t, i, all) => !DEFAULT_TYPES.includes(t) && all.indexOf(t) === i);
  const order = [...Object.keys(GROUPS), ...extra, OTHER_GROUP];
  return order
    .map((name) => ({
      name,
      items: list.filter((c) => categoryTypeOf(c) === name),
    }))
    .filter((group) => group.items.length > 0);
}
