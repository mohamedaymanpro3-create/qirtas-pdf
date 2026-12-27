package com.mohamedayman.qirtas;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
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
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private LocalAssetServer server;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setLayerType(android.view.View.LAYER_TYPE_HARDWARE, null);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(false);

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
                // اعتراض تنزيل blob: URLs لتحفظ مباشرة في مجلد Downloads على أندرويد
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
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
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
                    String filename = "qirtas-export.png";
                    new DownloadBridge().saveBase64File(b64, filename, mimetype != null ? mimetype : "application/octet-stream");
                }
            }
        });

        try {
            server = new LocalAssetServer(getAssets(), "www");
            int port = server.start();
            webView.loadUrl("http://127.0.0.1:" + port + "/index.html");
        } catch (IOException e) {
            Toast.makeText(this, "تعذّر تشغيل الخادم المحلي داخل التطبيق", Toast.LENGTH_LONG).show();
        }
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
        private ServerSocket serverSocket;
        private final ExecutorService pool = Executors.newCachedThreadPool();
        private volatile boolean running = false;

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

        LocalAssetServer(AssetManager assets, String baseDir) {
            this.assets = assets;
            this.baseDir = baseDir;
        }

        int start() throws IOException {
            serverSocket = new ServerSocket(0, 32, InetAddress.getByName("127.0.0.1"));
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

        private void handle(Socket socket) {
            try (Socket s = socket;
                 BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream()));
                 OutputStream out = s.getOutputStream()) {
                String requestLine = in.readLine();
                if (requestLine == null) return;
                String[] parts = requestLine.split(" ");
                String rawPath = parts.length >= 2 ? parts[1] : "/";
                int q = rawPath.indexOf('?');
                if (q >= 0) rawPath = rawPath.substring(0, q);
                rawPath = URLDecoder.decode(rawPath, "UTF-8");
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

                String headers = "HTTP/1.1 200 OK\r\n"
                    + "Content-Type: " + mime + "\r\n"
                    + "Content-Length: " + body.length + "\r\n"
                    + "Cache-Control: no-cache\r\n"
                    + "Connection: close\r\n\r\n";
                out.write(headers.getBytes("UTF-8"));
                out.write(body);
                out.flush();
            } catch (Exception ignored) {}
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
            try { if (serverSocket != null) serverSocket.close(); } catch (IOException ignored) {}
            pool.shutdownNow();
        }
    }
}
