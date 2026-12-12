package app.kernel.axiom;

import android.os.Handler;
import android.os.Looper;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;

/** One credential-free stream at a time. Never proxy a caller-provided URL or headers. */
final class FreeChat {
    interface Output { void send(String type, String text, int status); }
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private Job active;

    private final class Job implements Runnable {
        final String id, body;
        final Output output;
        volatile boolean stopped;
        volatile HttpsURLConnection connection;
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
                    .put("messages", messages).put("stream", true);
                JSONArray tools = input.optJSONArray("tools");
                if (tools != null && tools.length() > 0) request.put("tools", tools);
                byte[] bytes = request.toString().getBytes(StandardCharsets.UTF_8);
                if (bytes.length > 2097152) {
                    emit("error", "This conversation is too large. Start a new chat.", 0, true);
                    return;
                }
                HttpsURLConnection c = (HttpsURLConnection) new URL(
                    "https://text.pollinations.ai/openai/chat/completions").openConnection();
                connection = c;
                if (stopped) return;
                c.setConnectTimeout(15000);
                c.setReadTimeout(65000);
                c.setUseCaches(false);
                c.setInstanceFollowRedirects(false);
                c.setRequestMethod("POST");
                c.setRequestProperty("Content-Type", "application/json");
                c.setRequestProperty("Accept", "text/event-stream");
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream out = c.getOutputStream()) { out.write(bytes); }
                int status = c.getResponseCode();
                if (status != 200) {
                    emit("headers", "", status >= 400 && status <= 599 ? status : 502, true);
                    return;
                }
                emit("headers", "", 200, false);
                try (Reader in = new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8)) {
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
                emit("error", "Free chat interrupted. Check your connection and try again.", 0, true);
            } finally {
                if (connection != null) connection.disconnect();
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
        HttpsURLConnection c = job.connection;
        if (c != null) new Thread(c::disconnect).start();
    }

    void close() {
        if (active != null) cancel(active.id);
        worker.shutdownNow();
    }
}
