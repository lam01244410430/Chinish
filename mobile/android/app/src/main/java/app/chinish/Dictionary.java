package app.chinish;

import android.content.Context;
import android.database.Cursor;
import android.database.DatabaseUtils;
import android.database.sqlite.SQLiteDatabase;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class Dictionary {
    private static final int PAGE_SIZE = 20;
    private static final int MAX_SENTENCE = 100;
    private static final int MAX_WORD = 12;
    private static final String COLUMNS = "id,simplified,traditional,pinyin,numbered,vi,en,hanviet,pos,level,source";
    private final Context context;
    private SQLiteDatabase db;

    Dictionary(Context context) {
        this.context = context;
    }

    private SQLiteDatabase database() throws IOException {
        if (db != null) return db;
        long installed = new File(context.getPackageCodePath()).lastModified();
        File folder = context.getNoBackupFilesDir();
        File cached = new File(folder, "dictionary-" + installed + ".sqlite");
        if (!cached.isFile()) {
            File temp = File.createTempFile("dictionary-", ".tmp", folder);
            try {
                try (InputStream in = context.getAssets().open("public/generated/dictionary.sqlite");
                     FileOutputStream out = new FileOutputStream(temp)) {
                    byte[] buffer = new byte[64 * 1024];
                    int count;
                    while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
                }
                if (!temp.renameTo(cached)) throw new IOException("Cannot cache offline dictionary");
                File[] older = folder.listFiles((dir, name) ->
                    name.startsWith("dictionary-") && name.endsWith(".sqlite") && !name.equals(cached.getName()));
                if (older != null) for (File file : older) file.delete();
            } finally {
                temp.delete();
            }
        }
        db = SQLiteDatabase.openDatabase(cached.getPath(), null, SQLiteDatabase.OPEN_READONLY);
        return db;
    }

    synchronized JSONObject search(String raw, int offset) throws IOException, JSONException {
        String query = raw.trim().toLowerCase(Locale.ROOT);
        if (query.isEmpty() || query.length() > MAX_SENTENCE) return page(new JSONArray());
        String rank;
        List<String> params = new ArrayList<>();
        if (containsHan(query)) {
            // Spellings such as B超 and 卡拉OK are case-sensitive; accept either case as typed.
            String typed = raw.trim();
            StringBuilder union = new StringBuilder();
            for (String form : new LinkedHashSet<>(Arrays.asList(typed, typed.toUpperCase(Locale.ROOT), query))) {
                String end = form + new String(Character.toChars(Character.MAX_CODE_POINT));
                if (union.length() > 0) union.append(" UNION ALL ");
                union.append("SELECT rowid AS doc, CASE WHEN simplified=? THEN 0 ELSE 1 END AS rank FROM word WHERE simplified>=? AND simplified<?"
                    + " UNION ALL SELECT rowid, CASE WHEN traditional=? THEN 0 ELSE 1 END FROM word WHERE traditional>=? AND traditional<?");
                params.addAll(Arrays.asList(form, form, end, form, form, end));
            }
            rank = union.toString();
        } else {
            String normalized = Normalizer.normalize(query, Normalizer.Form.NFD);
            String fold = normalized.replace("đ", "d").replaceAll("\\p{M}+", "");
            String plain = normalized.replace("u\u0308", "v").replace("u:", "v").replaceAll("[^a-z]", "");
            String numbered = query.replaceAll("\\s+", "");
            String phrase = fold.replaceAll("[^a-z0-9]+", " ").trim();
            if (phrase.isEmpty()) return page(new JSONArray());
            rank = "SELECT rowid AS doc, 0 AS rank FROM word WHERE numbered=?"
                + " UNION ALL SELECT rowid, 1 FROM word WHERE plain=?"
                + " UNION ALL SELECT docid, 2 FROM gloss WHERE gloss MATCH ?";
            params.addAll(Arrays.asList(numbered, plain, "\"" + phrase + "\""));
            if (plain.length() >= 2) {
                rank += " UNION ALL SELECT rowid, 3 FROM word WHERE plain>? AND plain<?";
                params.addAll(Arrays.asList(plain, plain + "{"));
            }
        }
        params.add(Integer.toString(Math.max(0, offset)));
        String sql = "WITH candidates AS (" + rank + "), ranked AS (SELECT doc, MIN(rank) AS rank FROM candidates GROUP BY doc)"
            + " SELECT " + COLUMNS + " FROM ranked JOIN word ON word.rowid=ranked.doc"
            + " ORDER BY ranked.rank, coalesce(level, 10), length(simplified), simplified, id LIMIT " + (PAGE_SIZE + 1) + " OFFSET ?";
        return page(rows(sql, params.toArray(new String[0])));
    }

    synchronized JSONObject level(String level, int offset, boolean defined) throws IOException, JSONException {
        String where = " FROM word WHERE id IN (SELECT word FROM hsk WHERE level=?)"
            + (defined ? " AND (vi <> '[]' OR en <> '[]')" : "");
        JSONObject result = page(rows("SELECT " + COLUMNS + where + " ORDER BY simplified, id LIMIT " + (PAGE_SIZE + 1) + " OFFSET ?",
            new String[]{level, Integer.toString(Math.max(0, offset))}));
        if (defined) result.put("total", DatabaseUtils.longForQuery(database(), "SELECT COUNT(*)" + where, new String[]{level}));
        return result;
    }

    synchronized JSONArray practice(String level) throws IOException, JSONException {
        return rows("SELECT id,simplified,pinyin,vi,en FROM word WHERE id IN (SELECT word FROM hsk WHERE level=?)"
            + " AND vi <> '[]' AND pinyin <> '' ORDER BY random() LIMIT 60", new String[]{level});
    }

    private static JSONObject page(JSONArray rows) throws JSONException {
        boolean more = rows.length() > PAGE_SIZE;
        if (more) rows.remove(PAGE_SIZE);
        return new JSONObject().put("words", rows).put("more", more);
    }

    /** Splits a pasted sentence into the longest dictionary words, keeping unknown spans as typed. */
    synchronized JSONArray segment(String raw) throws IOException, JSONException {
        String text = raw.trim();
        if (text.length() > MAX_SENTENCE) text = text.substring(0, text.offsetByCodePoints(0, text.codePointCount(0, MAX_SENTENCE)));
        int[] points = text.codePoints().toArray();
        JSONArray parts = new JSONArray();
        StringBuilder unknown = new StringBuilder();
        for (int start = 0; start < points.length;) {
            JSONObject word = null;
            int length = 0;
            // Words such as B超 or T恤 start with a Latin letter.
            if (Character.isLetterOrDigit(points[start])) {
                for (length = Math.min(MAX_WORD, points.length - start); length > 0; length--) {
                    String candidate = new String(points, start, length);
                    if (!containsHan(candidate)) break;
                    JSONArray found = rows("SELECT " + COLUMNS + " FROM word WHERE simplified=?1 OR traditional=?1"
                        + " ORDER BY coalesce(level, 10), id LIMIT 1", new String[]{candidate});
                    if (found.length() > 0) {
                        word = found.getJSONObject(0);
                        break;
                    }
                }
            }
            if (word == null) {
                unknown.appendCodePoint(points[start++]);
                continue;
            }
            if (unknown.length() > 0) {
                parts.put(new JSONObject().put("text", unknown.toString()));
                unknown.setLength(0);
            }
            parts.put(new JSONObject().put("text", new String(points, start, length)).put("word", word));
            start += length;
        }
        if (unknown.length() > 0) parts.put(new JSONObject().put("text", unknown.toString()));
        return parts;
    }

    private static boolean containsHan(String text) {
        for (int index = 0; index < text.length();) {
            int cp = text.codePointAt(index);
            if ((cp >= 0x3400 && cp <= 0x9fff) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x20000 && cp <= 0x323af)) {
                return true;
            }
            index += Character.charCount(cp);
        }
        return false;
    }

    synchronized JSONObject detail(String id) throws IOException, JSONException {
        JSONArray words = rows("SELECT " + COLUMNS + " FROM word WHERE id=?", new String[]{id});
        if (words.length() == 0) return null;
        JSONObject word = words.getJSONObject(0);
        // Schema 3 packs carry senses and synonyms and link examples to a
        // sense ordinal; schema 4 adds distinctions. Older packs lack those
        // tables/column, so every read below is guarded and old packs keep
        // working unchanged.
        boolean exampleSense = hasColumn("example", "sense");
        JSONArray examples = new JSONArray();
        try (Cursor c = database().rawQuery("SELECT zh,pinyin,vi,en,reference"
                + (exampleSense ? ",sense" : "") + " FROM example WHERE word=?", new String[]{id})) {
            while (c.moveToNext()) {
                JSONObject example = new JSONObject();
                for (int i = 0; i < c.getColumnCount(); i++) {
                    if ("sense".equals(c.getColumnName(i))) {
                        example.put("sense", c.isNull(i) ? JSONObject.NULL : c.getInt(i));
                    } else {
                        example.put(c.getColumnName(i), c.getString(i));
                    }
                }
                examples.put(example);
            }
        }
        JSONArray senses = new JSONArray();
        if (hasTable("sense")) {
            try (Cursor c = database().rawQuery(
                    "SELECT ordinal,pos,meaning_vi,meaning_en,definition_zh,grammar_pattern"
                        + " FROM sense WHERE word=? ORDER BY ordinal", new String[]{id})) {
                while (c.moveToNext()) {
                    JSONObject sense = new JSONObject();
                    sense.put("ordinal", c.getInt(0));
                    sense.put("pos", c.getString(1));
                    sense.put("meaningVi", c.getString(2));
                    sense.put("meaningEn", c.getString(3));
                    sense.put("definitionZh", c.getString(4));
                    sense.put("grammarPattern", c.getString(5));
                    senses.put(sense);
                }
            }
        }
        return word.put("examples", examples).put("senses", senses)
            .put("synonyms", related(id, "synonym")).put("antonyms", related(id, "antonym"))
            .put("distinctions", distinctions(id));
    }

    private boolean hasTable(String table) throws IOException {
        return DatabaseUtils.longForQuery(database(),
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?", new String[]{table}) > 0;
    }

    private boolean hasColumn(String table, String column) throws IOException {
        try (Cursor c = database().rawQuery("PRAGMA table_info(" + table + ")", null)) {
            while (c.moveToNext()) if (column.equals(c.getString(1))) return true;
        }
        return false;
    }

    private JSONArray related(String id, String table) throws IOException, JSONException {
        if (!hasTable(table)) return new JSONArray();
        return rows("SELECT " + COLUMNS + " FROM " + table + " JOIN word ON word.id=" + table + ".related"
            + " WHERE " + table + ".word=? ORDER BY simplified, id", new String[]{id});
    }

    /**
     * Near-synonym distinctions for this word, oriented so this word's note
     * is currentNote and the paired word is other (current word first in
     * the UI). Stored pairs are canonical; either side may be this word.
     */
    private JSONArray distinctions(String id) throws IOException, JSONException {
        if (!hasTable("distinction")) return new JSONArray();
        JSONArray flat = rows("SELECT " + COLUMNS.replaceAll("(^|,)", "$1word.")
            + ",distinction.same AS same"
            + ",CASE WHEN distinction.word_a=? THEN distinction.a_note ELSE distinction.b_note END AS currentNote"
            + ",CASE WHEN distinction.word_a=? THEN distinction.b_note ELSE distinction.a_note END AS otherNote"
            + ",distinction.ordinal AS ordinal FROM distinction"
            + " JOIN word ON word.id=CASE WHEN distinction.word_a=? THEN distinction.word_b ELSE distinction.word_a END"
            + " WHERE distinction.word_a=? OR distinction.word_b=?"
            + " ORDER BY distinction.ordinal, word.id",
            new String[]{id, id, id, id, id});
        JSONArray result = new JSONArray();
        for (int i = 0; i < flat.length(); i++) {
            JSONObject row = flat.getJSONObject(i);
            JSONObject other = new JSONObject();
            for (String column : COLUMNS.split(",")) other.put(column, row.opt(column));
            result.put(new JSONObject()
                .put("other", other)
                .put("same", row.opt("same"))
                .put("currentNote", row.opt("currentNote"))
                .put("otherNote", row.opt("otherNote"))
                .put("ordinal", row.optInt("ordinal")));
        }
        return result;
    }

    private JSONArray rows(String sql, String[] values) throws IOException, JSONException {
        JSONArray result = new JSONArray();
        try (Cursor c = database().rawQuery(sql, values)) {
            while (c.moveToNext()) {
                JSONObject word = new JSONObject();
                for (int i = 0; i < c.getColumnCount(); i++) {
                    String name = c.getColumnName(i);
                    String value = c.getString(i);
                    if ("vi".equals(name) || "en".equals(name) || "pos".equals(name)) word.put(name, new JSONArray(value));
                    else word.put(name, value);
                }
                result.put(word);
            }
        }
        return result;
    }

    synchronized void close() {
        if (db != null) db.close();
    }
}
