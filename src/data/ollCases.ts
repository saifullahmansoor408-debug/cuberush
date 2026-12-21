import { applyMovesToStickers, createSolvedStickers, getUFaceOrientationMask } from '../cube/cubeEngine';
import { invertAlgorithm } from '../cube/notation';
import type { AlgCase } from '../cube/types';

interface RawOLL {
  id: string;
  num: number;
  category: string;
  name: string;
  alg: string;
  altAlgs?: string[];
  description: string;
  recognition: string;
  fingerTrickTip: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  probability: string;
}

const RAW_OLLS: RawOLL[] = [
  // Dot Cases (1-4, 17-20)
  {
    id: 'OLL-1', num: 1, category: 'Dot', name: 'Runway',
    alg: "R U2 R2 F R F' U2 R' F R F'",
    description: 'All four top edges are flipped with headlights on both the left and right sides.',
    recognition: 'No yellow edges on top, two yellow bars (3-sticker bars) on the left and right flanks.',
    fingerTrickTip: 'Keep home grip for the R U2 R2 F R F\' trigger, then use a crisp left-index U2 double flick.',
    difficulty: 'Intermediate', probability: '1/108',
  },
  {
    id: 'OLL-2', num: 2, category: 'Dot', name: 'Zamboni',
    alg: "F R U R' U' F' f R U R' U' f'",
    altAlgs: ["r U r' U2 r U2 R' U2 R U' r'"],
    description: 'Dot shape with a yellow bar on the left and headlights split front-right and back-right.',
    recognition: 'Single yellow bar on the left face; one front-right and one back-right yellow corner sticker.',
    fingerTrickTip: 'Flow straight from the F sexy-undo into the wide f push with your left or right index.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-3', num: 3, category: 'Dot', name: 'Anti-Mouse',
    alg: "f R U R' U' f' U' F R U R' U' F'",
    description: 'Dot with a single yellow corner sticker oriented at the back-right (1 o\'clock).',
    recognition: 'Look for the outer yellow corner stickers forming a pinwheel pointing clockwise.',
    fingerTrickTip: 'Perform the wide f sexy first, then tap U\' with left index right into F sexy F\'.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-4', num: 4, category: 'Dot', name: 'Mouse',
    alg: "f R U R' U' f' U F R U R' U' F'",
    description: 'Mirror of OLL 3 with the single oriented yellow corner at the front-right.',
    recognition: 'Mirrored pinwheel dot; yellow bar sits on the front/right diagonal opposite OLL 3.',
    fingerTrickTip: 'Flick U with right index seamlessly before executing the final F R U R\' U\' F\'.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  // Square Shapes (5-6)
  {
    id: 'OLL-5', num: 5, category: 'Square', name: 'Lefty Square',
    alg: "r' U2 R U R' U r",
    description: 'A compact 2x2 yellow square sits in the back-right of the top face.',
    recognition: 'Identify the 2x2 block at back-right with a front-left yellow sticker facing you.',
    fingerTrickTip: 'This is a fast lefty fat-sune variant: start with thumb-down r\' and finish cleanly with r.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-6', num: 6, category: 'Square', name: 'Righty Square',
    alg: "r U2 R' U' R U' r'",
    description: 'Mirror of OLL 5 with the 2x2 yellow square at the front-right.',
    recognition: '2x2 block in the front-right with a yellow bar along the right-back flank.',
    fingerTrickTip: 'Classic wide anti-sune! Execute the whole 7-move alg in one smooth wrist roll.',
    difficulty: 'Beginner', probability: '1/54',
  },
  // Small Lightning Bolts (7-8, 11-12)
  {
    id: 'OLL-7', num: 7, category: 'Lightning', name: 'Wide Sune',
    alg: "r U R' U R U2 r'",
    description: 'Fast 7-move lightning shape solved simply by widening the first and last turns of Sune.',
    recognition: 'Lightning bolt sloping down-left with headlights pointing toward you on the front-left.',
    fingerTrickTip: 'Hold home grip — identical rhythm to standard Sune, just grabbing two right layers on r and r\'.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-8', num: 8, category: 'Lightning', name: 'Wide Anti-Sune',
    alg: "l' U' L U' L' U2 l",
    altAlgs: ["r' U' R U' R' U2 r"],
    description: 'Mirror lightning bolt solved by executing Sune with your left hand or back wide r\'.',
    recognition: 'Lightning bolt mirrored from OLL 7; front-right sticker points toward the viewer.',
    fingerTrickTip: 'Use r\' U\' R U\' R\' U2 r to avoid switching to left-hand dominance mid-solve.',
    difficulty: 'Beginner', probability: '1/54',
  },
  // Fish Shapes (9-10, 35, 37)
  {
    id: 'OLL-9', num: 9, category: 'Fish', name: 'Kite',
    alg: "R U R' U' R' F R2 U R' U' F'",
    description: 'Diagonal fish shape formed by a sexy move directly chained into a Sledge-extended T-OLL.',
    recognition: 'Fish nose points front-left with a yellow sticker facing you on front-right.',
    fingerTrickTip: 'Right thumb pushes F on the 6th move, then stay regripless into R2 U R\' U\' F\'.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-10', num: 10, category: 'Fish', name: 'Anti-Kite',
    alg: "R U R' U R' F R F' R U2 R'",
    description: 'Reverse fish orientation solved cleanly with Sune-like triggers plus a Sledgehammer.',
    recognition: 'Fish nose points back-right with single front-left yellow sticker facing forward.',
    fingerTrickTip: 'Execute R\' F R F\' with a right-thumb push on F and quick pinch on F\'.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-11', num: 11, category: 'Lightning', name: 'Downstairs',
    alg: "r U R' U R' F R F' R U2 r'",
    altAlgs: ["r' R2 U R' U R U2 R' U M'"],
    description: 'Wide lightning bolt with a clean internal Sledgehammer keeping right grip intact.',
    recognition: 'Staircase lightning shape with a front-left yellow bar and solitary back-right edge.',
    fingerTrickTip: 'First r lets you glide seamlessly into the Sledgehammer without any awkward wrist reset.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-12', num: 12, category: 'Lightning', name: 'Upstairs',
    alg: "M' R' U' R U' R' U2 R U' M",
    altAlgs: ["F R U R' U' F' U F R U R' U' F'"],
    description: 'Upward lightning shape — either a fast 2-look combo or a slick M\'-slice algorithm.',
    recognition: 'Opposite staircase of OLL 11 with yellow stickers split on the right-front diagonal.',
    fingerTrickTip: 'Ring finger kicks M\' upward cleanly from the back-bottom edge.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  // Knight Move Shapes (13-16)
  {
    id: 'OLL-13', num: 13, category: 'Knight Move', name: 'Gun',
    alg: "F U R U' R2 F' R U R U' R'",
    altAlgs: ["r U' r' U' r U r' F' U F"],
    description: 'L-like knight shape with a wide corner block pointing horizontally.',
    recognition: 'Yellow bar on the front-left corner paired with an L extending right.',
    fingerTrickTip: 'Try the wide r U\' r\' alt alg — it is buttery smooth and purely right-index driven.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-14', num: 14, category: 'Knight Move', name: 'Anti-Gun',
    alg: "R' F R U R' F' R F U' F'",
    description: 'Compact right-handed knight trigger that flows like two interlocked Sledgehammers.',
    recognition: 'Mirrored Gun shape with a right-side yellow bar sticking out cleanly.',
    fingerTrickTip: 'Thumb down on R\', pinch F, then crisp left-index U\' before finishing F\'.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-15', num: 15, category: 'Knight Move', name: 'Squeegee',
    alg: "l' U' l L' U' L U l' U l",
    altAlgs: ["r' U' r R' U' R U r' U r"],
    description: 'Left-dominant knight case using a fast fat-insert / regular-undo rhythm.',
    recognition: 'Long yellow bar on front-left side with a diagonal corner at back-left.',
    fingerTrickTip: 'Back-right r\' U\' r feels insanely quick if you avoid rotating.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-16', num: 16, category: 'Knight Move', name: 'Anti-Squeegee',
    alg: "r U r' R U R' U' r U' r'",
    description: 'One of the fastest OLLs: a wide insert, a regular sexy move, and a wide undo.',
    recognition: 'Yellow bar along the right flank facing away, with diagonal knight head on top.',
    fingerTrickTip: 'Literally just fat-sexy-ish rhythm — zero regrips needed at all!',
    difficulty: 'Beginner', probability: '1/54',
  },
  // Remaining Dots (17-20)
  {
    id: 'OLL-17', num: 17, category: 'Dot', name: 'Slash',
    alg: "R U R' U R' F R F' U2 R' F R F'",
    description: 'Two opposite corners oriented diagonally with zero yellow edges on top.',
    recognition: 'Diagonal slash of 3 yellow stickers (back-left, center, front-right).',
    fingerTrickTip: 'Pair two snappy Sledgehammers separated by a double U2 flick.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-18', num: 18, category: 'Dot', name: 'Crown',
    alg: "r U R' U R U2 r2 U' R U' R' U2 r",
    description: 'Symmetrical dot with headlights on the front and two wing stickers left/right.',
    recognition: 'Look for matching headlights facing you while all four edges point outward.',
    fingerTrickTip: 'Basically a Wide Sune immediately fused into a back Wide Anti-Sune!',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-19', num: 19, category: 'Dot', name: 'Bunny',
    alg: "r' R U R U R' U' r R2 F R F'",
    altAlgs: ["R' U2 F R U R' U' F2 U2 F R"],
    description: 'Symmetric dot case with headlights facing away and outer corners sticking left/right.',
    recognition: 'Headlights on the back edge (or side opposite OLL 18) with two flanking side stickers.',
    fingerTrickTip: 'Notice r\' R is simply an M slice! Flick it up with your ring finger.',
    difficulty: 'Advanced', probability: '1/54',
  },
  {
    id: 'OLL-20', num: 20, category: 'Dot', name: 'Checkers',
    alg: "r U R' U' M2 U R U' R' U' M'",
    description: 'Iconic X / checkerboard pattern where all 4 corners are already oriented yellow!',
    recognition: 'All 4 corners face up, all 4 edges are flipped — rarest OLL (1/216).',
    fingerTrickTip: 'Hit M2 cleanly with right ring then right middle finger double-flick.',
    difficulty: 'Intermediate', probability: '1/216',
  },
  // OCLL — All Edges Oriented (21-27) — Essential 2-Look OLL!
  {
    id: 'OLL-21', num: 21, category: 'Cross (OCLL)', name: 'Double Headlights (H)',
    alg: "R U2 R' U' R U R' U' R U' R'",
    description: 'Classic H-case: yellow cross solved, headlights on both front and back faces.',
    recognition: 'Yellow cross on top with 2 pairs of parallel corner headlights (front & back).',
    fingerTrickTip: 'Flow with a rhythmic right-index double U2, then two alternating sexy-undo beats.',
    difficulty: 'Beginner', probability: '1/108',
  },
  {
    id: 'OLL-22', num: 22, category: 'Cross (OCLL)', name: 'Bruno (Pi)',
    alg: "R U2 R2 U' R2 U' R2 U2 R",
    description: 'The speedcuber favorite Pi case with headlights on the left and wing corners on right.',
    recognition: 'Cross on top; two yellow stickers on left face, two split out to front-right & back-right.',
    fingerTrickTip: 'Pure R/U bliss — keep right thumb on front and crank the R2s smoothly without regripping.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-23', num: 23, category: 'Cross (OCLL)', name: 'Headlights (U)',
    alg: "R2 D R' U2 R D' R' U2 R'",
    description: 'One of the most iconic 9-move commutator-style algs in all of speedcubing.',
    recognition: 'Six yellow stickers form a thick 2x3 block in the back; headlights face forward.',
    fingerTrickTip: 'Push D with right ring finger, U2 with left index, and flick D\' cleanly with right ring.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-24', num: 24, category: 'Cross (OCLL)', name: 'Chameleon (T)',
    alg: "r U R' U' r' F R F'",
    description: 'Lightning-fast 8-move wide-sexy + Sledgehammer combo that every cuber learns first.',
    recognition: 'Yellow T/hammerhead on top; two opposite side corner stickers at front-left & back-left.',
    fingerTrickTip: 'Push F with your right thumb or right index, keeping wrists locked and fluid.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-25', num: 25, category: 'Cross (OCLL)', name: 'Bowtie (L)',
    alg: "F' r U R' U' r' F R",
    description: 'Simply OLL 24 cycled by one move! Two opposite corners already face yellow.',
    recognition: 'Cross plus two diagonal yellow corners (bowtie shape) with side sticker facing front-left.',
    fingerTrickTip: 'Lift F\' with your right thumb to immediately flow into the wide sexy r U R\' U\'.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-26', num: 26, category: 'Cross (OCLL)', name: 'Anti-Sune',
    alg: "R U2 R' U' R U' R'",
    description: 'Exact inverse of Sune — one of the very first algorithms any cuber memorizes.',
    recognition: 'Yellow fish on top with one oriented corner at back-right and front-left yellow facing you.',
    fingerTrickTip: 'Pre-load right thumb on front bottom; snap U2 double-flick immediately after R.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-27', num: 27, category: 'Cross (OCLL)', name: 'Sune',
    alg: "R U R' U R U2 R'",
    description: 'The single most famous algorithm in Rubik\'s cube history. Solves a fish case in 7 moves.',
    recognition: 'Yellow fish pointing front-left with the yellow corner sticker on the front-right face.',
    fingerTrickTip: 'Sub-0.5s staple: keep home grip and let the left-index handle the final U2 cleanly.',
    difficulty: 'Beginner', probability: '1/54',
  },
  // Awkward Shapes (29, 30, 41, 42)
  {
    id: 'OLL-28', num: 28, category: 'Edges Oriented', name: 'Stealth',
    alg: "r U R' U' r' R U R U' R'",
    description: 'All four corners face up; two adjacent edges are flipped creating a clean arrow.',
    recognition: 'Four yellow corners oriented; two adjacent unoriented edges on front and right.',
    fingerTrickTip: 'Treat r\' R as an M slice push — super crisp and ergonomic.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-29', num: 29, category: 'Awkward', name: 'Spotted Chameleon',
    alg: "R U R' U' R U' R' F' U' F R U R'",
    description: 'Awkward asymmetric case solved with two fast R/U beats and a brief F\' U\' F.',
    recognition: 'Top pattern forms a tilted 2x2 plus edge; headlights sit facing the front.',
    fingerTrickTip: 'Smoothly rotate right wrist slightly for the F\' U\' F, pinching with index.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-30', num: 30, category: 'Awkward', name: 'Anti-Spotted',
    alg: "F U R U2 R' U' R U2 R' U' F'",
    description: 'Simple F-setup wrapping a silky smooth double-U2 R/U trigger.',
    recognition: 'Mirror awkward shape of OLL 29 with front-right yellow wing corner.',
    fingerTrickTip: 'Start F with right index push and close F\' with right thumb lift.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  // C-Shapes (34, 46)
  {
    id: 'OLL-31', num: 31, category: 'P-Shape', name: 'Couch',
    alg: "R' U' F U R U' R' F' R",
    description: 'Compact 9-move P-shape using an embedded F setup that resets straight into home grip.',
    recognition: 'Vertical yellow bar along the right-top edge with a P-hook facing left.',
    fingerTrickTip: 'Push F with right thumb or left index so your right hand never leaves the R layer.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-32', num: 32, category: 'P-Shape', name: 'Anti-Couch',
    alg: "S R U R' U' R' F R f'",
    altAlgs: ["R U B' U' R' U R B R'"],
    description: 'Fast modern S-move P-shape replacing the older awkward B-move classic.',
    recognition: 'Mirror of OLL 31 with yellow P-hook extending rightward.',
    fingerTrickTip: 'Use your right index to push the opening S slice cleanly before sexy-sledge!',
    difficulty: 'Intermediate', probability: '1/54',
  },
  // T-Shapes (33, 45)
  {
    id: 'OLL-33', num: 33, category: 'T-Shape', name: 'Key (T)',
    alg: "R U R' U' R' F R F'",
    description: 'The legendary Sexy + Sledgehammer combination. Fastest 8-move OLL in the book.',
    recognition: 'Yellow T pointing left with matching 2-sticker yellow bars on front and back.',
    fingerTrickTip: 'Zero regrips! Keep thumb on front-right and roll smoothly from U\' into R\' F R F\'.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-34', num: 34, category: 'C-Shape', name: 'City',
    alg: "R U R2 U' R' F R U R U' F'",
    description: 'Classic C-shape pairing a crisp R U R2 setup with a wide-free F sexy finish.',
    recognition: 'Yellow C-shape facing forward with yellow bar on the front edge.',
    fingerTrickTip: 'Chain R2 directly into U\' with left index without pausing.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  // Fish Shapes (35, 37)
  {
    id: 'OLL-35', num: 35, category: 'Fish', name: 'Fish Salad',
    alg: "R U2 R2 F R F' R U2 R'",
    description: 'Clean, powerful 9-move fish algorithm composed of two familiar chunks.',
    recognition: 'Fish pointing back-right with headlights on both front and right? No — two single side stickers flanking the tail.',
    fingerTrickTip: 'After R U2 R2, immediately thumb-push F so F\' pinch snaps into R U2 R\'.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  // W-Shapes (36, 38)
  {
    id: 'OLL-36', num: 36, category: 'W-Shape', name: 'Sea-Mew (W)',
    alg: "L' U' L U' L' U L U L F' L' F",
    description: 'Staircase W-shape solved cleanly with a left-hand rhythm and final sledgehammer.',
    recognition: 'Diagonal staircase of three yellow 1x1 blocks stepping up-right.',
    fingerTrickTip: 'Keep left thumb on front and smoothly flick U\' with left index.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-37', num: 37, category: 'Fish', name: 'Mounted Fish',
    alg: "F R' F' R U R U' R'",
    description: 'Literally an inverted Sledgehammer followed by a Sexy Move — blazingly fast.',
    recognition: 'Classic 2x2 diagonal fish with corner stickers along front and right edges.',
    fingerTrickTip: 'Push F with right index and immediately flow into R\' F\' R then sexy move.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-38', num: 38, category: 'W-Shape', name: 'Mario (W)',
    alg: "R U R' U R U' R' U' R' F R F'",
    description: 'One of the most fluid W-shapes: right-hand trigger directly into a Sledgehammer.',
    recognition: 'Mirror staircase of OLL 36 stepping downward toward the front-right.',
    fingerTrickTip: 'Hold home grip for all 12 moves — thumb pushes F cleanly on move 10.',
    difficulty: 'Beginner', probability: '1/54',
  },
  // Lightning Bolts (39, 40)
  {
    id: 'OLL-39', num: 39, category: 'Big Lightning', name: 'Fung (Z)',
    alg: "L F' L' U' L U F U' L'",
    altAlgs: ["R U R' F' U' F U R U2 R'"],
    description: 'Large lightning Z-shape with a snappy 9-move execution.',
    recognition: 'Horizontal lightning shape with yellow bar on the front edge.',
    fingerTrickTip: 'Alternative R U R\' F\' U\' F U R U2 R\' stays fully right-hand dominant.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-40', num: 40, category: 'Big Lightning', name: 'Anti-Fung',
    alg: "R' F R U R' U' F' U R",
    description: 'Super fast right-handed mirror of OLL 39 — just 9 rhythmic moves.',
    recognition: 'Mirrored Z-lightning shape with yellow bar on the back/right flank.',
    fingerTrickTip: 'Start with thumb on bottom-front, pull R\', push F with right index.',
    difficulty: 'Beginner', probability: '1/54',
  },
  // Awkward (41, 42)
  {
    id: 'OLL-41', num: 41, category: 'Awkward', name: 'Dalmatian',
    alg: "R U R' U R U2 R' F R U R' U' F'",
    description: 'Effortless 2-look style combo: just a Sune immediately followed by F sexy F\'.',
    recognition: 'Awkward shape with a yellow bar on front-left and headlights facing forward.',
    fingerTrickTip: 'Zero pauses between the final R\' of Sune and pushing F with right index.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-42', num: 42, category: 'Awkward', name: 'Lefty Dalmatian',
    alg: "R' U' R U' R' U2 R F R U R' U' F'",
    description: 'Back Sune straight into F sexy F\' — easy to memorize and fast to execute.',
    recognition: 'Mirror awkward pattern of OLL 41 with yellow headlights pointing away/back.',
    fingerTrickTip: 'Use left index to pull the initial U\' and right index for F.',
    difficulty: 'Beginner', probability: '1/54',
  },
  // P-Shapes (43, 44)
  {
    id: 'OLL-43', num: 43, category: 'P-Shape', name: 'Anti-P',
    alg: "f' L' U' L U f",
    description: 'Blazingly fast 6-move wide f-setup wrapping an inverted left sexy move.',
    recognition: 'Yellow P facing backward with a crisp 3-sticker yellow bar on the front face.',
    fingerTrickTip: 'Right thumb pushes f\' upward from front-bottom or use R\' U\' F\' U F R.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-44', num: 44, category: 'P-Shape', name: 'P-Shape',
    alg: "f R U R' U' f'",
    description: 'Wide-F sexy move — arguably the single easiest 6-move OLL after Sune.',
    recognition: 'Yellow P on the right side with a solid yellow bar on the left flank.',
    fingerTrickTip: 'Push wide f with right index, breeze through sexy, snap back f\' with thumb.',
    difficulty: 'Beginner', probability: '1/54',
  },
  // T-Shape (45)
  {
    id: 'OLL-45', num: 45, category: 'T-Shape', name: 'Suit Up (T)',
    alg: "F R U R' U' F'",
    description: 'The iconic 6-move FRUR\'U\'F\' — the cornerstone of 2-look OLL for beginners.',
    recognition: 'Yellow T pointing right with a clean vertical yellow bar on the left face.',
    fingerTrickTip: 'Push F with right index, flick U with right index, close F\' with right thumb.',
    difficulty: 'Beginner', probability: '1/54',
  },
  // C-Shape (46)
  {
    id: 'OLL-46', num: 46, category: 'C-Shape', name: 'Seein\' Headlights',
    alg: "R' U' R' F R F' U R",
    description: 'Slick 8-move C-shape hiding a quick Sledgehammer inside a setup/undo.',
    recognition: 'Yellow C opening toward the right with bright headlights on the right face.',
    fingerTrickTip: 'Notice R\' U\' sets up the exact Sledgehammer pocket.',
    difficulty: 'Beginner', probability: '1/54',
  },
  // L-Shapes (47-50, 53-54)
  {
    id: 'OLL-47', num: 47, category: 'L-Shape', name: 'Anti-Breakneck',
    alg: "F' L' U' L U L' U' L U F",
    description: 'Simple F\' wrapper around a double left-handed sexy move.',
    recognition: 'Small L pointing right-back with two split bars on the flanking sides.',
    fingerTrickTip: 'Right thumb lifts F\' cleanly, then keep left hand steady for double insert.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-48', num: 48, category: 'L-Shape', name: 'Breakneck',
    alg: "F R U R' U' R U R' U' F'",
    description: 'Double sexy move wrapped in F / F\' — instant memorization for every solver.',
    recognition: 'Small L at back-left with front yellow bar and right headlight stickers.',
    fingerTrickTip: 'Keep right hand in home grip and tap U continuously at peak TPS.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-49', num: 49, category: 'L-Shape', name: 'Right Back Squeezy',
    alg: "r U' r2 U r2 U r2 U' r",
    description: 'Insanely fluid wide-r rhythm with zero awkward face turns.',
    recognition: 'Small L with solid yellow bar on the right-back flank.',
    fingerTrickTip: 'Simply roll your right wrist continuously — alternating U\' and U with both indexes.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-50', num: 50, category: 'L-Shape', name: 'Right Front Squeezy',
    alg: "r' U r2 U' r2 U' r2 U r'",
    description: 'Exact front-to-back mirror of OLL 49, equally silky and fast.',
    recognition: 'Small L with yellow bar facing toward the right-front edge.',
    fingerTrickTip: 'Roll backward cleanly using left-index U\' flicks on the middle beats.',
    difficulty: 'Beginner', probability: '1/54',
  },
  // I-Shapes (51-52, 55-56)
  {
    id: 'OLL-51', num: 51, category: 'Line (I-Shape)', name: 'Bottlecap',
    alg: "f R U R' U' R U R' U' f'",
    description: 'Double sexy move wrapped in wide f / f\' — effortless to learn and execute.',
    recognition: 'Horizontal yellow bar in the center with headlights on the right face.',
    fingerTrickTip: 'Maintain momentum through both sexy moves before snapping f\' closed.',
    difficulty: 'Beginner', probability: '1/54',
  },
  {
    id: 'OLL-52', num: 52, category: 'Line (I-Shape)', name: 'Rice Cooker',
    alg: "R' F' U' F U' R U R' U R",
    altAlgs: ["R U R' U R U' B U' B' R'"],
    description: 'Slick regripless line case starting right from an R\' F\' setup.',
    recognition: 'Vertical yellow line down the middle with a 3-sticker bar on the left face.',
    fingerTrickTip: 'Flick U\' with left index twice in the middle so your right wrist stays relaxed.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-53', num: 53, category: 'L-Shape', name: 'Frying Pan',
    alg: "r' U' R U' R' U R U' R' U2 r",
    description: 'Longer but lightning-fast wide-r double Sune variant for the L-shape.',
    recognition: 'Small L with a solid yellow bar on the left edge and split right stickers.',
    fingerTrickTip: 'Pure R/U flow — lock left index on back-top to chain every U\' effortlessly.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-54', num: 54, category: 'L-Shape', name: 'Anti-Frying Pan',
    alg: "r U R' U R U' R' U R U2 r'",
    description: 'Mirror of OLL 53 — essentially a doubled Wide Sune with zero regrips.',
    recognition: 'Mirrored L-shape with headlights on front and back sides of the right edge.',
    fingerTrickTip: 'Keep cadence crisp like Sune: dah-dah-dah-dah, snap U2 r\'!',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-55', num: 55, category: 'Line (I-Shape)', name: 'Highway',
    alg: "R U2 R2 U' R U' R' U2 F R F'",
    description: 'High-speed line case with two yellow bars facing left and right.',
    recognition: 'Straight yellow bar across the center with parallel 3-sticker bars on both left and right flanks.',
    fingerTrickTip: 'Execute R U2 R2 smoothly before finishing with the compact F R F\' pinch.',
    difficulty: 'Advanced', probability: '1/54',
  },
  {
    id: 'OLL-56', num: 56, category: 'Line (I-Shape)', name: 'Streetlights',
    alg: "r U r' U R U' R' U R U' R' r U' r'",
    description: 'Easy wide-setup wrapping a double sexy move for instant memorization.',
    recognition: 'Horizontal yellow bar with two split headlight pairs on front and back edges.',
    fingerTrickTip: 'Double sexy sits comfortably inside the wide r...r\' cradle.',
    difficulty: 'Intermediate', probability: '1/54',
  },
  {
    id: 'OLL-57', num: 57, category: 'Edges Oriented', name: 'Mummy (H)',
    alg: "R U R' U' M' U R U' r'",
    description: 'Stunning 9-move finisher — literally Sexy Move, M\' slice, then wide undo!',
    recognition: 'Yellow H / dumbbell shape across the top where only 2 opposite edges are flipped.',
    fingerTrickTip: 'Push M\' upward with right ring finger directly out of the first sexy move.',
    difficulty: 'Beginner', probability: '1/108',
  },
];

// Dynamically compute exact mathematically-accurate top & side orientation masks from each algorithm!
const solvedBase = createSolvedStickers();

export const OLL_CASES: AlgCase[] = RAW_OLLS.map((raw) => {
  const setup = invertAlgorithm(raw.alg);
  const state = applyMovesToStickers(solvedBase, setup);
  const mask = getUFaceOrientationMask(state);

  return {
    id: raw.id,
    group: 'OLL',
    category: raw.category,
    name: `${raw.num}. ${raw.name}`,
    alg: raw.alg,
    altAlgs: raw.altAlgs,
    description: raw.description,
    recognition: raw.recognition,
    fingerTrickTip: raw.fingerTrickTip,
    difficulty: raw.difficulty,
    probability: raw.probability,
    topMask: mask.top,
    sideMask: {
      front: mask.front,
      right: mask.right,
      back: mask.back,
      left: mask.left,
    },
  };
});

export const OLL_CATEGORIES = [
  'All',
  'Cross (OCLL)',
  'T-Shape',
  'Square',
  'Lightning',
  'Big Lightning',
  'Fish',
  'P-Shape',
  'C-Shape',
  'W-Shape',
  'L-Shape',
  'Line (I-Shape)',
  'Awkward',
  'Knight Move',
  'Edges Oriented',
  'Dot',
];
