package app.chinish;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Guest review cards. Unlike the dictionary copy, this database is the learner's only record. */
final class StudyStore extends SQLiteOpenHelper {
    StudyStore(Context context) {
        super(context, "study.sqlite", null, 1);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE card (word TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int from, int to) {}

    JSONArray cards() throws JSONException {
        JSONArray cards = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT data FROM card ORDER BY word", null)) {
            while (c.moveToNext()) cards.put(new JSONObject(c.getString(0)));
        }
        return cards;
    }

    void put(String word, String data) {
        ContentValues values = new ContentValues();
        values.put("word", word);
        values.put("data", data);
        getWritableDatabase().insertWithOnConflict("card", null, values, SQLiteDatabase.CONFLICT_REPLACE);
    }

    void remove(String word) {
        getWritableDatabase().delete("card", "word=?", new String[]{word});
    }
}
