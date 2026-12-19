package app.wordwave.mobile;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int CAMERA = 1, DOCUMENT = 2;
    private WebView web;
    private TextToSpeech voice;
    private volatile boolean ready;
    private ValueCallback<Uri[]> pending;

    public final class Speech {
        @JavascriptInterface public boolean speak(String text, String accent) {
            if (!ready || text == null || text.length() > 4000) return false;
            if (voice.setLanguage("UK".equals(accent) ? Locale.UK : Locale.US) < 0) return false;
            voice.setSpeechRate(.9f);
            return voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "word") == TextToSpeech.SUCCESS;
        }
        @JavascriptInterface public void stop() { if (ready) voice.stop(); }
    }

    private static boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getAuthority());
    }

    private final class Assets extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !local(request.getUrl()) || !request.isForMainFrame();
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!local(uri)) return null;
            String path = uri.getPath().substring(1);
            if (path.isEmpty()) path = "index.html";
            String ext = path.substring(path.lastIndexOf('.') + 1);
            String type = switch (ext) {
                case "js" -> "application/javascript";
                case "json" -> "application/json";
                case "css" -> "text/css";
                case "html" -> "text/html";
                default -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            };
            try {
                if (path.contains("..")) throw new IOException();
                return new WebResourceResponse(type, null, getAssets().open(path));
            } catch (IOException missing) {
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", null, null);
            }
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xff101010);
        android.widget.FrameLayout frame = new android.widget.FrameLayout(this);
        frame.addView(web);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 35) {
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        voice = new TextToSpeech(this, status -> ready = status == TextToSpeech.SUCCESS);
        web.addJavascriptInterface(new Speech(), "WordWaveSpeech");
        web.setWebViewClient(new Assets());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pending != null) pending.onReceiveValue(null);
                pending = callback;
                boolean camera = params.isCaptureEnabled();
                Intent intent;
                if (camera) {
                    PhotoProvider.file(MainActivity.this).delete();
                    intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                        .putExtra(MediaStore.EXTRA_OUTPUT, PhotoProvider.PHOTO)
                        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } else {
                    String[] types = params.getAcceptTypes();
                    intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(types.length == 1 && types[0].contains("/") ? types[0] : "*/*");
                }
                try {
                    startActivityForResult(intent, camera ? CAMERA : DOCUMENT);
                } catch (ActivityNotFoundException | SecurityException e) {
                    pending = null;
                    callback.onReceiveValue(null);
                    Toast.makeText(MainActivity.this, "无法打开，请尝试其他选择方式", Toast.LENGTH_SHORT).show();
                }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33)
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::goBack);
        web.loadUrl("https://" + HOST + "/");
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (pending == null) return;
        Uri uri = null;
        if (result == RESULT_OK) {
            if (code == CAMERA && PhotoProvider.file(this).length() > 0) uri = PhotoProvider.PHOTO;
            if (code == DOCUMENT && data != null && "content".equals(data.getScheme())) uri = data.getData();
        }
        pending.onReceiveValue(uri == null ? null : new Uri[]{uri});
        pending = null;
    }
    private void goBack() {
        if (web.canGoBack()) web.goBack();
        else finish();
    }
    @Override public void onBackPressed() { goBack(); }
    @Override protected void onPause() { web.onPause(); voice.stop(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() {
        ready = false;
        voice.shutdown();
        web.destroy();
        PhotoProvider.file(this).delete();
        super.onDestroy();
    }
}
