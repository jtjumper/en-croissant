import { Chess } from "chessops";
import { makeFen } from "chessops/fen";
import { parsePgn } from "chessops/pgn";
import { parseSan } from "chessops/san";
import { expect, test } from "vitest";
import { createNode, defaultTree } from "../treeReducer";
import { coachFor, nextKeyPath, openingOf, pathSans, stageAccuracy, TRAPS } from "../ply";

function playLine(sans: string[]) {
    const pos = Chess.default();
    const root = defaultTree().root;
    let node = root;
    for (const san of sans) {
        const move = parseSan(pos, san);
        expect(move).toBeTruthy();
        pos.play(move!);
        const child = createNode({
            fen: makeFen(pos.toSetup()),
            move: move!,
            san,
            halfMoves: node.halfMoves + 1,
        });
        node.children.push(child);
        node = child;
    }
    return root;
}

test("names an opening from the moves played", () => {
    expect(openingOf(["e4", "e5", "Nf3", "Nc6", "Bb5"])?.name).toBe("Ruy Lopez");
    expect(openingOf(["e4", "e5", "Qh5"])).toEqual({ name: "Open Game", plies: 2 });
});

test("the coach sees the mate in Scholar's mate", () => {
    const root = playLine(["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6"]);
    const node = root.children[0].children[0].children[0].children[0].children[0].children[0];
    const note = coachFor(node, pathSans(root, [0, 0, 0, 0, 0, 0]));
    expect(note.threats).toContain("Mate in 1");
    expect(note.targets).toContain("queen on h5");
    expect(note.theory).toContain("Open Game");
});

test("stage accuracy stays in the opening until the pieces thin out", () => {
    const root = playLine(["e4", "e5"]);
    const score = { value: { type: "cp" as const, value: 20 }, wdl: null };
    for (const item of [root, root.children[0], root.children[0].children[0]]) item.score = score;
    const stages = stageAccuracy(root);
    expect(stages.white.opening?.count).toBe(1);
    expect(stages.white.opening?.accuracy).toBeCloseTo(100, 0);
    expect(stages.white.endgame).toBeNull();
    expect(stages.black.middlegame).toBeNull();
});

test("key moments walk the main line", () => {
    const root = playLine(["e4", "e5", "Qh5"]);
    root.children[0].children[0].children[0].annotations = ["??"];
    expect(nextKeyPath(root, [])).toEqual([0, 0, 0]);
    expect(nextKeyPath(root, [0, 0, 0])).toEqual([0, 0, 0]);
});

test("every opening trap is a legal game", () => {
    expect(TRAPS.length).toBe(15);
    for (const trap of TRAPS) {
        const game = parsePgn(trap.pgn)[0];
        const pos = Chess.default();
        for (const move of game.moves.mainline()) {
            const parsed = parseSan(pos, move.san);
            expect(parsed, `${trap.name} ${move.san}`).toBeTruthy();
            pos.play(parsed!);
        }
        const mate = trap.pgn.includes("#");
        expect(mate ? pos.isCheckmate() : true).toBe(true);
    }
});
