export interface GuideStep {
  step: number;
  title: string;
  subtitle: string;
  goal: string;
  summary: string;
  setupAlg: string;
  demoAlg: string;
  tips: string[];
  keyAlgorithm?: { name: string; alg: string; note: string };
}

export const BEGINNER_GUIDE_STEPS: GuideStep[] = [
  {
    step: 1,
    title: 'Notation & Cube Anatomy',
    subtitle: 'Understand the 6 faces and piece types',
    goal: 'Learn how to read R, U, F, L, D, B moves fluently.',
    summary:
      'A 3x3 cube has 6 fixed centers (they never move relative to each other), 12 edges (2 stickers), and 8 corners (3 stickers). Each letter turns that face 90° clockwise looking straight at it. An apostrophe (\') means counter-clockwise, and 2 means a half-turn (180°).',
    setupAlg: '',
    demoAlg: "R U R' U'",
    tips: [
      'Hold Yellow on Top (U), White on Bottom (D), Green in Front (F), and Red on the Right (R).',
      "Clockwise on R turns the right side upward; R' pulls it downward.",
      'Practice the 4-move Sexy Move (R U R\' U\') — repeating it 6 times always returns to solved.',
    ],
    keyAlgorithm: {
      name: 'The Sexy Move',
      alg: "R U R' U'",
      note: 'Foundation trigger used across Beginner, F2L, OLL, and PLL.',
    },
  },
  {
    step: 2,
    title: 'The White Cross',
    subtitle: 'Build a matched plus sign on the bottom',
    goal: 'Place all 4 white edges on D matching Green, Red, Blue, and Orange centers.',
    summary:
      'Start by bringing all four white edge stickers up around the Yellow center (the Daisy), align each edge\'s side color with its matching center, and spin that face 180° (F2, R2, B2, L2) to drop it cleanly into the White cross.',
    setupAlg: "F' R' D' B' U L2 F2 U' R2 D",
    demoAlg: "F2 R2 B2 L2",
    tips: [
      'Never ignore the side colors! A white edge is only solved when both stickers match their centers.',
      'Once comfortable with the Daisy, skip straight to placing edges directly onto the White bottom.',
      'An efficient cross takes 8 moves or fewer.',
    ],
  },
  {
    step: 3,
    title: 'First Layer Corners',
    subtitle: 'Complete the entire white bottom face',
    goal: 'Insert all 4 white corners into the bottom layer without breaking the cross.',
    summary:
      'Find a corner containing a white sticker in the top layer and rotate U until it sits directly above its matching home slot (between its two side center colors). Then repeat R U R\' U\' until it drops snugly into the slot with white facing down.',
    setupAlg: "R U R' U' R U R' U'",
    demoAlg: "R U R' U'",
    tips: [
      'If a white corner is facing right, a single Sexy Move (R U R\' U\') inserts it immediately.',
      'If white faces up, it takes 3 Sexy Moves — or hold the slot on your right and execute R U2 R\' U\' R U R\'.',
      'If a corner is stuck in the bottom wrong way, do R U R\' U\' once to pop it out into the top layer.',
    ],
    keyAlgorithm: {
      name: 'Right Corner Insert',
      alg: "R U R' U'",
      note: 'Repeat 1, 3, or 5 times until the corner locks in white-down.',
    },
  },
  {
    step: 4,
    title: 'Middle Layer Edges',
    subtitle: 'Finish the First Two Layers (F2L)',
    goal: 'Place all 4 non-yellow edges into the middle ring.',
    summary:
      'Find a top-layer edge with NO yellow sticker. Match its front sticker to its center to form an upside-down T. Look whether it belongs on the right or left slot, move it AWAY from that slot, perform the matching trigger, rotate, and insert the corner pair back down.',
    setupAlg: "U R U' R' U' F' U F",
    demoAlg: "U' F' U F U R U' R'",
    tips: [
      'Notice the symmetry: pushing RIGHT uses U + Sexy + rotate + Left insert.',
      'If a non-yellow edge is stuck backward in the middle layer, insert any yellow edge into its spot to pop it out.',
      'Once done, the entire bottom two-thirds of your cube will be completely solved!',
    ],
    keyAlgorithm: {
      name: 'Insert Edge to Right',
      alg: "U R U' R' U' F' U F",
      note: 'Mirror with U\' L\' U L U F U\' F\' to insert to the left.',
    },
  },
  {
    step: 5,
    title: 'The Yellow Cross',
    subtitle: 'Orient all 4 top-layer edges',
    goal: 'Create a yellow plus sign on the top face (ignoring side colors for now).',
    summary:
      'After the first two layers, your yellow top edges always form one of 4 patterns: a Dot, an L-shape (hold back-left), a Line (hold horizontal), or a full Cross. Apply F (R U R\' U\') F\' to advance from Dot → L → Line → Cross.',
    setupAlg: "F U R U' R' F'",
    demoAlg: "F R U R' U' F'",
    tips: [
      'Hold the L-shape in the 9-to-12 o\'clock (back-left) position before doing the algorithm.',
      'Hold the horizontal bar left-to-right — never front-to-back!',
      'Shortcut: on the L-shape, wide f (R U R\' U\') f\' jumps straight to the Cross in one shot.',
    ],
    keyAlgorithm: {
      name: 'FRUR\'U\'F\'',
      alg: "F R U R' U' F'",
      note: 'Transitions Dot → L → Line → Cross reliably.',
    },
  },
  {
    step: 6,
    title: 'Solve the Yellow Face (OCLL)',
    subtitle: 'Orient all 4 yellow corners upward',
    goal: 'Turn the entire U face solid yellow using Sune.',
    summary:
      'Use the legendary 7-move Sune algorithm (R U R\' U R U2 R\') repeatedly. For a single oriented yellow corner (fish), place it in the front-left corner. For zero oriented corners, place a yellow side sticker on the left. For two oriented corners, place a yellow sticker facing you on the front-left.',
    setupAlg: "R U2 R' U' R U' R'",
    demoAlg: "R U R' U R U2 R'",
    tips: [
      'Sune is also OLL 27 — learning it now pays off forever in advanced CFOP!',
      'Always orient your fish nose toward the front-left corner (7 o\'clock).',
      'Watch the yellow sticker count on top: you\'ll reliably land on the Fish case within 1–2 Sunes.',
    ],
    keyAlgorithm: {
      name: 'Sune',
      alg: "R U R' U R U2 R'",
      note: 'One of the fastest and most important 7-move algs ever.',
    },
  },
  {
    step: 7,
    title: 'Finish the Cube (PLL)',
    subtitle: 'Permute top corners and edges',
    goal: 'Position the final corners and edges into a solved 3x3 cube.',
    summary:
      'First solve the top corners: look for matching corner "headlights" on any side, hold them on the LEFT face, and run T-Perm (if no headlights, run T-Perm once anywhere to create them). Finally solve the remaining 3 edges with Ua-Perm or Ub-Perm holding the solved bar in the BACK!',
    setupAlg: "F R U' R' U' R U R' F' R U R' U' R' F R F' R U' R U R U R U' R' U' R2",
    demoAlg: "R U R' U' R' F R2 U' R' U' R U R' F'",
    tips: [
      'Learning just T-Perm, Y-Perm, Ua-Perm, Ub-Perm, H-Perm, and Z-Perm gives you complete 2-Look PLL!',
      'After the final edge cycle, finish with a simple U / U\' / U2 turn (AUF) to align colors.',
      'Congratulations — you can now solve any of the 43 quintillion cube states!',
    ],
    keyAlgorithm: {
      name: 'T-Perm (Corner Swap)',
      alg: "R U R' U' R' F R2 U' R' U' R U R' F'",
      note: 'Hold headlights on the left; if none exist, execute once from any angle.',
    },
  },
];
