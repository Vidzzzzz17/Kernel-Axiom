package app.kernel.axiom;

import android.os.Handler;
import android.os.Looper;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.UnknownHostException;
import javax.net.ssl.SSLException;
import android.util.Log;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import okhttp3.*;

/** One credential-free stream at a time. Never proxy a caller-provided URL or headers. */
final class FreeChat {
    interface Output { void send(String type, String text, int status); }
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final OkHttpClient http = new OkHttpClient.Builder()
        .followRedirects(false).followSslRedirects(false)
        .connectTimeout(15, TimeUnit.SECONDS).readTimeout(65, TimeUnit.SECONDS)
        .callTimeout(85, TimeUnit.SECONDS).build();
    private Job active;

    private final class Job implements Runnable {
        final String id, body;
        final Output output;
        volatile boolean stopped;
        volatile Call connection;
        final Runnable timeout = this::onTimeout;
        void onTimeout() {
            if (active == this) {
                cancel(id);
                output.send("error", "The free model timed out. Try again later.", 0);
            }
        }

        Job(String id, String body, Output output) {
            this.id = id;
            this.body = body;
            this.output = output;
        }

        void emit(String type, String text, int status, boolean last) {
            ui.post(() -> {
                if (active != this) return;
                if (last) {
                    ui.removeCallbacks(timeout);
                    active = null;
                }
                output.send(type, text, status);
            });
        }

        @Override public void run() {
            try {
                JSONObject input = new JSONObject(body);
                JSONArray messages = input.getJSONArray("messages");
                if (messages.length() == 0 || messages.length() > 400) {
                    emit("error", "Start a shorter conversation.", 0, true);
                    return;
                }
                JSONObject request = new JSONObject().put("model", "openai-fast")
                    .put("messages", messages).put("stream", true).put("max_tokens", 4096);
                JSONArray tools = input.optJSONArray("tools");
                if (tools != null && tools.length() > 0) request.put("tools", tools);
                byte[] bytes = request.toString().getBytes(StandardCharsets.UTF_8);
                if (bytes.length > 2097152) {
                    emit("error", "This conversation is too large. Start a new chat.", 0, true);
                    return;
                }
                Request upload = new Request.Builder()
                    .url("https://text.pollinations.ai/openai/chat/completions")
                    .post(RequestBody.create(bytes, MediaType.get("application/json")))
                    .build();
                Call call = http.newCall(upload);
                connection = call;
                if (stopped) { call.cancel(); return; }
                try (Response response = call.execute()) {
                    int status = response.code();
                    if (status != 200) {
                        emit("headers", "", status >= 400 && status <= 599 ? status : 502, true);
                        return;
                    }
                    ResponseBody stream = response.body();
                    if (stream == null || !response.header("Content-Type", "").contains("text/event-stream")) {
                        emit("error", "The free service did not return a chat stream. Try again later.", 0, true);
                        return;
                    }
                    emit("headers", "", 200, false);
                    Reader in = stream.charStream();
                    char[] buffer = new char[8192];
                    int count, total = 0;
                    String carry = "";
                    while (!stopped && (count = in.read(buffer)) != -1) {
                        total += count;
                        if (total > 4194304) throw new IOException("Stream limit");
                        String part = carry + new String(buffer, 0, count);
                        int end = part.length();
                        if (end > 0 && Character.isHighSurrogate(part.charAt(end - 1))) end--;
                        carry = part.substring(end);
                        if (end > 0) emit("chunk", part.substring(0, end), 0, false);
                    }
                    if (!carry.isEmpty()) throw new IOException("Invalid text");
                }
                emit("done", "", 0, true);
            } catch (Exception e) {
                if (stopped) return;
                // Do not log the response, request, user content or exception message.
                Log.w("AxiomChat", e.getClass().getSimpleName());
                String reason = e instanceof UnknownHostException
                    ? "Cannot reach Pollinations. Check your internet connection and DNS."
                    : e instanceof SSLException ? "Secure connection failed. Check the device time and network."
                    : e instanceof InterruptedIOException ? "Free chat timed out. Try again later."
                    : "Free chat interrupted. Check your connection and try again.";
                emit("error", reason, 0, true);
            }
        }
    }

    void start(String id, String body, Output output) {
        if (active != null || body.length() > 2097152) {
            output.send("error", active != null ? "Another reply is running." : "Request too large.", 0);
            return;
        }
        active = new Job(id, body, output);
        ui.postDelayed(active.timeout, 85000);
        worker.execute(active);
    }

    void cancel(String id) {
        Job job = active;
        if (job == null || !job.id.equals(id)) return;
        active = null;
        job.stopped = true;
        ui.removeCallbacks(job.timeout);
        Call call = job.connection;
        if (call != null) call.cancel();
    }

    void close() {
        if (active != null) cancel(active.id);
        worker.shutdownNow();
    }
}
