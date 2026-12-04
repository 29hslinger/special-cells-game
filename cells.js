"use strict";

const CELL_FACTS = [
  { id: "muscle", name: "Muscle cell", description: "Contracts and relaxes to produce movement in the body.", feature: "Its long shape and bundles of contractile proteins help it shorten with force." },
  { id: "nerve", name: "Nerve cell", description: "Carries electrical messages around the body.", feature: "Branched dendrites receive signals, and a long axon carries them to other cells." },
  { id: "sperm", name: "Sperm cell", description: "The male reproductive cell that can join with an egg during fertilisation.", feature: "A tail helps it swim, and its head carries genetic material." },
  { id: "root-hair", name: "Root hair cell", description: "Absorbs water and mineral ions from the soil into a plant root.", feature: "Its long hair-like extension gives it a large surface area for absorption." },
  { id: "red-blood", name: "Red blood cell", description: "Carries oxygen from the lungs to the rest of the body.", feature: "Its flexible, biconcave shape helps it pass through tiny blood vessels; mature human red blood cells have no nucleus." },
  { id: "ciliated", name: "Ciliated cell", description: "Uses tiny beating hairs to move substances along a surface, such as mucus in the airways.", feature: "Its surface is covered in moving structures called cilia." },
  { id: "white-blood", name: "White blood cell", description: "Helps defend the body against infection and disease.", feature: "Some types can change shape and engulf invading microbes." },
  { id: "egg", name: "Egg cell", description: "The female reproductive cell that can join with a sperm cell during fertilisation.", feature: "It is large and contains nutrients to support the early stages of development." },
  { id: "palisade", name: "Palisade cell", description: "Captures light for photosynthesis in a leaf.", feature: "It is packed with chloroplasts and is found near the top of many leaves." },
  { id: "embryonic-stem", name: "Embryonic Stem Cell", description: "An early embryo cell that can develop into many different body cell types.", feature: "It is pluripotent, meaning it can become many specialised cell types." },
  { id: "somatic-stem", name: "Somatic Stem Cell", description: "A stem cell found in body tissues that helps maintain and repair them.", feature: "It can renew itself and develop into a limited range of related body cells." },
  { id: "meristem", name: "Meristem Cell", description: "A plant stem cell that makes new cells, especially at the tips of roots and shoots.", feature: "It keeps dividing and can specialise into different plant cell types." }
];

const CELL_LINEAGES = {
  "embryonic-stem": ["nerve", "muscle", "sperm", "red-blood", "white-blood", "egg", "ciliated"],
  "somatic-stem": ["muscle", "nerve", "red-blood", "white-blood", "ciliated"],
  meristem: ["root-hair", "palisade"]
};

const CELL_ABILITIES = {
  muscle: { name: "Power Eater", mode: "passive", description: "Gain 20% more mass when eating another cell.", massGainMultiplier: 1.2 },
  nerve: { name: "Neural Dash", mode: "active", description: "Dash quickly in your current direction.", cooldownMs: 15000, durationMs: 600, dashSpeedMultiplier: 2.4 },
  sperm: { name: "Swift Swimmer", mode: "passive", description: "Move 12% faster.", speedMultiplier: 1.12 },
  "root-hair": { name: "Wide Absorption", mode: "passive", description: "Collect food from 30% farther away.", pickupRadiusMultiplier: 1.3 },
  "red-blood": { name: "Oxygen Rush", mode: "active", description: "Earn 10 extra points per food while active.", cooldownMs: 20000, durationMs: 4000, foodPointBonus: 10 },
  ciliated: { name: "Cilia Sweep", mode: "passive", description: "Collect food from a wider area while moving.", movingPickupRadiusMultiplier: 1.65 },
  "white-blood": { name: "Immune Shield", mode: "active", description: "Resist being eaten for 2 seconds.", cooldownMs: 25000, durationMs: 2000 },
  egg: { name: "Nutrient Reserve", mode: "passive", description: "Respawn with extra starting mass.", respawnMass: 1.5 },
  palisade: { name: "Photosynthesis", mode: "active", description: "Use 3 light orbs for 2 mass and 20 points.", cooldownMs: 20000, durationMs: 0, lightOrbCost: 3, massReward: 2, scoreReward: 20 }
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = { CELL_FACTS, CELL_LINEAGES, CELL_ABILITIES };
} else {
  window.CELL_FACTS = CELL_FACTS;
  window.CELL_LINEAGES = CELL_LINEAGES;
  window.CELL_ABILITIES = CELL_ABILITIES;
}
