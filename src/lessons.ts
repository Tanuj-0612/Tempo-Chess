import type { Color } from "./model";

export type Lesson = {
  side: Color;
  level: "Beginner" | "Intermediate" | "Advanced";
  theme: string;
  notes: string[];
  plan: string;
  trap: string;
};

// Each note describes one half-move. Keying by SAN distinguishes lines with identical names.
const king =
  "Occupy the center and open the diagonal for the bishop on f1. The pawn also controls d5.";
const queen =
  "Claim space with a pawn already defended by the queen. It controls e5 and frees the c1 bishop.";
const open = [
  king,
  "Black matches White in the center. The e5 pawn stops an unchallenged d4 but now needs protection.",
  "Develop with tempo. The knight attacks e5, covers d4 and clears g1 for castling.",
  "The knight protects e5 and puts another attacker on d4.",
];
const indian = [
  queen,
  "Black controls e4 with a piece and keeps both central pawns flexible.",
  "Control d5 with a second pawn. This also keeps the c-pawn in front of the knight that belongs on c3.",
  "Black prepares to put the bishop on g7, aiming down the long diagonal toward d4.",
];

export const lessons: Record<string, Lesson> = {
  "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4": {
    side: "white",
    level: "Beginner",
    theme: "Build a pawn center",
    notes: [
      ...open,
      "The bishop points at f7, defended only by the king. White can now castle in one move.",
      "Black mirrors the pressure on f2 and brings a third piece to bear on d4.",
      "Prepare d4. After an exchange, the c-pawn can recapture and restore two pawns side by side.",
      "Black attacks e4 before White can finish building the center.",
      "Hit the bishop on c5 and the pawn on e5 at once. White accepts that e4 may come under fire.",
      "Black removes the attacking pawn and opens the e-file toward White’s uncastled king.",
      "Recapture with the pawn. The bishop must react again, but a check on b4 could buy Black time.",
    ],
    plan: "Meet a bishop retreat with castling and Nc3. Use the center to push one of the knights back before starting a kingside attack.",
    trap: "After …Bb4+ and Nc3, …Nxe4 can take a pawn while the knight is pinned. Bd2 is a simpler way to block the check.",
  },
  "e4 c6 d4 d5 e5 Bf5 Nf3": {
    side: "black",
    level: "Beginner",
    theme: "Free the light-squared bishop",
    notes: [
      king,
      "Prepare …d5 with a pawn that can recapture there. The c8 bishop still has a way out.",
      "White takes the space available and sets up a pair of central pawns.",
      "Attack e4 immediately. If White exchanges, …cxd5 keeps a black pawn in the center.",
      "White closes the center and takes f6 away from Black’s knight.",
      "Develop the bishop outside the pawn chain while the diagonal is open. Now …e6 won’t shut it in.",
      "White supports d4, prepares to castle and keeps the option of chasing the bishop later.",
    ],
    plan: "Play …e6, develop the b8 knight to d7 and challenge the base of the pawn chain with …c5. Look for a route to f5 for a knight.",
    trap: "Watch for h4 and g4 with tempo on the bishop. If it retreats to g6, a timely …h6 can create an escape square on h7.",
  },
  "d4 Nf6 Nf3 g6 Bf4 Bg7 e3 d6": {
    side: "white",
    level: "Beginner",
    theme: "Develop outside the pawn chain",
    notes: [
      queen,
      indian[1],
      "Support d4 and control e5. Delaying c4 leaves room for the compact c3 setup.",
      indian[3],
      "Develop the bishop before playing e3. From f4 it controls e5 and looks toward c7.",
      "The bishop takes up the long diagonal. For now the knight on f6 blocks its view.",
      "Support the d4 pawn and give the light-squared bishop a path toward d3 or e2.",
      "Black reinforces e5 and prepares a central break. White has time to finish development.",
    ],
    plan: "Build the c3–d4–e3 triangle. Develop the b1 knight on d2, castle and consider Ne5 when the outpost is secure.",
    trap: "Moving the c1 bishop leaves b2 loose. Check for …c5 and …Qb6 before playing the same setup automatically.",
  },
  "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7": {
    side: "white",
    level: "Intermediate",
    theme: "Increase pressure on d5",
    notes: [
      queen,
      "Black stakes an equal claim and prevents White from building a free e4–d4 center.",
      "Offer the c-pawn to deflect the d5 pawn. If Black takes, White can aim for e4.",
      "Black supports d5 with a pawn, at the cost of restricting the c8 bishop.",
      "Attack d5 again and prepare e4. The c-pawn is already out of the knight’s way.",
      "Black develops and adds a defender to d5.",
      "Pin the knight to its queen. This makes it harder for Black to rely on the knight to defend d5.",
      "Black breaks the pin and prepares to castle. The knight is free to move again.",
    ],
    plan: "Play e3 and Nf3. If Black takes on c4, recapture with the f1 bishop in one developing move. Watch for …c5 freeing Black’s pieces.",
    trap: "In the Elephant Trap, 5.cxd5 exd5 6.Nxd5? Nxd5 7.Bxd8 Bb4+ works after 4…Nbd7 instead of …Be7. The check wins back the queen with a piece to spare.",
  },
  "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6": {
    side: "black",
    level: "Advanced",
    theme: "Control b5 and keep options open",
    notes: [
      king,
      "Fight for d4 from the flank. Trading this pawn for White’s d-pawn would leave Black with two central pawns against one.",
      "White prepares the d4 break and a knight recapture.",
      "Control e5 so a knight on f6 won’t be chased immediately. The c8 bishop can now develop.",
      "White offers to open the center while ahead in development.",
      "Trade the flank pawn for a center pawn and open the c-file for a rook.",
      "The knight occupies an active post and eyes b5, c6 and e6.",
      "Attack e4 to encourage White to commit the b1 knight.",
      "White defends e4 and increases control over d5.",
      "Deny b5 to both knights and the bishop. Black can now choose between …e5 and …e6 based on White’s setup.",
    ],
    plan: "Follow Be3 with a decision about …e5. If you play it, guard the d5 hole. Prepare queenside activity with …b5 and a rook on c8.",
    trap: "After Bg5, the f6 knight can become pinned to the queen once the e-pawn moves. Check sacrifices on e6 before grabbing a pawn on b2.",
  },
  "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O": {
    side: "white",
    level: "Intermediate",
    theme: "Keep the pressure on e5",
    notes: [
      ...open,
      "Attack the knight that defends e5. This creates lasting pressure without spending another pawn move.",
      "Black asks the bishop to decide now and sets up …b5 for later.",
      "Keep the bishop and its pressure on c6. It can retreat to b3 if attacked again.",
      "Black counterattacks e4 instead of immediately chasing the bishop.",
      "Secure the king and bring the rook to f1. If Black takes e4, d4 can open the center with tempo.",
    ],
    plan: "Against …Be7, defend e4 with Re1. After …b5, retreat to b3, then prepare c3 and d4. The b1 knight often travels through d2 and f1 to g3.",
    trap: "After 3…a6 4.Bxc6 dxc6, grabbing e5 with the knight allows …Qd4, attacking e4 and the knight at once.",
  },
  "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3": {
    side: "black",
    level: "Intermediate",
    theme: "Undermine a pawn chain",
    notes: [
      king,
      "Prepare a supported …d5. The tradeoff is a narrower path for the c8 bishop.",
      "White claims both central squares before Black challenges e4.",
      "Strike at e4, inviting White to exchange or close the center.",
      "White closes the center, takes space and denies f6 to a knight.",
      "Counterattack d4, the support for the advanced e5 pawn.",
      "White reinforces d4, but the knight on b1 loses its natural c3 square.",
      "Increase the pressure on d4. Moving the c-pawn first made this development possible.",
      "White defends both central pawns and moves closer to castling.",
    ],
    plan: "Try …Qb6 to attack d4 and b2 together. Develop the other knight via h6 or e7 to f5. Consider …f6 once your king is safe.",
    trap: "In the Milner-Barry line after …Qb6, Bd3 cxd4, cxd4, a greedy …Nxd4? Nxd4 Qxd4 allows Bb5+ and White wins the queen on d4.",
  },
  "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5": {
    side: "black",
    level: "Advanced",
    theme: "Counterattack a broad center",
    notes: [
      ...indian,
      "White strengthens d5 and prepares to occupy e4.",
      "Develop on the long diagonal and clear the way for castling.",
      "White takes more space. Black will need a pawn break to challenge this center.",
      "Protect e5 and keep the option of …c5. The bishop on c8 gains a diagonal.",
      "White supports d4 and clears g1 for castling.",
      "Tuck the king behind the g7 bishop before opening lines.",
      "White develops quietly, ready to castle without exposing the bishop to a pawn attack.",
      "Challenge d4. If White advances to d5, the center closes and Black can begin preparing …f5.",
    ],
    plan: "In a closed center, move the f6 knight before pushing …f5. White often plays b4 and c5 on the opposite wing, so count how quickly each attack arrives.",
    trap: "Avoid launching the flank attack while the center can still open. Check dxe5 and a queen exchange on d8 before committing the f-pawn.",
  },
  "e4 e5 Nf3 Nc6 d4 exd4 Nxd4": {
    side: "white",
    level: "Beginner",
    theme: "Open the center early",
    notes: [
      ...open,
      "Challenge e5 immediately. After a trade, a knight can occupy d4 with the queen behind it.",
      "Black removes a central pawn, leaving the d-file half open for White.",
      "Recapture with the knight to keep the queen safe from attacks and control c6 and f5.",
    ],
    plan: "Meet …Bc5 with Be3 to support the knight. Against …Nf6, consider Nxc6 and e5 to gain time. Develop the other knight and castle.",
    trap: "After …Bc5, moving the d4 knight can expose f2 to a queen and bishop attack. Check …Qf6 before starting a pawn hunt.",
  },
  "c4 c5 Nc3 Nf6 Nf3 e5": {
    side: "white",
    level: "Intermediate",
    theme: "Claim the d5 outpost",
    notes: [
      "Control d5 from the flank. The d-pawn is still free to advance one square or two.",
      "Black mirrors White and takes control of d4.",
      "The knight adds pressure to d5 and keeps the option of e4.",
      "Black develops toward the center and controls e4 and d5.",
      "White covers d4 and attacks e5, ready to castle after developing the bishop.",
      "Black takes space and secures d4, but neither the c-pawn nor the e-pawn can now chase a white knight off d5.",
    ],
    plan: "Consider g3 and Bg2, then castle. Time Nd5 so a recapture improves your position, and prepare a central break with d4 if Black permits it.",
    trap: "A knight on d5 looks attractive, but …Nxd5 can trade it immediately. Decide which pawn will recapture and whether it blocks your bishop.",
  },
};
