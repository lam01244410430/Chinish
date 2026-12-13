# Dictionary administration

`/admin/dictionary` searches dictionary entries by word ID, simplified/traditional spelling, pinyin, and meanings. The HSK filter uses the lowest assigned HSK level (7 represents 7–9); the part-of-speech filter groups stored tags using the public dictionary's normalization. Admins edit word records, ordered structured senses, example attachments and outgoing synonyms/antonyms. The public preview reads the saved word, not unsaved form input.

Assignment moves an existing `HskTerm` to this word without changing its ID, source data or lesson links. It recalculates the minimum HSK level of both words. A word with HSK terms, review cards, or contributions cannot be deleted. Deleting an eligible word removes its examples, senses and relations. Deleting a sense detaches its examples from that sense but keeps them at word level.

## Import protection

Admin mutations write a `DictionaryOverride` in the same transaction as the edit and audit event. The main HSK importer (`pnpm db:import`, also used by `pnpm db:setup`) shares a database advisory lock with these mutations. It skips matching protected word, sense, example and relation upserts, preserves protected examples during Tatoeba cleanup, and keeps reassigned HSK terms on their editorial word while refreshing their upstream term fields. Deletions leave tombstones so upstream items are not silently recreated. Relations whose composite identity changes leave a tombstone for the previous identity. The rest of the word's unprotected children still receive source updates; imported provenance on edited rows is unchanged. No override reset is exposed in the dashboard.

The protection applies to `db:import`, not the separate curated or Wiktionary CLI importers. A future source release that conflicts with an edited spelling's unique key, or introduces an HSK term for a tombstoned word without a replacement, fails rather than overwriting editorial data. Offline packs are static exports and require rebuilding to include DB changes.

## Import observability

`/admin/imports` is read-only. Historical statistics and discrepancies are read from persisted `ImportRun` records, not calculated from today's dictionary. Current counts come from PostgreSQL; the Hán-Việt and Hanzi tree cards count entries in the bundled character datasets, not dictionary words with complete readings or decompositions. CLI workflows without an `ImportRun` record aren't represented.
