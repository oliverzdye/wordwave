package app.wordwave.mobile;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import java.io.*;

public final class PhotoProvider extends ContentProvider {
    static final Uri PHOTO = Uri.parse("content://app.wordwave.mobile.photo/capture.jpg");
    static File file(Context context) { return new File(context.getCacheDir(), "capture.jpg"); }
    public boolean onCreate() { return true; }
    public String getType(Uri uri) { return "image/jpeg"; }
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!PHOTO.equals(uri)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(getContext()), ParcelFileDescriptor.parseMode(mode));
    }
    public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
        android.database.MatrixCursor cursor = new android.database.MatrixCursor(
            new String[]{"_display_name", "_size"});
        cursor.addRow(new Object[]{"capture.jpg", file(getContext()).length()});
        return cursor;
    }
    public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
    public int delete(Uri u, String s, String[] a) { return 0; }
}
