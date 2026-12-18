import {
    type Chess,
    type Color,
    type NormalMove,
    type Role,
    isNormal,
    makeSquare,
    squareRank,
} from "chessops";
import { attacks } from "chessops/attacks";
import { positionFromFen } from "./chessops";
import { getGamePhases } from "./phase";
import { type TreeNode, treeIteratorMainLine } from "./treeReducer";

const KEY = new Set(["??", "?", "!!", "!", "?!"]);

const ROLE: Record<Role, string> = {
    pawn: "pawn",
    knight: "knight",
    bishop: "bishop",
    rook: "rook",
    queen: "queen",
    king: "king",
};

const OPENINGS: [string, string][] = [
    ["e4 e5 Nf3 Nc6 Bb5 a6", "Ruy Lopez"],
    ["e4 e5 Nf3 Nc6 Bb5 Nf6", "Berlin Defense"],
    ["e4 e5 Nf3 Nc6 Bb5", "Ruy Lopez"],
    ["e4 e5 Nf3 Nc6 Bc4 Bc5", "Italian Game"],
    ["e4 e5 Nf3 Nc6 Bc4 Nf6", "Two Knights Defense"],
    ["e4 e5 Nf3 Nc6 Bc4", "Italian Game"],
    ["e4 e5 Nf3 Nc6 Nc3", "Four Knights"],
    ["e4 e5 Nf3 Nc6", "King's Knight Opening"],
    ["e4 e5 Nf3 Nf6", "Petrov Defense"],
    ["e4 e5 Nf3 d6", "Philidor Defense"],
    ["e4 e5 f4", "King's Gambit"],
    ["e4 e5", "Open Game"],
    ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6", "Sicilian Dragon"],
    ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6", "Sicilian Najdorf"],
    ["e4 c5", "Sicilian Defense"],
    ["e4 e6", "French Defense"],
    ["e4 c6", "Caro-Kann"],
    ["e4 d5", "Scandinavian Defense"],
    ["e4 d6", "Pirc Defense"],
    ["e4 Nf6", "Alekhine Defense"],
    ["e4 g6", "Modern Defense"],
    ["e4", "King's Pawn"],
    ["d4 d5 c4 e6", "Queen's Gambit Declined"],
    ["d4 d5 c4 c6", "Slav Defense"],
    ["d4 d5 c4", "Queen's Gambit"],
    ["d4 Nf6 c4 e6 Nc3 Bb4", "Nimzo-Indian"],
    ["d4 Nf6 c4 g6", "King's Indian or Grünfeld"],
    ["d4 Nf6 c4", "Indian Defense"],
    ["d4 d5", "Queen's Pawn"],
    ["d4 f5", "Dutch Defense"],
    ["d4", "Queen's Pawn"],
    ["c4 e5", "English Opening"],
    ["c4", "English Opening"],
    ["Nf3", "Réti"],
];

export type Phase = "opening" | "middlegame" | "endgame";

export type StageScore = { accuracy: number; count: number } | null;

export type CoachNote = {
    threats: string;
    targets: string;
    theory: string;
    key: string;
};

export type Trap = {
    name: string;
    opening: string;
    winner: string;
    pgn: string;
    idea: string;
};

function pgn(event: string, result: string, moves: string) {
    return `[Event "${event}"]\n[White "White"]\n[Black "Black"]\n[Result "${result}"]\n\n${moves} ${result}\n`;
}

export const TRAPS: Trap[] = [
    {
        name: "Fool's Mate",
        opening: "Fool's Mate",
        winner: "Black",
        pgn: pgn("Fool's Mate", "0-1", "1. f3 e5 2. g4 Qh4#"),
        idea: "f3 and g4 open the diagonal from e1 to h4. The queen mates at once. It is the shortest game there is.",
    },
    {
        name: "Scholar's Mate",
        opening: "Scholar's Mate",
        winner: "White",
        pgn: pgn("Scholar's Mate", "1-0", "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#"),
        idea: "The queen on h5 and the bishop on c4 both look at f7. Nf6 attacks the queen and does not defend f7. Qxf7 is mate.",
    },
    {
        name: "Legal's Mate",
        opening: "Philidor Defense",
        winner: "White",
        pgn: pgn(
            "Legal's Mate",
            "1-0",
            "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#",
        ),
        idea: "The bishop on g4 pins the knight on f3 to the queen, not to the king. Nxe5 gives the queen away. Taking it lets the bishop and the knights mate on d5.",
    },
    {
        name: "Caro-Kann smother",
        opening: "Caro-Kann",
        winner: "White",
        pgn: pgn(
            "Caro-Kann smother",
            "1-0",
            "1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7 5. Qe2 Ngf6 6. Nd6#",
        ),
        idea: "Qe2 looks quiet. Ngf6 does not see Nd6. The knight mates, the queen protects it, and Black's own pieces take the escape squares.",
    },
    {
        name: "Fried Liver",
        opening: "Two Knights",
        winner: "White",
        pgn: pgn(
            "Fried Liver",
            "*",
            "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7",
        ),
        idea: "Ng5 hits f7. After the pawns trade, Nxf7 pulls the king onto f7. It is not mate. The king in the center is the point of the attack.",
    },
    {
        name: "Magnus Smith",
        opening: "Sicilian, Dragon",
        winner: "White",
        pgn: pgn(
            "Magnus Smith Trap",
            "*",
            "1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 Nc6 6. Bc4 g6 7. Nxc6 bxc6 8. e5 dxe5 9. Bxf7+ Kxf7 10. Qxd8",
        ),
        idea: "g6 and then dxe5 open a path for the queen. Bxf7+ takes the king off the queen, and Qxd8 wins it.",
    },
    {
        name: "Blackburne Shilling",
        opening: "Italian Game",
        winner: "Black",
        pgn: pgn(
            "Blackburne Shilling",
            "0-1",
            "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#",
        ),
        idea: "Nd4 leaves the e5 pawn hanging on purpose. After the knight takes, Qg5 hits g2. Nxf7 loses: the queen takes on g2, checks on e4, and the knight mates on f3.",
    },
    {
        name: "Stafford Gambit",
        opening: "Petrov Defense",
        winner: "Black",
        pgn: pgn(
            "Stafford Gambit",
            "0-1",
            "1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nc6 4. Nxc6 dxc6 5. d3 Bc5 6. Bg5 Nxe4 7. Bxd8 Bxf2+ 8. Ke2 Bg4#",
        ),
        idea: "White takes on e5 and then on c6. Bc5 and Nxe4 set the queen as bait. Bg5 wins the queen, and Bxf2+ Ke2 Bg4 is mate anyway.",
    },
    {
        name: "Fishing Pole",
        opening: "Ruy Lopez",
        winner: "Black",
        pgn: pgn(
            "Fishing Pole",
            "*",
            "1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 4. O-O Ng4 5. h3 h5 6. hxg4 hxg4 7. Nh2 Qh4",
        ),
        idea: "Ng4 invites h3 and hxg4, which opens the h-file. Qh4 attacks the knight on h2. It is an attack, not a forced mate: a slow move such as d3 allows Qxh2#.",
    },
    {
        name: "Elephant Trap",
        opening: "Queen's Gambit Declined",
        winner: "Black",
        pgn: pgn(
            "Elephant Trap",
            "*",
            "1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7 5. cxd5 exd5 6. Nxd5 Nxd5 7. Bxd8 Bb4+ 8. Qd2 Bxd2+ 9. Kxd2 Kxd8",
        ),
        idea: "The knight on f6 looks pinned to the queen. It is not. Nxd5 grabs a pawn, the bishop takes the queen, and Bb4+ brings the queen back. Black is left a piece ahead.",
    },
    {
        name: "Noah's Ark",
        opening: "Ruy Lopez",
        winner: "Black",
        pgn: pgn(
            "Noah's Ark",
            "*",
            "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 d6 5. d4 b5 6. Bb3 Nxd4 7. Nxd4 exd4 8. Qxd4 c5 9. Qd5 Be6 10. Qc6+ Bd7 11. Qd5 c4",
        ),
        idea: "The bishop on b3 is caught behind a6, b5, and c5. c4 attacks it. Ba4 loses to b5, and Bxc4 loses to bxc4.",
    },
    {
        name: "Lasker Trap",
        opening: "Albin Countergambit",
        winner: "Black",
        pgn: pgn(
            "Lasker Trap",
            "*",
            "1. d4 d5 2. c4 e5 3. dxe5 d4 4. e3 Bb4+ 5. Bd2 dxe3 6. Bxb4 exf2+ 7. Ke2 fxg1=N+ 8. Rxg1 Bg4+",
        ),
        idea: "e3 tries to get rid of the d4 pawn and loses. The pawn promotes to a knight with check. If the rook takes, Bg4+ follows, and Bxd1 wins the queen after Ke1, Ke3, or Kf2.",
    },
    {
        name: "Kieninger Trap",
        opening: "Budapest Gambit",
        winner: "Black",
        pgn: pgn(
            "Kieninger Trap",
            "0-1",
            "1. d4 Nf6 2. c4 e5 3. dxe5 Ng4 4. Bf4 Nc6 5. Nf3 Bb4+ 6. Nbd2 Qe7 7. a3 Ngxe5 8. axb4 Nd3#",
        ),
        idea: "a3 attacks the bishop, and Ngxe5 sets the mate. axb4 walks into Nd3. The queen on e7 pins the pawn on e2, so the king has no square.",
    },
    {
        name: "Englund Gambit",
        opening: "Englund Gambit",
        winner: "Black",
        pgn: pgn(
            "Englund Gambit",
            "0-1",
            "1. d4 e5 2. dxe5 Nc6 3. Nf3 Qe7 4. Bf4 Qb4+ 5. Bd2 Qxb2 6. Bc3 Bb4 7. Qd2 Bxc3 8. Qxc3 Qc1#",
        ),
        idea: "The queen checks on b4 and takes on b2. Bc3 is the mistake. Bb4 removes the bishop, and Qc1 is mate.",
    },
    {
        name: "Tarrasch Trap",
        opening: "Queen's Gambit Declined",
        winner: "Black",
        pgn: pgn(
            "Tarrasch Trap",
            "*",
            "1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 13. dxe5 Nxe5 14. Nxe5 Qxe5",
        ),
        idea: "The trades on e5 look equal. Qxe5 attacks the rook on c3 along the rank. The rook has to move, or it is lost.",
    },
];

function bare(san: string) {
    return san.replace(/[+#!?]/g, "");
}

export function openingOf(sans: string[]): { name: string; plies: number } | null {
    const seq = sans.map(bare).join(" ");
    let found: { name: string; plies: number } | null = null;
    for (const [prefix, name] of OPENINGS) {
        if (seq === prefix || seq.startsWith(`${prefix} `)) {
            const plies = prefix.split(" ").length;
            if (!found || plies > found.plies) found = { name, plies };
        }
    }
    return found;
}

function joinPieces(labels: string[]) {
    if (labels.length === 0) return "";
    if (labels.length === 1) return labels[0];
    if (labels.length === 2) return `${labels[0]} and the ${labels[1]}`;
    return `${labels.slice(0, -1).join(", the ")}, and the ${labels[labels.length - 1]}`;
}

function other(color: Color): Color {
    return color === "white" ? "black" : "white";
}

function attackedBy(pos: Chess, square: number, color: Color) {
    for (const from of pos.board[color]) {
        const piece = pos.board.get(from);
        if (piece && attacks(piece, from, pos.board.occupied).has(square)) return true;
    }
    return false;
}

function loose(pos: Chess, color: Color) {
    const labels: string[] = [];
    for (const square of pos.board[color]) {
        const piece = pos.board.get(square);
        if (!piece || piece.role === "king" || piece.role === "pawn") continue;
        if (attackedBy(pos, square, other(color)) && !attackedBy(pos, square, color)) {
            labels.push(`${ROLE[piece.role]} on ${makeSquare(square)}`);
        }
    }
    return labels.slice(0, 3);
}

function attackedEnemies(pos: Chess, square: number) {
    const piece = pos.board.get(square);
    if (!piece) return [];
    const hits = attacks(piece, square, pos.board.occupied);
    const labels: string[] = [];
    for (const target of hits) {
        const enemy = pos.board.get(target);
        if (enemy && enemy.color !== piece.color) {
            labels.push(`${ROLE[enemy.role]} on ${makeSquare(target)}`);
        }
    }
    return labels.slice(0, 3);
}

function mateInOne(pos: Chess) {
    for (const [from, dests] of pos.allDests()) {
        const piece = pos.board.get(from);
        for (const to of dests) {
            const rank = squareRank(to);
            const promotion =
                piece?.role === "pawn" && (rank === 0 || rank === 7) ? "queen" : undefined;
            const trial = pos.clone();
            trial.play({ from, to, promotion });
            if (trial.isCheckmate()) return true;
        }
    }
    return false;
}

function mateDistance(score: TreeNode["score"], pos: Chess): string | null {
    if (pos.isCheckmate()) return "Checkmate. There is no reply.";
    const value = score?.value;
    if (value?.type === "mate" && value.value < 0) {
        const distance = Math.abs(value.value);
        return distance === 1
            ? "Mate in 1 is on the board for the opponent."
            : `Mate in ${distance} is on the board for the opponent.`;
    }
    if (mateInOne(pos)) return "Mate in 1 is on the board for the opponent.";
    return null;
}

export function coachFor(node: TreeNode, sans: string[]): CoachNote {
    const [pos] = positionFromFen(node.fen);
    if (!pos) {
        return {
            threats: "This position could not be read.",
            targets: "",
            theory: "",
            key: "",
        };
    }
    const mover: Color = pos.turn === "white" ? "black" : "white";
    const mate = mateDistance(node.score, pos);
    let threats = mate ?? "";
    if (!threats) {
        const bits: string[] = [];
        if (pos.isCheck()) bits.push("The king is in check.");
        const hanging = loose(pos, mover);
        if (hanging.length) {
            const verb = hanging.length === 1 ? "is" : "are";
            bits.push(`The ${joinPieces(hanging)} ${verb} loose.`);
        }
        threats = bits.join(" ") || "No check, and nothing of value is hanging.";
    }

    let targets = "The move does not attack an enemy piece.";
    if (node.move && isNormal(node.move)) {
        const landed = node.move as NormalMove;
        const piece = pos.board.get(landed.to);
        const hits = attackedEnemies(pos, landed.to);
        if (piece && hits.length) {
            targets = `The ${ROLE[piece.role]} on ${makeSquare(landed.to)} attacks the ${joinPieces(hits)}.`;
        } else if (piece) {
            targets = `The ${ROLE[piece.role]} does not attack an enemy piece from ${makeSquare(landed.to)}.`;
        }
    }

    const opening = openingOf(sans);
    let theory: string;
    if (opening && opening.plies === sans.length) {
        theory = `${opening.name}. This move is still in a main line.`;
    } else if (opening && sans.length < 24) {
        theory = `Left the ${opening.name}. It is no longer in that main line.`;
    } else if (node.halfMoves < 16) {
        theory = "Out of the opening book.";
    } else {
        theory = "Past the opening. The name of the line no longer decides the move.";
    }

    const key = isKeyNode(node)
        ? `Yes. ${node.annotations.find((mark) => KEY.has(mark)) ?? "Turning point"}.`
        : "No. The evaluation stays in the same shape.";

    return { threats, targets, theory, key };
}

export function isKeyNode(node: TreeNode) {
    return node.annotations.some((mark) => KEY.has(mark));
}

export function nextKeyPath(root: TreeNode, position: number[]) {
    const main = [...treeIteratorMainLine(root)];
    const here = position.join(",");
    const start = main.findIndex((item) => item.position.join(",") === here);
    const from = start < 0 ? 0 : start;
    for (let offset = 1; offset <= main.length; offset++) {
        const item = main[(from + offset) % main.length];
        if (isKeyNode(item.node)) return item.position;
    }
    return null;
}

function harmonic(values: number[]) {
    if (!values.length) return null;
    const sum = values.reduce((total, value) => total + 1 / Math.max(1, value), 0);
    return values.length / sum;
}

function phaseAt(index: number, phases: ReturnType<typeof getGamePhases>): Phase {
    if (phases.endgamePly !== null && index >= phases.endgamePly) return "endgame";
    if (phases.middlegamePly !== null && index >= phases.middlegamePly) return "middlegame";
    return "opening";
}

function accuracyOf(
    prev: NonNullable<TreeNode["score"]>,
    next: NonNullable<TreeNode["score"]>,
    color: Color,
) {
    const cap = (score: NonNullable<TreeNode["score"]>) => {
        let cp = score.value.value;
        if (color === "black") cp *= -1;
        if (score.value.type === "mate") cp = 1000 * Math.sign(cp);
        return Math.max(-1000, Math.min(1000, cp));
    };
    const win = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
    const loss = Math.max(0, win(cap(prev)) - win(cap(next)));
    return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669 + 1));
}

export function stageAccuracy(root: TreeNode): Record<Color, Record<Phase, StageScore>> {
    const main = [...treeIteratorMainLine(root)];
    const boards: Chess[] = [];
    for (const item of main) {
        const [board] = positionFromFen(item.node.fen);
        if (!board) return emptyStages();
        boards.push(board);
    }
    const phases = getGamePhases(boards);
    const buckets: Record<Color, Record<Phase, number[]>> = {
        white: { opening: [], middlegame: [], endgame: [] },
        black: { opening: [], middlegame: [], endgame: [] },
    };
    for (let index = 1; index < main.length; index++) {
        const node = main[index].node;
        const prev = main[index - 1].node;
        if (!node.score || !prev.score) continue;
        const color: Color = node.halfMoves % 2 === 1 ? "white" : "black";
        buckets[color][phaseAt(index - 1, phases)].push(accuracyOf(prev.score, node.score, color));
    }
    const pack = (color: Color) => ({
        opening: packPhase(buckets[color].opening),
        middlegame: packPhase(buckets[color].middlegame),
        endgame: packPhase(buckets[color].endgame),
    });
    return { white: pack("white"), black: pack("black") };
}

function packPhase(values: number[]): StageScore {
    const accuracy = harmonic(values);
    if (accuracy === null) return null;
    return { accuracy, count: values.length };
}

function emptyStages(): Record<Color, Record<Phase, StageScore>> {
    const empty = { opening: null, middlegame: null, endgame: null };
    return { white: { ...empty }, black: { ...empty } };
}

export function pathSans(root: TreeNode, position: number[]) {
    const sans: string[] = [];
    let node = root;
    for (const index of position) {
        const child = node.children[index];
        if (!child?.san) break;
        sans.push(child.san);
        node = child;
    }
    return sans;
}
