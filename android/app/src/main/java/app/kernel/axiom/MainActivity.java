package app.kernel.axiom;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.text.InputFilter;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.*;
import android.speech.RecognizerIntent;
import android.speech.tts.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final int DICTATE = 1, OPEN = 2, SAVE = 3, LOCAL_ASK = 4;
    private boolean localAskPending, localAskDialog;
    private final FreeChat chat = new FreeChat();
    private WebView web;
    private TextToSpeech speech;
    private boolean speechReady;
    private String readingId, shared, backup;
    private FreeChat.Output reader, inbox, recognizer, saver, alertReply;
    private boolean resumeTask, showBrief;
    private FreeChat.Output reminderReply;
    private String reminderTime;
    private ValueCallback<Uri[]> selection;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            TextView notice = new TextView(this);
            notice.setGravity(Gravity.CENTER);
            notice.setText("Update Android System WebView to use Kernel Axiom.");
            setContentView(notice);
            return;
        }
        web = new WebView(this);
        FrameLayout root = new FrameLayout(this);
        root.addView(web);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            int lightBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            root.post(() -> {
                WindowInsetsController bars = root.getWindowInsetsController();
                if (bars != null) bars.setSystemBarsAppearance(lightBars, lightBars);
            });
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return asset(req);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result,
                    FileChooserParams params) {
                if (selection != null) return false;
                selection = result;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                        .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"text/*", "application/json"}), OPEN);
                } catch (RuntimeException e) {
                    selection = null;
                    result.onReceiveValue(null);
                }
                return true;
            }
        });
        WebViewCompat.addWebMessageListener(web, "axiomNative", Collections.singleton(ORIGIN),
            (view, message, origin, main, proxy) -> {
                if (!main || !ORIGIN.equals(origin.toString()) || message.getType() != androidx.webkit.WebMessageCompat.TYPE_STRING) return;
                handle(message.getData(), proxy);
            });
        receive(getIntent());
        web.loadUrl(ORIGIN + "/");
        speech = new TextToSpeech(this, status -> speechReady = status == TextToSpeech.SUCCESS);
        speech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {}
            @Override public void onDone(String id) { completeReading(id, false); }
            @Override public void onError(String id) { completeReading(id, true); }
        });
    }

    // Serve only compiled assets. Never fall through to the network on a miss.
    private WebResourceResponse asset(WebResourceRequest request) {
        Uri uri = request.getUrl();
        String path = uri.getPath();
        if ("GET".equals(request.getMethod()) && "https".equals(uri.getScheme())
                && "appassets.androidplatform.net".equals(uri.getAuthority()) && path != null
                && !path.contains("..") && !path.contains("\\") && !path.startsWith("//")) {
            String name = path.equals("/") ? "_shell.html" : path.substring(1);
            String ext = name.substring(name.lastIndexOf('.') + 1);
            String mime = switch (ext) {
                case "html" -> "text/html";
                case "js", "mjs" -> "text/javascript";
                case "css" -> "text/css";
                case "woff2" -> "font/woff2";
                case "svg" -> "image/svg+xml";
                case "webmanifest", "json" -> "application/json";
                default -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            };
            try {
                InputStream data = getAssets().open(name);
                String policy = "default-src 'self'; script-src 'self' 'unsafe-inline'; "
                    + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
                    + "object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
                return new WebResourceResponse(mime == null ? "application/octet-stream" : mime,
                    null, 200, "OK", Collections.singletonMap("Content-Security-Policy", policy), data);
            } catch (IOException ignored) {}
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private void handle(String raw, JavaScriptReplyProxy proxy) {
        if (raw == null || raw.length() > 10485760) return;
        try {
            JSONObject msg = new JSONObject(raw);
            String id = msg.getString("id");
            if (!id.matches("[0-9]{1,16}")) return;
            String type = msg.getString("type");
            String text = msg.optString("text", "");
            FreeChat.Output reply = (event, value, status) -> {
                if (isDestroyed()) return;
                try {
                    proxy.postMessage(new JSONObject().put("id", id).put("type", event)
                        .put("text", value).put("status", status).toString());
                } catch (JSONException ignored) {}
            };
            try {
                switch (type) {
                    case "ready" -> { inbox = reply; deliver(); }
                    case "peek" -> {
                        AxiomWidget.accept(this, text);
                        reply.send("ok", "", 0);
                    }
                    case "pinWidget" -> reply.send("ok", AxiomWidget.pin(this, "wide".equals(text)), 0);
                    case "brief" -> {
                        if (BriefReminder.valid(text) && Build.VERSION.SDK_INT >= 33 &&
                                checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                                != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                            if (reminderReply != null || alertReply != null) throw new IllegalStateException();
                            reminderReply = reply;
                            reminderTime = text;
                            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 88);
                        } else BriefReminder.configure(this, text, reply);
                    }
                    case "alerts" -> {
                        if ("get".equals(text)) {
                            reply.send("ok", AxiomWidget.enabled(this) ? "on" : "off", 0);
                        } else if ("on".equals(text) && Build.VERSION.SDK_INT >= 33 &&
                                checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                                != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                            if (alertReply != null) throw new IllegalStateException();
                            alertReply = reply;
                            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 87);
                        } else {
                            reply.send("ok", AxiomWidget.alerts(this, "on".equals(text)), 0);
                        }
                    }
                    case "localAsk" -> { showLocalAsk(); reply.send("ok", "", 0); }
                    case "chat" -> chat.start(id, text, reply);
                    case "cancel" -> chat.cancel(id);
                    case "dictate" -> {
                        if (recognizer != null) throw new IllegalStateException();
                        quiet();
                        startActivityForResult(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                            .putExtra(RecognizerIntent.EXTRA_PROMPT, "Dictate a draft for Axiom"), DICTATE);
                        recognizer = reply;
                    }
                    case "share" -> {
                        if (text.length() > 100000) throw new IllegalArgumentException();
                        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(Intent.EXTRA_TEXT, text);
                        startActivity(Intent.createChooser(send, "Share reply"));
                        reply.send("ok", "", 0);
                    }
                    case "speak" -> read(id, text, reply);
                    case "quiet" -> { quiet(); reply.send("ok", "", 0); }
                    case "save" -> {
                        if (saver != null) throw new IllegalStateException();
                        startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                            .putExtra(Intent.EXTRA_TITLE, "Kernel-Axiom.json"), SAVE);
                        backup = text;
                        saver = reply;
                    }
                    default -> reply.send("error", "Unknown action.", 0);
                }
            } catch (RuntimeException e) {
                reply.send("error", "This action is unavailable on this device.", 0);
            }
        } catch (JSONException ignored) {}
    }

    // Separate, explicit local-only path. Do not forward chat history, memory, or drafts.
    private void showLocalAsk() {
        if (localAskPending || localAskDialog) return;
        EditText input = new EditText(this);
        input.setHint("Type a local question");
        input.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(1000)});
        input.setMaxLines(6);
        localAskDialog = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Local Ask")
            .setMessage("Only this question goes to the separate Substrate Local Model app. No online fallback, history, or tools.")
            .setView(input).setNegativeButton("Cancel", null)
            .setPositiveButton("Review in local model", null).create();
        dialog.setOnDismissListener(d -> localAskDialog = false);
        dialog.setOnShowListener(d -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String prompt = input.getText().toString().trim();
            if (prompt.isEmpty() || prompt.length() > 1000) { input.setError("Enter a question (up to 1000 characters)."); return; }
            Intent ask = new Intent("dev.substrate.localmodel.ASK")
                .setClassName("dev.substrate.localmodel.preview", "dev.substrate.localmodel.preview.AskActivity")
                .putExtra("prompt", prompt);
            localAskPending = true;
            try {
                startActivityForResult(ask, LOCAL_ASK);
                dialog.dismiss();
            } catch (ActivityNotFoundException | SecurityException ex) {
                localAskPending = false;
                new AlertDialog.Builder(this).setTitle("Local model not installed")
                    .setMessage("Install the Substrate Local Model private Android preview and import its verified Qwen model. No Ollama or paid key required. Your question was not sent online.")
                    .setPositiveButton("OK", null).show();
            }
        }));
        dialog.show();
    }

    private void read(String id, String text, FreeChat.Output reply) {
        quiet();
        if (!speechReady || text.isEmpty() || text.length() > 100000) {
            reply.send("error", "Check Android text-to-speech or try a shorter reply.", 0);
            return;
        }
        reader = reply;
        readingId = id;
        int limit = TextToSpeech.getMaxSpeechInputLength();
        for (int start = 0; start < text.length();) {
            int end = Math.min(text.length(), start + limit);
            if (end < text.length()) {
                int space = text.lastIndexOf(' ', end - 1);
                if (space > start) end = space + 1;
                else if (Character.isHighSurrogate(text.charAt(end - 1))) end--;
            }
            String token = end == text.length() ? id : id + "-" + start;
            if (speech.speak(text.substring(start, end), TextToSpeech.QUEUE_ADD, null, token)
                    == TextToSpeech.ERROR) { completeReading(id, true); return; }
            start = end;
        }
    }

    private void completeReading(String token, boolean error) {
        runOnUiThread(() -> {
            if (reader == null || token == null) return;
            if (!token.equals(readingId) && !(error && token.startsWith(readingId + "-"))) return;
            reader.send(error ? "error" : "ok", error ? "Cannot read this reply aloud." : "", 0);
            reader = null;
            if (error) speech.stop();
        });
    }

    private void quiet() {
        if (speech != null) speech.stop();
        if (reader != null) reader.send("ok", "", 0);
        reader = null;
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receive(intent);
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == 88 && reminderReply != null) {
            BriefReminder.configure(this, reminderTime, reminderReply);
            reminderReply = null;
            reminderTime = null;
        }
        if (code == 87 && alertReply != null) {
            alertReply.send("ok", AxiomWidget.alerts(this, true), 0);
            alertReply = null;
        }
    }

    private void receive(Intent intent) {
        if (BriefReminder.OPEN.equals(intent.getAction())) {
            showBrief = true;
            deliver();
            return;
        }
        if ("app.kernel.axiom.RESUME".equals(intent.getAction())) {
            resumeTask = true;
            deliver();
            return;
        }
        if (!Intent.ACTION_SEND.equals(intent.getAction()) || !"text/plain".equals(intent.getType())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.trim().isEmpty()) return;
        if (text.length() > 100000) {
            Toast.makeText(this, "Share fewer than 100,000 characters.", Toast.LENGTH_LONG).show();
            return;
        }
        shared = text;
        deliver();
    }

    private void deliver() {
        if (showBrief && inbox != null) { inbox.send("brief", "", 0); showBrief = false; }
        if (resumeTask && inbox != null) { inbox.send("resume", "", 0); resumeTask = false; }
        if (shared != null && inbox != null) { inbox.send("draft", shared, 0); shared = null; }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == LOCAL_ASK) {
            boolean expected = localAskPending;
            localAskPending = false;
            if (!expected || result != RESULT_OK || data == null) return;
            String answer;
            try { answer = data.getStringExtra("answer"); } catch (RuntimeException ex) { return; }
            if (answer == null || answer.trim().isEmpty() || answer.length() > 16000) return;
            TextView body = new TextView(this);
            body.setTextIsSelectable(true);
            body.setText(answer);
            int pad = (int)(20 * getResources().getDisplayMetrics().density);
            body.setPadding(pad, pad, pad, pad);
            ScrollView scroller = new ScrollView(this);
            scroller.addView(body);
            new AlertDialog.Builder(this).setTitle("Local model answer")
                .setView(scroller).setPositiveButton("Close", null).show();
            return;
        }
        Intent ok = result == RESULT_OK ? data : null;
        Uri uri = ok == null ? null : ok.getData();
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (code == OPEN && selection != null) {
            selection.onReceiveValue(uri == null ? null : new Uri[]{uri});
            selection = null;
        } else if (code == DICTATE && recognizer != null) {
            List<String> lines = ok == null ? null : ok.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            recognizer.send("ok", lines == null || lines.isEmpty() ? "" : lines.get(0), 0);
            recognizer = null;
        } else if (code == SAVE && saver != null) {
            FreeChat.Output reply = saver;
            String json = backup;
            saver = null;
            backup = null;
            final Uri target = uri;
            if (target == null) { reply.send("ok", "Cancelled.", 0); return; }
            new Thread(() -> {
                try (OutputStream stream = getContentResolver().openOutputStream(target, "wt")) {
                    if (stream == null) throw new IOException();
                    stream.write(json.getBytes(StandardCharsets.UTF_8));
                } catch (Exception e) {
                    runOnUiThread(() -> reply.send("error", "Could not save backup.", 0));
                    return;
                }
                runOnUiThread(() -> reply.send("ok", "Backup saved.", 0));
            }).start();
        }
    }

    @Override protected void onStop() { quiet(); super.onStop(); }
    @Override protected void onDestroy() {
        AxiomWidget.ended(this);
        chat.close();
        quiet();
        if (speech != null) speech.shutdown();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
