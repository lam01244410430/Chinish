package app.chinish;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class OfflineDictionary {
    private static final int PAGE_SIZE = 24;
    private static final String COLUMNS = "id,simplified,traditional,pinyin,vi,en,hanviet,pos,level,source";
    private final Context context;
    private SQLiteDatabase db;

    OfflineDictionary(Context context) {
        this.context = context;
    }

    private SQLiteDatabase database() throws IOException {
        if (db != null) return db;
        long installed = new File(context.getPackageCodePath()).lastModified();
        File cached = new File(context.getCacheDir(), "dictionary-" + installed + ".sqlite");
        if (!cached.isFile()) {
            File temp = File.createTempFile("dictionary-", ".tmp", context.getCacheDir());
            try {
                try (InputStream in = context.getAssets().open("public/generated/dictionary.sqlite");
                     FileOutputStream out = new FileOutputStream(temp)) {
                    byte[] buffer = new byte[64 * 1024];
                    int count;
                    while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
                }
                if (!temp.renameTo(cached)) throw new IOException("Cannot cache offline dictionary");
                File[] older = context.getCacheDir().listFiles((dir, name) ->
                    name.startsWith("dictionary-") && name.endsWith(".sqlite") && !name.equals(cached.getName()));
                if (older != null) for (File file : older) file.delete();
            } finally {
                temp.delete();
            }
        }
        db = SQLiteDatabase.openDatabase(cached.getPath(), null, SQLiteDatabase.OPEN_READONLY);
        return db;
    }

    synchronized JSONArray search(String raw, int offset) throws IOException, JSONException {
        String query = raw.trim().toLowerCase(Locale.ROOT);
        if (query.isEmpty() || query.length() > 80) return new JSONArray();
        String rank;
        List<String> params = new ArrayList<>();
        if (containsHan(query)) {
            String end = query + new String(Character.toChars(Character.MAX_CODE_POINT));
            rank = "SELECT rowid AS doc, CASE WHEN simplified=? THEN 0 ELSE 1 END AS rank FROM word WHERE simplified>=? AND simplified<?"
                + " UNION ALL SELECT rowid, CASE WHEN traditional=? THEN 0 ELSE 1 END FROM word WHERE traditional>=? AND traditional<?";
            params.addAll(Arrays.asList(query, query, end, query, query, end));
        } else {
            String normalized = Normalizer.normalize(query, Normalizer.Form.NFD);
            String fold = normalized.replace("đ", "d").replaceAll("\\p{M}+", "");
            String plain = normalized.replace("u\u0308", "v").replace("u:", "v").replaceAll("[^a-z]", "");
            String numbered = query.replaceAll("\\s+", "");
            String phrase = fold.replaceAll("[^a-z0-9]+", " ").trim();
            if (phrase.isEmpty()) return new JSONArray();
            rank = "SELECT rowid AS doc, 0 AS rank FROM word WHERE numbered=?"
                + " UNION ALL SELECT rowid, 1 FROM word WHERE plain=?"
                + " UNION ALL SELECT docid, 2 FROM gloss WHERE gloss MATCH ?";
            params.addAll(Arrays.asList(numbered, plain, "\"" + phrase + "\""));
        }
        params.add(Integer.toString(Math.max(0, offset)));
        String sql = "WITH candidates AS (" + rank + "), ranked AS (SELECT doc, MIN(rank) AS rank FROM candidates GROUP BY doc)"
            + " SELECT " + COLUMNS + " FROM ranked JOIN word ON word.rowid=ranked.doc"
            + " ORDER BY ranked.rank, coalesce(level, 10), length(simplified), simplified, id LIMIT " + PAGE_SIZE + " OFFSET ?";
        return rows(sql, params.toArray(new String[0]));
    }

    synchronized JSONArray level(String level, int offset) throws IOException, JSONException {
        return rows("SELECT " + COLUMNS + " FROM word WHERE id IN (SELECT word FROM hsk WHERE level=?)"
            + " ORDER BY simplified, id LIMIT " + PAGE_SIZE + " OFFSET ?",
            new String[]{level, Integer.toString(Math.max(0, offset))});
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
        JSONArray examples = new JSONArray();
        try (Cursor c = database().rawQuery("SELECT zh,pinyin,vi,en,reference FROM example WHERE word=?", new String[]{id})) {
            while (c.moveToNext()) {
                JSONObject example = new JSONObject();
                for (int i = 0; i < c.getColumnCount(); i++) example.put(c.getColumnName(i), c.getString(i));
                examples.put(example);
            }
        }
        return word.put("examples", examples);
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
