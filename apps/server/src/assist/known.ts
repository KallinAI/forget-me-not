import type { ThingKind, WorkMedium } from "@forget-me-not/schema";
import { and, asc, eq, isNull, type SQL, sql } from "drizzle-orm";
import { type AnyPgColumn, alias } from "drizzle-orm/pg-core";
import type { DbOrTx } from "../db/client.ts";
import { entries, lists, taggings, tags, things } from "../db/schema.ts";
import { isUnused } from "../placing.ts";
import { isOneOf } from "../queries.ts";
import { hintOf } from "../things.ts";
import type { FilledList } from "./filled.ts";
import type { KnownThing } from "./match.ts";
import type { DayMaterial } from "./prompt.ts";
import { isCloseFamily, isPartner } from "./relations.ts";
import { isOver, type OwnTag } from "./tagging.ts";
import type { OwnList } from "./wishDrafts.ts";

/** What the log knows already, as far as reading a note needs it. */

/** Everything in the log that a name could mean, each with a few words to tell it from its namesakes. */
export async function knownThings(db: DbOrTx, ownerId: string): Promise<KnownThing[]> {
  const place = alias(things, "place");
  const rows = await db
    .select({
      id: things.id,
      kind: things.kind,
      name: things.name,
      aliases: things.aliases,
      placeId: things.placeId,
      data: things.data,
      placeName: place.name,
    })
    .from(things)
    .leftJoin(place, eq(place.id, things.placeId))
    .where(eq(things.ownerId, ownerId))
    .orderBy(asc(things.name), asc(things.id));
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  const partners = rows.filter(({ kind, data }) => kind === "person" && isPartner(text(data.relationship))).flatMap(({ name, aliases }) => [name.split(/\s+/)[0] ?? name, name, ...aliases]);
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    name: row.name,
    aliases: row.aliases,
    placeId: row.placeId,
    located: typeof row.data.latitude === "number" && typeof row.data.longitude === "number",
    medium: row.kind === "work" ? (text(row.data.medium) as WorkMedium | null) : null,
    ...(row.kind === "place" && row.data.category !== undefined ? { isTown: row.data.category === "city" } : {}),
    ...(row.kind === "person" && row.data.public === true ? { isPublic: true } : {}),
    ...(row.kind === "person" && isCloseFamily(text(row.data.relationship), partners) ? { isClose: true } : {}),
    hint: hintOf(row, row.placeName),
  }));
}

/**
 * Entries that are what was made of some notes before, while all of those wait
 * to be read again. Nobody has changed them, so what they say may be the very
 * mistake that is to be put right. A reading that goes by it makes it again:
 * once "the Hollis gang" is somebody in the log, no rule says otherwise.
 */
const toReadAgain = (ownerId: string) => sql`
  select old.id from entries as old
  where old.owner_id = ${ownerId} and old.clio_at = old.updated_at
    and old.id in (select s.entry_id from entry_sources as s join notes as n on n.id = s.note_id where n.owner_id = ${ownerId} and n.read_state = 'waiting')
    and not exists (select 1 from entry_sources as s join notes as n on n.id = s.note_id where s.entry_id = old.id and n.read_state <> 'waiting')`;

/** What is in the log because of those entries alone. Whoever you named in an answer is there because of you. */
async function onlyInThose(db: DbOrTx, ownerId: string): Promise<Set<string>> {
  const found = await db.execute<{ id: string }>(sql`
    select t.id from things as t
    where t.owner_id = ${ownerId} and t.id in (select thing_id from entry_links where entry_id in (${toReadAgain(ownerId)})) and ${isUnused(toReadAgain(ownerId))}
      and not exists (select 1 from asked as a where a.owner_id = t.owner_id and a.state = 'answered' and position(t.id::text in a.made::text) > 0)`);
  return new Set(found.rows.map(({ id }) => id));
}

/** The people, places and tags there are to know a name by, the titles that are nobody's, and what they are of. Whoever everyone has heard of is no one of yours, so a first name is never theirs. */
export async function namesInLog(db: DbOrTx, ownerId: string): Promise<Pick<DayMaterial, "people" | "places" | "tags"> & { titles: string[]; works: { name: string; medium: WorkMedium | null }[] }> {
  const unsure = await onlyInThose(db, ownerId);
  const mine = (await knownThings(db, ownerId)).filter(({ id }) => !unsure.has(id));
  const named = (kind: ThingKind) => mine.filter((thing) => thing.kind === kind && !thing.isPublic).map(({ name, aliases, located, isClose }) => ({ name, aliases, located, ...(isClose ? { isClose } : {}) }));
  // Tags of entries only. A shelf of books that was imported says nothing about a day.
  const inUse = await db
    .selectDistinct({ name: tags.name })
    .from(tags)
    .innerJoin(taggings, and(eq(taggings.tagId, tags.id), eq(taggings.targetType, "entry")))
    .where(eq(tags.ownerId, ownerId))
    .orderBy(asc(tags.name));
  return { people: named("person"), places: named("place"), tags: inUse.map((tag) => tag.name), titles: named("work").flatMap(({ name, aliases }) => [name, ...aliases]), works: mine.filter(({ kind }) => kind === "work").map(({ name, medium }) => ({ name, medium })) };
}

/** More tags than this, and the ones that are seldom used are left out. */
const MOST_TAGS = 40;

/** How an entry begins, as a model is shown it with a tag. */
const beginningOf = (title: SQL | AnyPgColumn, body: SQL | AnyPgColumn) => sql<string | null>`left(coalesce(${title}, ${body}), 80)`;

/**
 * The tags on entries, the most used first, each with what it is for, what it
 * was last used for and what it says more about. Where you had the say goes
 * before what the assistant made of it. One you said the purpose of or gave
 * details to counts before anything has it. All that you said something of are
 * among them. Those of trips are only there for their details, or they would
 * crowd out the others. The ones in `asked` are there in any case. No note is an
 * example for a tag that only the reading before gave it.
 */
export async function tagsInUse(db: DbOrTx, ownerId: string, asked: readonly string[] = []): Promise<OwnTag[]> {
  const isGiven = sql`e.id not in (${toReadAgain(ownerId)}) or exists (select 1 from entry_sources as s join notes as n on n.id = s.note_id where s.entry_id = e.id and lower(t.name) in (select lower(put) from unnest(n.tags_on) as put))`;
  const shown = (what: SQL) => sql`(array_agg(${what} order by (e.clio_at is distinct from e.updated_at) desc, e.day desc nulls last, e.id) filter (where coalesce(e.title, e.body) is not null and (${isGiven})))[1:2]`;
  const rows = await db.execute<{ name: string; about: string | null; by_hand: boolean; before: string[] | null; before_ids: string[] | null; details: NonNullable<OwnTag["details"]> }>(sql`
    select t.name, t.about, t.by_hand, ${shown(beginningOf(sql`e.title`, sql`e.body`))} as before, ${shown(sql`e.id::text`)} as before_ids,
      coalesce((select json_agg(json_build_object('name', d.name, 'kind', d.kind) order by d.position, d.id) from tag_details as d where d.tag_id = t.id), '[]') as details
    from tags as t
    left join taggings as g on g.tag_id = t.id and g.target_type = 'entry'
    left join entries as e on e.id = g.target_id
    where t.owner_id = ${ownerId} and (e.id is not null or t.about is not null or t.by_hand or exists (select 1 from tag_details as d where d.tag_id = t.id) or t.name = any(${sql.param(asked)}::text[]))
    group by t.id, t.name
    order by count(e.id) desc, t.name`);
  const all = rows.rows.map(({ name, about, by_hand, before, before_ids, details }) => ({ name, about, byHand: by_hand, before: before ?? [], beforeIds: before_ids ?? [], details }));
  const isSaid = ({ about, byHand }: (typeof all)[number]) => about !== null || byHand;
  const others = all.filter((tag) => !isSaid(tag) && (tag.details.length > 0 || !isOver(tag)));
  return [...others.filter(({ name }, at) => at < MOST_TAGS || asked.includes(name)), ...all.filter(isSaid)];
}

/**
 * Whether the entries that a model is shown with tags are still there and begin
 * the same way. What you delete or write anew is not to be sent again, also not
 * as an example for something else.
 */
export async function stillBegin(db: DbOrTx, ownerId: string, shown: readonly OwnTag[]): Promise<boolean> {
  const examples = shown.flatMap(({ before, beforeIds = [] }) => beforeIds.map((id, at) => ({ id, words: before[at] })));
  if (examples.length === 0) return true;
  const there = await db
    .select({ id: entries.id, words: beginningOf(entries.title, entries.body) })
    .from(entries)
    .where(and(eq(entries.ownerId, ownerId), isOneOf(entries.id, examples.map(({ id }) => id))));
  const now = new Map(there.map(({ id, words }) => [id, words]));
  return examples.every(({ id, words }) => now.get(id) === words);
}

/** Your lists that fill themselves, each with its tag. */
export const filledOf = (db: DbOrTx, ownerId: string): Promise<(FilledList & { id: string })[]> =>
  db
    .select({ id: lists.id, name: lists.name, tag: tags.name })
    .from(lists)
    .innerJoin(tags, eq(tags.id, lists.tagId))
    .where(eq(lists.ownerId, ownerId))
    .orderBy(sql`lower(${lists.name})`);

/** Your lists that things are put on. One that fills itself from a tag is not among them. */
export const listsOf = (db: DbOrTx, ownerId: string): Promise<OwnList[]> =>
  db
    .select({ id: lists.id, name: lists.name, ranked: lists.ranked, ticksOff: lists.ticksOff, suggests: lists.suggests })
    .from(lists)
    .where(and(eq(lists.ownerId, ownerId), isNull(lists.tagId)))
    .orderBy(sql`lower(${lists.name})`);
