package com.mohamedayman.qirtas;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.AssetManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int LINKED_PDF_REQUEST = 1002;
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private LocalAssetServer server;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(false);

        webView.clearCache(true);
        webView.addJavascriptInterface(new DownloadBridge(), "QirtasAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if ("127.0.0.1".equals(host) || "localhost".equals(host)) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                String js = "(function(){"
                    + "if(window.__qirtasDlHooked) return; window.__qirtasDlHooked = true;"
                    + "var origClick = HTMLAnchorElement.prototype.click;"
                    + "HTMLAnchorElement.prototype.click = function(){"
                    + "  var href = this.getAttribute('href') || '';"
                    + "  var dl = this.getAttribute('download');"
                    + "  if(dl && (href.startsWith('blob:') || href.startsWith('data:'))) {"
                    + "    var name = dl || 'qirtas-file.pdf';"
                    + "    fetch(href).then(function(r){return r.blob();}).then(function(b){"
                    + "      var rd = new FileReader();"
                    + "      rd.onloadend = function(){"
                    + "        var b64 = String(rd.result).split(',')[1] || '';"
                    + "        window.QirtasAndroid.saveBase64File(b64, name, b.type || 'application/octet-stream');"
                    + "      };"
                    + "      rd.readAsDataURL(b);"
                    + "    }).catch(function(){});"
                    + "    return;"
                    + "  }"
                    + "  return origClick.apply(this, arguments);"
                    + "};"
                    + "})();";
                view.evaluateJavascript(js, null);
                if (server != null && server.hasIncomingPdf()) {
                    view.postDelayed(() -> view.evaluateJavascript(
                        "window.__qirtasOpenIncomingPdf && window.__qirtasOpenIncomingPdf();",
                        null
                    ), 120);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }

            @Override
            public boolean onShowFileChooser(WebView wv, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = cb;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url != null && url.startsWith("data:")) {
                int comma = url.indexOf(',');
                if (comma > 0) {
                    String b64 = url.substring(comma + 1);
                    new DownloadBridge().saveBase64File(b64, "qirtas-export.png", mimetype != null ? mimetype : "application/octet-stream");
                }
            }
        });

        try {
            server = new LocalAssetServer(getAssets(), "www", getCacheDir(), getContentResolver());
            int port = server.start();
            handleIncomingIntent(getIntent(), false);
            webView.loadUrl("http://127.0.0.1:" + port + "/index.html");
        } catch (IOException e) {
            Toast.makeText(this, "تعذّر تشغيل الخادم المحلي داخل التطبيق", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent, true);
    }

    private void handleIncomingIntent(Intent intent, boolean notifyJs) {
        if (intent == null || server == null) return;
        String action = intent.getAction();
        Uri pdfUri = null;

        if (Intent.ACTION_VIEW.equals(action)) {
            pdfUri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pdfUri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
            } else {
                pdfUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            }
        }
        if (pdfUri == null && intent.getClipData() != null && intent.getClipData().getItemCount() > 0) {
            pdfUri = intent.getClipData().getItemAt(0).getUri();
        }

        if (pdfUri == null) return;

        try {
            String displayName = queryDisplayName(pdfUri);
            if (displayName == null || displayName.trim().isEmpty()) {
                displayName = "ملف مستورد.pdf";
            } else if (!displayName.toLowerCase().endsWith(".pdf")) {
                displayName = displayName + ".pdf";
            }

            File incoming = new File(getCacheDir(), "qirtas_incoming.pdf");
            try (InputStream is = getContentResolver().openInputStream(pdfUri);
                 FileOutputStream fos = new FileOutputStream(incoming)) {
                if (is == null) return;
                byte[] buf = new byte[16384];
                int n;
                while ((n = is.read(buf)) != -1) {
                    fos.write(buf, 0, n);
                }
            }

            server.setIncomingPdf(incoming, displayName);
            if (notifyJs && webView != null) {
                webView.post(() ->
                    webView.evaluateJavascript("window.__qirtasOpenIncomingPdf && window.__qirtasOpenIncomingPdf();", null)
                );
                webView.postDelayed(() ->
                    webView.evaluateJavascript("window.__qirtasOpenIncomingPdf && window.__qirtasOpenIncomingPdf();", null),
                    250
                );
            }
        } catch (Exception e) {
            Toast.makeText(this, "تعذّر فتح ملف PDF من التطبيق الخارجي", Toast.LENGTH_SHORT).show();
        }
    }

    private String queryDisplayName(Uri uri) {
        if ("content".equals(uri.getScheme())) {
            try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (idx >= 0) return cursor.getString(idx);
                }
            } catch (Exception ignored) {}
        }
        String last = uri.getLastPathSegment();
        if (last != null) {
            int slash = last.lastIndexOf('/');
            return slash >= 0 ? last.substring(slash + 1) : last;
        }
        return null;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{ data.getData() };
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        if (requestCode == LINKED_PDF_REQUEST) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                Uri uri = data.getData();
                try {
                    final int takeFlags = data.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION;
                    getContentResolver().takePersistableUriPermission(
                        uri,
                        takeFlags != 0 ? takeFlags : Intent.FLAG_GRANT_READ_URI_PERMISSION
                    );
                } catch (Exception ignored) {}
                String name = queryDisplayName(uri);
                if (name == null || name.trim().isEmpty()) name = "مستند.pdf";
                final String finalName = name.replace("\\", "\\\\").replace("'", "\\'");
                final String finalUri = uri.toString().replace("\\", "\\\\").replace("'", "\\'");
                if (webView != null) {
                    webView.post(() -> webView.evaluateJavascript(
                        "window.__qirtasOnLinkedPdfPicked && window.__qirtasOnLinkedPdfPicked('" + finalName + "','" + finalUri + "');",
                        null
                    ));
                }
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (server != null) server.stop();
        if (webView != null) webView.destroy();
        super.onDestroy();
    }

    public class DownloadBridge {
        @JavascriptInterface
        public boolean hasNativePdfRenderer() {
            return true;
        }

        @JavascriptInterface
        public String readIncomingPdfMeta() {
            return server != null ? server.getIncomingPdfMeta() : "{\"hasFile\":false}";
        }

        @JavascriptInterface
        public void setOrientation(String mode) {
            runOnUiThread(() -> {
                if ("portrait".equals(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
                } else if ("landscape".equals(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                }
            });
        }

        @JavascriptInterface
        public void pickLinkedPdf() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/pdf");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    startActivityForResult(intent, LINKED_PDF_REQUEST);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "تعذّر فتح منتقي الملفات", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void saveBase64File(String base64Data, String filename, String mimeType) {
            runOnUiThread(() -> {
                try {
                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                    String safeName = (filename == null || filename.trim().isEmpty()) ? "qirtas-file.pdf" : filename.replaceAll("[\\\\/:*?\"<>|]", "_");

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ContentValues cv = new ContentValues();
                        cv.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                        cv.put(MediaStore.Downloads.MIME_TYPE, mimeType != null && !mimeType.isEmpty() ? mimeType : "application/octet-stream");
                        cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Qirtas");
                        ContentResolver resolver = getContentResolver();
                        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                        if (uri != null) {
                            try (OutputStream os = resolver.openOutputStream(uri)) {
                                os.write(bytes);
                            }
                        }
                    } else {
                        File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Qirtas");
                        if (!dir.exists()) dir.mkdirs();
                        File out = new File(dir, safeName);
                        try (FileOutputStream fos = new FileOutputStream(out)) {
                            fos.write(bytes);
                        }
                    }
                    Toast.makeText(MainActivity.this, "تم الحفظ في التنزيلات: " + safeName, Toast.LENGTH_LONG).show();
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "تعذّر حفظ الملف: " + e.getMessage(), Toast.LENGTH_LONG).show();
                }
            });
        }
    }

    private static class LocalAssetServer {
        private final AssetManager assets;
        private final String baseDir;
        private final File cacheDir;
        private final ContentResolver contentResolver;
        private ServerSocket serverSocket;
        private final ExecutorService pool = Executors.newCachedThreadPool();
        private volatile boolean running = false;

        // محرك Android PdfRenderer الأصلي (نفس دقة Google Drive بدون أي تشويه عربي!)
        private final Object pdfLock = new Object();
        private PdfRenderer pdfRenderer;
        private ParcelFileDescriptor pdfFd;
        private int activePdfVersion = 0;

        // ملف PDF وارد من واتساب أو مدير الملفات (Open With / Share)
        private final Object incomingLock = new Object();
        private File incomingPdfFile;
        private String incomingPdfName;

        void setIncomingPdf(File file, String name) {
            synchronized (incomingLock) {
                this.incomingPdfFile = file;
                this.incomingPdfName = name;
            }
        }

        boolean hasIncomingPdf() {
            synchronized (incomingLock) {
                return incomingPdfFile != null && incomingPdfFile.exists();
            }
        }

        String getIncomingPdfMeta() {
            synchronized (incomingLock) {
                if (incomingPdfFile != null && incomingPdfFile.exists()) {
                    String safe = String.valueOf(incomingPdfName).replace("\\", "\\\\").replace("\"", "\\\"");
                    return "{\"hasFile\":true,\"name\":\"" + safe + "\"}";
                }
                return "{\"hasFile\":false}";
            }
        }

        private static final Map<String, String> MIME = new HashMap<>();
        static {
            MIME.put("html", "text/html; charset=utf-8");
            MIME.put("js", "application/javascript; charset=utf-8");
            MIME.put("mjs", "application/javascript; charset=utf-8");
            MIME.put("css", "text/css; charset=utf-8");
            MIME.put("json", "application/json; charset=utf-8");
            MIME.put("webmanifest", "application/manifest+json; charset=utf-8");
            MIME.put("svg", "image/svg+xml");
            MIME.put("png", "image/png");
            MIME.put("jpg", "image/jpeg");
            MIME.put("jpeg", "image/jpeg");
            MIME.put("webp", "image/webp");
            MIME.put("woff", "font/woff");
            MIME.put("woff2", "font/woff2");
            MIME.put("ttf", "font/ttf");
            MIME.put("wasm", "application/wasm");
            MIME.put("bcmap", "application/octet-stream");
            MIME.put("pfb", "application/octet-stream");
            MIME.put("txt", "text/plain; charset=utf-8");
        }

        LocalAssetServer(AssetManager assets, String baseDir, File cacheDir, ContentResolver contentResolver) {
            this.assets = assets;
            this.baseDir = baseDir;
            this.cacheDir = cacheDir;
            this.contentResolver = contentResolver;
        }

        int start() throws IOException {
            int[] preferredPorts = { 47381, 47382, 47383, 47384, 47385, 0 };
            IOException lastEx = null;
            for (int p : preferredPorts) {
                try {
                    ServerSocket ss = new ServerSocket();
                    ss.setReuseAddress(true);
                    ss.bind(new java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"), p), 32);
                    serverSocket = ss;
                    break;
                } catch (IOException ex) {
                    lastEx = ex;
                }
            }
            if (serverSocket == null) {
                throw lastEx != null ? lastEx : new IOException("Cannot bind local server");
            }
            running = true;
            pool.execute(() -> {
                while (running) {
                    try {
                        Socket client = serverSocket.accept();
                        pool.execute(() -> handle(client));
                    } catch (IOException e) {
                        if (!running) break;
                    }
                }
            });
            return serverSocket.getLocalPort();
        }

        private Map<String, String> parseQuery(String query) {
            Map<String, String> map = new HashMap<>();
            if (query == null || query.isEmpty()) return map;
            for (String pair : query.split("&")) {
                int eq = pair.indexOf('=');
                if (eq > 0) {
                    try {
                        map.put(
                            URLDecoder.decode(pair.substring(0, eq), "UTF-8"),
                            URLDecoder.decode(pair.substring(eq + 1), "UTF-8")
                        );
                    } catch (Exception ignored) {}
                }
            }
            return map;
        }

        private byte[] readExactBody(InputStream is, int contentLength) throws IOException {
            ByteArrayOutputStream bos = new ByteArrayOutputStream(Math.max(1024, contentLength));
            byte[] buf = new byte[16384];
            int remaining = contentLength;
            while (remaining > 0) {
                int r = is.read(buf, 0, Math.min(buf.length, remaining));
                if (r == -1) break;
                bos.write(buf, 0, r);
                remaining -= r;
            }
            return bos.toByteArray();
        }

        private byte[] readChunkedBody(InputStream is) throws IOException {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            while (true) {
                ByteArrayOutputStream lineBuf = new ByteArrayOutputStream();
                int b;
                while ((b = is.read()) != -1) {
                    if (b == '\r') {
                        int next = is.read();
                        if (next == '\n') break;
                        lineBuf.write(b);
                        if (next != -1) lineBuf.write(next);
                    } else if (b == '\n') {
                        break;
                    } else {
                        lineBuf.write(b);
                    }
                }
                String sizeStr = lineBuf.toString("UTF-8").trim();
                int semi = sizeStr.indexOf(';');
                if (semi >= 0) sizeStr = sizeStr.substring(0, semi).trim();
                if (sizeStr.isEmpty()) continue;
                int chunkSize = Integer.parseInt(sizeStr, 16);
                if (chunkSize == 0) {
                    is.read();
                    is.read();
                    break;
                }
                bos.write(readExactBody(is, chunkSize));
                int c1 = is.read();
                if (c1 == '\r') is.read();
            }
            return bos.toByteArray();
        }

        private void handle(Socket socket) {
            try (Socket s = socket;
                 InputStream rawIn = new BufferedInputStream(s.getInputStream());
                 OutputStream out = s.getOutputStream()) {

                // قراءة سطر الطلب والترويسات
                ByteArrayOutputStream headerBuf = new ByteArrayOutputStream();
                int prev = -1, curr;
                int state = 0;
                while ((curr = rawIn.read()) != -1) {
                    headerBuf.write(curr);
                    if (state == 0 && curr == '\r') state = 1;
                    else if (state == 1 && curr == '\n') state = 2;
                    else if (state == 2 && curr == '\r') state = 3;
                    else if (state == 3 && curr == '\n') break;
                    else state = (curr == '\r') ? 1 : 0;
                    if (headerBuf.size() > 32768) return;
                }
                String headerText = headerBuf.toString("UTF-8");
                if (headerText.isEmpty()) return;

                String[] headerLines = headerText.split("\r\n");
                String[] parts = headerLines[0].split(" ");
                String method = parts.length >= 1 ? parts[0] : "GET";
                String fullUrl = parts.length >= 2 ? parts[1] : "/";

                int contentLength = -1;
                boolean isChunked = false;
                for (int i = 1; i < headerLines.length; i++) {
                    String hl = headerLines[i].toLowerCase();
                    if (hl.startsWith("content-length:")) {
                        try {
                            contentLength = Integer.parseInt(hl.substring(15).trim());
                        } catch (Exception ignored) {}
                    } else if (hl.startsWith("transfer-encoding:") && hl.contains("chunked")) {
                        isChunked = true;
                    }
                }

                String rawPath = fullUrl;
                String query = "";
                int q = fullUrl.indexOf('?');
                if (q >= 0) {
                    rawPath = fullUrl.substring(0, q);
                    query = fullUrl.substring(q + 1);
                }
                rawPath = URLDecoder.decode(rawPath, "UTF-8");

                // 0) تسليم ملف PDF الوارد من واتساب / مدير الملفات / تطبيق آخر
                if (rawPath.equals("/__incoming_pdf/meta")) {
                    String json;
                    synchronized (incomingLock) {
                        if (incomingPdfFile != null && incomingPdfFile.exists()) {
                            String safe = String.valueOf(incomingPdfName).replace("\\", "\\\\").replace("\"", "\\\"");
                            json = "{\"hasFile\":true,\"name\":\"" + safe + "\"}";
                        } else {
                            json = "{\"hasFile\":false}";
                        }
                    }
                    sendBytes(out, "application/json; charset=utf-8", json.getBytes("UTF-8"));
                    return;
                }

                if (rawPath.equals("/__incoming_pdf/data")) {
                    byte[] data = null;
                    synchronized (incomingLock) {
                        if (incomingPdfFile != null && incomingPdfFile.exists()) {
                            try (InputStream fis = new BufferedInputStream(new java.io.FileInputStream(incomingPdfFile))) {
                                data = readAll(fis);
                            }
                            // مسح الحالة بعد التسليم حتى لا يُعاد فتح نفس الملف عند تحديث الصفحة
                            incomingPdfFile = null;
                            incomingPdfName = null;
                        }
                    }
                    if (data == null) {
                        send404(out);
                        return;
                    }
                    sendBytes(out, "application/pdf", data);
                    return;
                }

                // 0.5) قراءة ملف PDF مرتبط من ذاكرة الجهاز مباشرة دون استنساخه داخل التطبيق
                if (rawPath.equals("/__linked_pdf/data")) {
                    Map<String, String> params = parseQuery(query);
                    String uriStr = params.get("uri");
                    if (uriStr == null || uriStr.isEmpty()) {
                        send404(out);
                        return;
                    }
                    try (InputStream is = contentResolver.openInputStream(Uri.parse(uriStr))) {
                        if (is == null) {
                            send404(out);
                            return;
                        }
                        byte[] data = readAll(is);
                        sendBytes(out, "application/pdf", data);
                    } catch (Exception ex) {
                        send404(out);
                    }
                    return;
                }

                // 1) تحميل ملف PDF داخل محرك Android PdfRenderer الأصلي (يدعم Content-Length و chunked)
                if (rawPath.equals("/__native_pdf/load") && method.equalsIgnoreCase("POST")) {
                    try {
                        byte[] pdfBytes;
                        if (isChunked) {
                            pdfBytes = readChunkedBody(rawIn);
                        } else if (contentLength > 0) {
                            pdfBytes = readExactBody(rawIn, contentLength);
                        } else {
                            pdfBytes = readAll(rawIn);
                        }
                        if (pdfBytes.length == 0) {
                            byte[] err = "{\"ok\":false,\"error\":\"empty body\"}".getBytes("UTF-8");
                            sendBytes(out, "application/json; charset=utf-8", err);
                            return;
                        }
                        int pageCount = 0;
                        int version;
                        synchronized (pdfLock) {
                            closePdfLocked();
                            File f = new File(cacheDir, "qirtas_active.pdf");
                            try (FileOutputStream fos = new FileOutputStream(f)) {
                                fos.write(pdfBytes);
                            }
                            pdfFd = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
                            pdfRenderer = new PdfRenderer(pdfFd);
                            pageCount = pdfRenderer.getPageCount();
                            activePdfVersion++;
                            version = activePdfVersion;
                        }
                        byte[] json = ("{\"ok\":true,\"pageCount\":" + pageCount + ",\"version\":" + version + "}").getBytes("UTF-8");
                        sendBytes(out, "application/json; charset=utf-8", json);
                    } catch (Exception ex) {
                        String msg = String.valueOf(ex.getMessage()).replace("\"", "'").replace("\n", " ");
                        byte[] err = ("{\"ok\":false,\"error\":\"" + msg + "\"}").getBytes("UTF-8");
                        sendBytes(out, "application/json; charset=utf-8", err);
                    }
                    return;
                }

                // 2) رسم الصفحة كصورة صافية 100% بسرعة عالية عبر Android PdfRenderer الأصلي
                if (rawPath.equals("/__native_pdf/page")) {
                    Map<String, String> params = parseQuery(query);
                    int pageNum = 1;
                    float scale = 1.6f;
                    try { pageNum = Integer.parseInt(params.get("num")); } catch (Exception ignored) {}
                    try { scale = Float.parseFloat(params.get("scale")); } catch (Exception ignored) {}
                    scale = Math.max(0.4f, Math.min(3.2f, scale));

                    byte[] imgBytes = null;
                    synchronized (pdfLock) {
                        if (pdfRenderer != null && pageNum >= 1 && pageNum <= pdfRenderer.getPageCount()) {
                            PdfRenderer.Page page = null;
                            Bitmap bitmap = null;
                            try {
                                page = pdfRenderer.openPage(pageNum - 1);
                                int bw = Math.max(100, Math.min(2600, Math.round(page.getWidth() * scale)));
                                int bh = Math.max(100, Math.min(3400, Math.round(page.getHeight() * scale)));
                                bitmap = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
                                bitmap.eraseColor(Color.WHITE);
                                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                                bitmap.compress(Bitmap.CompressFormat.JPEG, 90, bos);
                                imgBytes = bos.toByteArray();
                            } finally {
                                if (bitmap != null) bitmap.recycle();
                                if (page != null) page.close();
                            }
                        }
                    }
                    if (imgBytes == null) {
                        send404(out);
                        return;
                    }
                    sendBytes(out, "image/jpeg", imgBytes);
                    return;
                }

                if (rawPath.equals("/")) rawPath = "/index.html";
                if (rawPath.contains("..")) return;

                String assetPath = baseDir + rawPath;
                byte[] body;
                try (InputStream is = new BufferedInputStream(assets.open(assetPath))) {
                    body = readAll(is);
                } catch (IOException notFound) {
                    if (!rawPath.contains(".")) {
                        try (InputStream is = new BufferedInputStream(assets.open(baseDir + "/index.html"))) {
                            body = readAll(is);
                            rawPath = "/index.html";
                        } catch (IOException e) {
                            send404(out);
                            return;
                        }
                    } else {
                        send404(out);
                        return;
                    }
                }

                String ext = "";
                int dot = rawPath.lastIndexOf('.');
                if (dot >= 0) ext = rawPath.substring(dot + 1).toLowerCase();
                String mime = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
                sendBytes(out, mime, body);
            } catch (Exception ignored) {}
        }

        private void closePdfLocked() {
            try { if (pdfRenderer != null) pdfRenderer.close(); } catch (Exception ignored) {}
            try { if (pdfFd != null) pdfFd.close(); } catch (Exception ignored) {}
            pdfRenderer = null;
            pdfFd = null;
        }

        private void sendBytes(OutputStream out, String mime, byte[] body) throws IOException {
            String headers = "HTTP/1.1 200 OK\r\n"
                + "Content-Type: " + mime + "\r\n"
                + "Content-Length: " + body.length + "\r\n"
                + "Cache-Control: no-store, no-cache\r\n"
                + "Connection: close\r\n\r\n";
            out.write(headers.getBytes("UTF-8"));
            out.write(body);
            out.flush();
        }

        private void send404(OutputStream out) throws IOException {
            byte[] msg = "Not Found".getBytes("UTF-8");
            String h = "HTTP/1.1 404 Not Found\r\nContent-Length: " + msg.length + "\r\nConnection: close\r\n\r\n";
            out.write(h.getBytes("UTF-8"));
            out.write(msg);
            out.flush();
        }

        private byte[] readAll(InputStream is) throws IOException {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) != -1) bos.write(buf, 0, n);
            return bos.toByteArray();
        }

        void stop() {
            running = false;
            synchronized (pdfLock) {
                closePdfLocked();
            }
            try { if (serverSocket != null) serverSocket.close(); } catch (IOException ignored) {}
            pool.shutdownNow();
        }
    }
}
