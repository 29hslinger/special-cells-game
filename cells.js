"use strict";

const CELL_FACTS = [
  { id: "muscle", name: "Muscle cell", description: "Contracts and relaxes to produce movement in the body.", feature: "Its long shape and bundles of contractile proteins help it shorten with force." },
  { id: "nerve", name: "Nerve cell", description: "Carries electrical messages around the body.", feature: "Branched dendrites receive signals, and a long axon carries them to other cells.", image: "/images/cells/nerve.svg" },
  { id: "sperm", name: "Sperm cell", description: "The male reproductive cell that can join with an egg during fertilisation.", feature: "A tail helps it swim, and its head carries genetic material.", image: "/images/cells/sperm.svg" },
  { id: "root-hair", name: "Root hair cell", description: "Absorbs water and mineral ions from the soil into a plant root.", feature: "Its long hair-like extension gives it a large surface area for absorption.", image: "/images/cells/root-hair.svg" },
  { id: "red-blood", name: "Red blood cell", description: "Carries oxygen from the lungs to the rest of the body.", feature: "Its flexible, biconcave shape helps it pass through tiny blood vessels; mature human red blood cells have no nucleus.", image: "/images/cells/red-blood.svg" },
  { id: "ciliated", name: "Ciliated cell", description: "Uses tiny beating hairs to move substances along a surface, such as mucus in the airways.", feature: "Its surface is covered in moving structures called cilia." },
  { id: "white-blood", name: "White blood cell", description: "Helps defend the body against infection and disease.", feature: "Some types can change shape and engulf invading microbes." },
  { id: "egg", name: "Egg cell", description: "The female reproductive cell that can join with a sperm cell during fertilisation.", feature: "It is large and contains nutrients to support the early stages of development." },
  { id: "palisade", name: "Palisade cell", description: "Captures light for photosynthesis in a leaf.", feature: "It is packed with chloroplasts and is found near the top of many leaves.", image: "/images/cells/palisade.svg" },
  { id: "embryonic-stem", name: "Embryonic stem cells", description: "Early embryo cells that can develop into almost any type of body cell.", feature: "They are pluripotent, meaning they can become many different specialised cell types." },
  { id: "meristem", name: "Meristem cells", description: "Make new cells so a plant can grow, especially at the tips of roots and shoots.", feature: "They keep dividing and can specialise into different plant cell types." }
];

if (typeof module !== "undefined" && module.exports) {
  module.exports = CELL_FACTS;
} else {
  window.CELL_FACTS = CELL_FACTS;
}
