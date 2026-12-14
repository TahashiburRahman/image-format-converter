package dev.localconvert.app;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

public final class MainActivity extends Activity {
    private static final String HOME = "https://appassets.androidplatform.net/index.html";
    private static final String CSP = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; worker-src blob:; style-src 'unsafe-inline'; font-src data:; img-src blob: data:; connect-src blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
    private static final int PICK = 1, SAVE = 2, MAX_BYTES = 64 * 1024 * 1024;
    private WebView web;
    private ValueCallback<Uri[]> selection;
    private final ExportBridge bridge = new ExportBridge();

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                Insets edges = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                    return insets;
                }
            });
        }
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        root.requestApplyInsets();
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // local documents explicitly chosen in the system picker
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBlockNetworkLoads(true);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        WebView.setWebContentsDebuggingEnabled(false);
        CookieManager.getInstance().setAcceptCookie(false);
        web.addJavascriptInterface(bridge, "LocalConvertAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                return !request.isForMainFrame() || !HOME.equals(url.buildUpon().fragment(null).build().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request.isForMainFrame() && HOME.equals(request.getUrl().toString())) {
                    try {
                        Map<String, String> headers = new HashMap<>();
                        headers.put("Content-Security-Policy", CSP);
                        headers.put("X-Content-Type-Options", "nosniff");
                        return new WebResourceResponse("text/html", "UTF-8", 200, "OK", headers, getAssets().open("LocalConvert-Offline.html"));
                    } catch (IOException ignored) { }
                }
                // Chromium handles blob and data resources internally. No other remote
                // document, frame, third-party asset or navigation is allowed.
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (selection != null) selection.onReceiveValue(null);
                if (params.getMode() != FileChooserParams.MODE_OPEN && params.getMode() != FileChooserParams.MODE_OPEN_MULTIPLE) {
                    cb.onReceiveValue(null);
                    notifyUser("Choose image files instead of a whole folder on Android.");
                    return true;
                }
                selection = cb;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(intent, PICK); }
                catch (android.content.ActivityNotFoundException ex) {
                    selection = null;
                    cb.onReceiveValue(null);
                    notifyUser("No compatible file picker is available.");
                }
                return true;
            }
        });
        web.loadUrl(HOME);
    }

    private void notifyUser(String message) {
        runOnUiThread(new Runnable() {
            @Override public void run() { Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show(); }
        });
    }

    @Override protected void onActivityResult(int request, int status, Intent data) {
        super.onActivityResult(request, status, data);
        if (request == PICK) {
            ValueCallback<Uri[]> cb = selection;
            selection = null;
            if (cb == null) return;
            ArrayList<Uri> uris = new ArrayList<>();
            if (status == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null) {
                    for (int i = 0; i < clip.getItemCount(); i++) addDocument(uris, clip.getItemAt(i).getUri());
                } else addDocument(uris, data.getData());
            }
            cb.onReceiveValue(uris.isEmpty() ? null : uris.toArray(new Uri[0]));
        } else if (request == SAVE) {
            File file = bridge.takeFinished();
            if (file == null) return;
            Uri destination = status == RESULT_OK && data != null ? data.getData() : null;
            if (destination == null || !"content".equals(destination.getScheme())) {
                file.delete();
                return;
            }
            new Thread(new Runnable() {
                @Override public void run() {
                try (FileInputStream source = new FileInputStream(file);
                     OutputStream output = getContentResolver().openOutputStream(destination, "wt")) {
                    if (output == null) throw new IOException();
                    byte[] block = new byte[128 * 1024];
                    for (int n; (n = source.read(block)) >= 0;) if (n > 0) output.write(block, 0, n);
                    output.flush();
                    notifyUser("Saved.");
                } catch (IOException | SecurityException ex) {
                    notifyUser("Could not save. Choose another destination.");
                } finally { file.delete(); }
                }
            }, "LocalConvert save").start();
        }
    }

    private static void addDocument(ArrayList<Uri> list, Uri uri) {
        if (uri != null && "content".equals(uri.getScheme())) list.add(uri);
    }

    @Override protected void onDestroy() {
        bridge.clear();
        if (selection != null) { selection.onReceiveValue(null); selection = null; }
        if (web != null) {
            web.removeJavascriptInterface("LocalConvertAndroid");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    public final class ExportBridge {
        private File file;
        private FileOutputStream stream;
        private String token, filename, mime;
        private int expected, size;
        private boolean finished;

        @JavascriptInterface public synchronized String begin(String name, String type, int length) {
            if (file != null || length < 1 || length > MAX_BYTES) return "";
            filename = name == null ? "LocalConvert" : name.replaceAll("[\\\\/\\p{Cntrl}]", "_");
            if (filename.length() > 180) filename = filename.substring(0, 180);
            if (filename.trim().isEmpty()) filename = "LocalConvert";
            mime = "application/zip".equals(type) || (type != null && type.matches("image/[a-zA-Z0-9.+-]+"))
                ? type : "application/octet-stream";
            try {
                file = File.createTempFile("localconvert-", ".part", getCacheDir());
                stream = new FileOutputStream(file);
                expected = length;
                size = 0;
                token = UUID.randomUUID().toString();
                return token;
            } catch (IOException ex) {
                clear();
                return "";
            }
        }

        @JavascriptInterface public synchronized boolean append(String id, String encoded) {
            if (token == null || !token.equals(id) || stream == null || encoded == null || encoded.length() > 200000) return false;
            try {
                byte[] bytes = Base64.decode(encoded, Base64.NO_WRAP);
                if (bytes.length < 1 || size + bytes.length > expected) return false;
                stream.write(bytes);
                size += bytes.length;
                return true;
            } catch (IOException | IllegalArgumentException ex) { clear(); return false; }
        }

        @JavascriptInterface public synchronized boolean finish(String id) {
            if (token == null || !token.equals(id) || stream == null || size != expected) return false;
            try { stream.close(); }
            catch (IOException ex) { clear(); return false; }
            stream = null;
            token = null;
            finished = true;
            final String saveName = filename, saveMime = mime;
            runOnUiThread(new Runnable() {
                @Override public void run() {
                if (isFinishing() || isDestroyed()) { clear(); return; }
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(saveMime).addCategory(Intent.CATEGORY_OPENABLE);
                intent.putExtra(Intent.EXTRA_TITLE, saveName);
                try { startActivityForResult(intent, SAVE); }
                catch (android.content.ActivityNotFoundException ex) {
                    clear();
                    notifyUser("No compatible save picker is available.");
                }
                }
            });
            return true;
        }

        @JavascriptInterface public synchronized void abort(String id) {
            if (token != null && token.equals(id)) clear();
        }

        synchronized File takeFinished() {
            if (!finished) return null;
            File answer = file;
            file = null;
            finished = false;
            return answer;
        }

        synchronized void clear() {
            if (stream != null) {
                try { stream.close(); } catch (IOException ignored) { }
            }
            stream = null;
            if (file != null) file.delete();
            file = null;
            token = null;
            finished = false;
        }
    }
}
