import type { ListDTO } from "@forget-me-not/schema";
import { useState } from "react";
import { Chip, TextLink } from "./ui";

/** Lists to pick one from: those it fits, and one tap further the others. */
export function ListChips({ lists, fits, says, onPick }: { lists: ListDTO[]; fits: (list: ListDTO) => boolean; says: (name: string) => string; onPick: (list: ListDTO) => void }) {
  const [all, setAll] = useState(false);
  const fitting = lists.filter(fits);
  const offered = all || fitting.length === 0 ? lists : fitting;
  return (
    <>
      {offered.map((list) => (
        <Chip key={list.id} label={list.name} onPress={() => onPick(list)} accessibilityLabel={says(list.name)} />
      ))}
      {offered.length < lists.length ? <TextLink label="Other lists" onPress={() => setAll(true)} /> : null}
    </>
  );
}
