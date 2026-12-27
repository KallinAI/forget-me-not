import type { ListItemDTO, ListPageDTO } from "@forget-me-not/schema";
import type { QueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { norm } from "./draftThing";

/** Something that was moved from one list to another, and what it takes to put it back. */
export interface Moved {
  item: ListItemDTO;
  from: { id: string; name: string };
  to: { id: string; name: string };
  /** What came after it where it was, or null for the end. Left out when its place there was only a guess. */
  before?: string | null;
  /** It was on the other list already, and became one with that. */
  joined: boolean;
}

/** Puts a list the way it is now wherever it shows. */
const keep = (client: QueryClient, page: ListPageDTO) => client.setQueryData(["log", "list", page.id], page);

/** Moves something to another list. Null for `moved` when it is on neither, because it was taken off in the meantime. */
export async function moveItem(client: QueryClient, list: ListPageDTO, item: ListItemDTO, to: string): Promise<{ from: ListPageDTO; moved: Moved | null }> {
  const { from, to: there } = await api.moveToList(list.id, item.id, { to });
  keep(client, from);
  keep(client, there);
  const { id, line, thing, against } = item;
  const joined = !there.items.some((one) => one.id === id);
  // Plain words are on a list once, by themselves or as the name of something.
  const isThere = !joined || there.items.some((one) => (line === null ? one.thing.id === thing.id : norm(one.thing.name) === norm(line)));
  if (!isThere) return { from, moved: null };
  const before = against.length > 0 ? undefined : (list.items[list.items.findIndex((one) => one.id === id) + 1]?.id ?? null);
  return { from, moved: { item, from: list, to: there, before, joined } };
}

/** Puts it back on the list it came from, where it was, with everything it had. */
export async function putBack(client: QueryClient, { item, from, to, before, joined }: Moved): Promise<ListPageDTO> {
  if (!joined) {
    const both = await api.moveToList(to.id, item.id, { to: from.id, before });
    keep(client, both.from);
    keep(client, both.to);
    return both.to;
  }
  // The one that was there stays there. This one is gone, so it is put on its list anew.
  const { id, line, thing, note, suggestedBy, done } = item;
  const page = await api.addToList(from.id, id, {
    ...(line === null ? { thingId: thing.id } : { line }),
    note,
    suggestedBy: suggestedBy?.id,
    done: done && { date: done.date, entryId: done.entryId ?? undefined },
  });
  // What came after it may be gone by now. Then it stays where something new goes.
  const isPlaceThere = before === null || page.items.some((one) => one.id === before);
  const now = isPlaceThere ? await api.changeListItem(from.id, id, { before }) : page;
  keep(client, now);
  return now;
}
