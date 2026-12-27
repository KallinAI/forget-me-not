-- To Postgres "lunch/dinner" is a file, "done.Then" a computer and the 4 of "3-4 miles" minus four, so nobody found the second half of them.
-- Now a text is cut only where somebody who looks for its words cuts them (`cut` in `otherWords.ts`). "Don't" stays one word, or it would be somebody
-- called Don, and so do 6.50 and 1,250. What stands there letter for letter has the weight A, apart from what Postgres makes of it.
CREATE OR REPLACE FUNCTION log_words(said text) RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT to_tsvector('pg_catalog.english', its.words) || setweight(to_tsvector('pg_catalog.simple', its.words), 'A')
  FROM (
    SELECT regexp_replace(
      translate(regexp_replace(public.unaccent('public.unaccent', coalesce(said, '')), '(?<=n)[''’](?=t\M)|(?<=\d),(?=\d{3}(?!\d))', '', 'gi'), '/-+<>~', '      '),
      '\.(?!\d)|(?<!\d)\.', ' ', 'g'
    ) AS words
    -- So that it is worked out once, and not for each of the two.
    OFFSET 0
  ) AS its
$$;--> statement-breakpoint
REINDEX INDEX "days_words_idx";--> statement-breakpoint
REINDEX INDEX "entries_words_idx";--> statement-breakpoint
REINDEX INDEX "media_words_idx";--> statement-breakpoint
REINDEX INDEX "notes_words_idx";--> statement-breakpoint
ANALYZE "entries", "notes", "media", "days";
