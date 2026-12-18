import { Button, Group, Modal, Paper, ScrollArea, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { atom, useAtom, useAtomValue, useSetAtom } from "jotai";
import { useContext, useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { activeTabAtom, engineMovesFamily, enginesAtom, tabsAtom } from "@/state/atoms";
import { getVariationLine } from "@/utils/chess";
import { positionFromFen } from "@/utils/chessops";
import { coachFor, nextKeyPath, pathSans, stageAccuracy, TRAPS, type Phase } from "@/utils/ply";
import { createTab } from "@/utils/tabs";

export const trapsOpenAtom = atom(false);

const PHASES: [Phase, string][] = [
  ["opening", "Open"],
  ["middlegame", "Mid"],
  ["endgame", "End"],
];

function stageLine(side: ReturnType<typeof stageAccuracy>["white"]) {
  return PHASES.map(([phase, label]) => {
    const score = side[phase];
    return score ? `${label} ${score.accuracy.toFixed(0)}` : `${label} —`;
  }).join("  ");
}

export function TrapsModal() {
  const [open, setOpen] = useAtom(trapsOpenAtom);
  const setTabs = useSetAtom(tabsAtom);
  const setActiveTab = useSetAtom(activeTabAtom);
  const [selected, setSelected] = useState(0);
  const trap = TRAPS[selected] ?? TRAPS[0];

  return (
    <Modal opened={open} onClose={() => setOpen(false)} title="Opening traps" size="lg">
      <Group align="stretch" wrap="nowrap">
        <ScrollArea h={360} w={220}>
          <Stack gap={4}>
            {TRAPS.map((item, index) => (
              <Button
                key={item.name}
                variant={index === selected ? "light" : "subtle"}
                justify="flex-start"
                onClick={() => setSelected(index)}
              >
                {item.name}
              </Button>
            ))}
          </Stack>
        </ScrollArea>
        <Stack gap="xs" style={{ flex: 1 }}>
          <Text fw={600}>
            {trap.opening} · {trap.winner}
          </Text>
          <Text size="sm">{trap.idea}</Text>
          <Button
            onClick={() => {
              void createTab({
                tab: { name: trap.name, type: "analysis" },
                setTabs,
                setActiveTab,
                pgn: trap.pgn,
              });
              setOpen(false);
            }}
          >
            Load on the board
          </Button>
        </Stack>
      </Group>
    </Modal>
  );
}

function PlyReview() {
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const position = useStore(store, (s) => s.position);
  const rootFen = useStore(store, (s) => s.root.fen);
  const goToPrevious = useStore(store, (s) => s.goToPrevious);
  const goToMove = useStore(store, (s) => s.goToMove);
  const makeMoves = useStore(store, (s) => s.makeMoves);
  const variation = useStore(store, (s) => getVariationLine(s.root, s.position));
  const activeTab = useAtomValue(activeTabAtom);
  const engines = useAtomValue(enginesAtom);
  const loaded = (engines ?? []).find((engine) => engine.loaded);
  const engineLines = useAtomValue(
    engineMovesFamily({ engine: loaded?.id ?? "", tab: activeTab ?? "" }),
  );
  const [, setTrapsOpen] = useAtom(trapsOpenAtom);
  const [retry, setRetry] = useState<{ human: "white" | "black"; fromFen: string } | null>(null);
  const answered = useRef("");

  const node = useStore(store, (s) => s.currentNode());
  const sans = pathSans(root, position);
  const note = coachFor(node, sans);
  const stages = stageAccuracy(root);
  const hasStage = (["white", "black"] as const).some((side) =>
    PHASES.some(([phase]) => stages[side][phase]),
  );
  const lineKey = `${rootFen}:${variation.join(",")}`;
  const reply = engineLines.get(lineKey)?.[0]?.uciMoves[0] ?? "";
  const pv = engineLines.get(lineKey)?.[0]?.uciMoves ?? [];

  useEffect(() => {
    if (!retry || !reply) return;
    const [pos] = positionFromFen(node.fen);
    if (!pos || pos.turn === retry.human || pos.isEnd() || node.fen === retry.fromFen) return;
    let parent = root;
    for (const index of position.slice(0, -1)) parent = parent.children[index];
    if (parent.fen !== retry.fromFen) return;
    const token = `${node.fen}:${reply}`;
    if (answered.current === token) return;
    answered.current = token;
    makeMoves({ payload: [reply], mainline: false, changeHeaders: false });
  }, [retry, reply, node.fen, makeMoves, position, root]);

  function showLine() {
    if (pv.length === 0) {
      notifications.show({
        message: "Turn on an engine. The line is the continuation it is showing for this position.",
      });
      return;
    }
    const before = position.length;
    makeMoves({ payload: pv.slice(0, 8), mainline: false, changeHeaders: false });
    goToMove(store.getState().position.slice(0, before + 1));
  }

  function startRetry() {
    if (position.length === 0) {
      notifications.show({ message: "Pick the move you want to try again." });
      return;
    }
    if (!loaded) {
      notifications.show({ message: "Turn on an engine. It answers after your move." });
      return;
    }
    const human = node.halfMoves % 2 === 1 ? "white" : "black";
    let parent = root;
    for (const index of position.slice(0, -1)) parent = parent.children[index];
    goToPrevious();
    setRetry({ human, fromFen: parent.fen });
  }

  function jumpMoment() {
    const next = nextKeyPath(root, position);
    if (!next) {
      notifications.show({ message: "Generate a report first. Key moments are the marked moves." });
      return;
    }
    setRetry(null);
    goToMove(next);
  }

  return (
    <Paper withBorder p="xs">
      <Stack gap={6}>
        <Group justify="space-between">
          <Text size="sm" fw={600}>
            Coach
          </Text>
          <Text size="xs" c="dimmed">
            {retry && node.fen === retry.fromFen ? `Retry: play a move for ${retry.human}` : "Ply"}
          </Text>
        </Group>
        {hasStage && (
          <Stack gap={0}>
            <Text size="xs">White {stageLine(stages.white)}</Text>
            <Text size="xs">Black {stageLine(stages.black)}</Text>
          </Stack>
        )}
        <Text size="sm">{note.threats}</Text>
        <Text size="sm">{note.targets}</Text>
        <Text size="sm">{note.theory}</Text>
        <Text size="sm">Key moment: {note.key}</Text>
        <Group gap={6} grow>
          <Button size="xs" variant="default" onClick={showLine}>
            Line
          </Button>
          <Button size="xs" variant="default" onClick={startRetry}>
            Retry
          </Button>
          <Button size="xs" variant="default" onClick={jumpMoment}>
            Moment
          </Button>
          <Button size="xs" variant="default" onClick={() => setTrapsOpen(true)}>
            Traps
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}

export default PlyReview;
