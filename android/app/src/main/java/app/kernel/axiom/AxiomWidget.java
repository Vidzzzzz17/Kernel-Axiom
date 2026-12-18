package app.kernel.axiom;

import android.Manifest;
import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.os.Build;
import android.widget.RemoteViews;
import org.json.JSONObject;

/** Only bounded counters and a fixed status vocabulary can reach system surfaces. */
public class AxiomWidget extends AppWidgetProvider {
    private static final String CHANNEL = "axiom_activity";
    private static final int NOTICE = 730;
    private static State latest = new State("ready", 0, 0);
    private static boolean inSession;

    static class State {
        final String code;
        final int done, total;
        State(String code, int done, int total) {
            this.code = code;
            this.total = Math.min(999, Math.max(0, total));
            this.done = Math.min(this.total, Math.max(0, done));
        }
        String label() {
            return switch (code) {
                case "working" -> "Thinking";
                case "reading" -> "Reading";
                case "writing" -> "Writing";
                case "saving" -> "Saving";
                case "approval" -> "Needs approval";
                case "done" -> "Done";
                case "error" -> "Needs attention";
                case "paused" -> "Stopped";
                default -> "Ready";
            };
        }
        boolean active() {
            return switch (code) {
                case "working", "reading", "writing", "saving", "approval" -> true;
                default -> false;
            };
        }
        int tint() {
            return switch (code) {
                case "done" -> 0xff52e79a;
                case "error" -> 0xffff6779;
                case "approval", "paused" -> 0xffffbd55;
                default -> 0xff47adff;
            };
        }
        String detail(boolean wide) {
            if (total > 0) return done + " of " + total + " steps";
            if (!wide) return "Axiom";
            return switch (code) {
                case "approval" -> "Review in Axiom";
                case "error" -> "Check the conversation";
                case "done" -> "Open your reply";
                case "paused" -> "View conversation";
                case "ready" -> "Open Kernel Axiom";
                default -> "Working on your request";
            };
        }
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("axiom_peek", Context.MODE_PRIVATE);
    }

    static void accept(Context c, String text) throws org.json.JSONException {
        JSONObject data = new JSONObject(text);
        String code = data.getString("phase");
        if (!code.matches("ready|working|reading|writing|saving|approval|done|error|paused"))
            throw new IllegalArgumentException();
        State next = new State(code, data.optInt("done"), data.optInt("total"));
        boolean changed = !code.equals(latest.code) || next.total != latest.total || next.done != latest.done;
        latest = next;
        inSession = true;
        if (!next.active()) {
            prefs(c).edit().putString("phase", code).putInt("done", next.done).putInt("total", next.total).apply();
        } else prefs(c).edit().remove("phase").remove("done").remove("total").apply();
        refresh(c);
        if (changed || code.equals("ready")) notifyStatus(c);
    }

    private static State current(Context c) {
        if (inSession) return latest;
        SharedPreferences p = prefs(c);
        return new State(p.getString("phase", "ready"), p.getInt("done", 0), p.getInt("total", 0));
    }

    static void ended(Context c) {
        if (latest.active()) {
            inSession = false;
            latest = new State("ready", 0, 0);
            refresh(c);
            c.getSystemService(NotificationManager.class).cancel(NOTICE);
        }
    }

    static String pin(Context c, boolean wide) {
        AppWidgetManager widgets = AppWidgetManager.getInstance(c);
        if (widgets.isRequestPinAppWidgetSupported() &&
            widgets.requestPinAppWidget(component(c, wide), null, null))
            return "Confirm placement on your home screen.";
        return "Long-press your home screen, choose Widgets and look for Axiom Widget Preview.";
    }

    private static ComponentName component(Context c, boolean wide) {
        return new ComponentName(c, wide ? WideWidget.class : AxiomWidget.class);
    }

    private static PendingIntent launch(Context c) {
        Intent open = new Intent(c, MainActivity.class).setAction("app.kernel.axiom.RESUME")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 730, open,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** A direct local brief shortcut; does not trigger a routine or send a prompt. */
    private static PendingIntent openBrief(Context c) {
        Intent open = new Intent(c, MainActivity.class).setAction(BriefReminder.OPEN)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 732, open,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static boolean permitted(Context c) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return (Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED) && manager.areNotificationsEnabled()
            && (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    static boolean enabled(Context c) {
        return prefs(c).getBoolean("alerts", false) && permitted(c);
    }

    static String alerts(Context c, boolean on) {
        boolean accepted = on && permitted(c);
        prefs(c).edit().putBoolean("alerts", accepted).apply();
        notifyStatus(c);
        return accepted ? "on" : on ? "Allow notifications in Android Settings to see status." : "off";
    }

    private static void notifyStatus(Context c) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        State status = current(c);
        if (!enabled(c) || status.code.equals("ready")) {
            manager.cancel(NOTICE);
            return;
        }
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Task status",
            NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
        Notification.Builder note = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.peek_icon).setLargeIcon(face(status))
            .setContentTitle("Axiom · " + status.label()).setContentText(status.detail(true))
            .setOnlyAlertOnce(true).setShowWhen(false).setContentIntent(launch(c))
            .setAutoCancel(true).setOngoing(status.active()).setTimeoutAfter(status.active() ? 300000 : 90000)
            .setVisibility(Notification.VISIBILITY_PUBLIC).setColor(status.tint());
        if (status.active() && status.total > 0) note.setProgress(status.total, status.done, false);
        manager.notify(NOTICE, note.build());
    }

    @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        if (ids.length > 0) manager.updateAppWidget(ids, view(c, this instanceof WideWidget));
    }

    private static void refresh(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        for (boolean wide : new boolean[]{false, true}) {
            int[] ids = manager.getAppWidgetIds(component(c, wide));
            if (ids.length > 0) manager.updateAppWidget(ids, view(c, wide));
        }
    }

    static RemoteViews view(Context c, boolean wide) {
        State s = current(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), wide ? R.layout.peek_wide : R.layout.peek_square);
        v.setOnClickPendingIntent(R.id.peek_root, launch(c));
        if (wide) v.setOnClickPendingIntent(R.id.peek_brief, openBrief(c));
        v.setTextViewText(R.id.peek_label, s.label());
        v.setTextViewText(R.id.peek_detail, s.detail(wide));
        v.setImageViewBitmap(R.id.peek_bot, face(s));
        Bitmap glow = Bitmap.createBitmap(180, 128, Bitmap.Config.ARGB_8888);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new RadialGradient(wide ? 40 : 90, 147, 128,
            new int[]{s.tint(), 0xff111217, 0xff06070a}, new float[]{0, .76f, 1}, Shader.TileMode.CLAMP));
        new Canvas(glow).drawRoundRect(0, 0, 180, 128, wide ? 16 : 28, wide ? 33 : 28, p);
        v.setImageViewBitmap(R.id.peek_glow, glow);
        return v;
    }

    private static Bitmap face(State s) {
        Bitmap image = Bitmap.createBitmap(240, 240, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(image);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new LinearGradient(105, 24, 135, 230, new int[]{0xfffafafa, 0xffd6dce5, s.tint()},
            new float[]{0,.53f,1}, Shader.TileMode.CLAMP));
        canvas.drawCircle(120, 120, 102, p);
        p.setShader(null);
        p.setColor(0xff090a0c);
        canvas.save();
        if (s.code.equals("done")) canvas.rotate(-16, 120, 120);
        boolean tired = s.code.equals("paused") || s.code.equals("error");
        int y = s.code.equals("done") ? 90 : 120;
        int x = s.active() ? 131 : 114;
        int h = tired ? 6 : 22;
        int w = tired ? 16 : 11;
        for (int center : new int[]{x-25,x+25})
            canvas.drawRoundRect(center-w,y-h,center+w,y+h,12,12,p);
        canvas.restore();
        canvas.drawCircle(43, 51, 32, p);
        p.setColor(s.tint());
        canvas.drawCircle(43, 51, 27, p);
        p.setColor(0xff090a0c);
        p.setStrokeCap(Paint.Cap.ROUND);
        p.setStrokeWidth(6);
        if (s.code.equals("done")) {
            canvas.drawLine(31,52,39,60,p);
            canvas.drawLine(39,60,55,42,p);
        } else if (s.code.equals("error") || s.code.equals("approval")) {
            canvas.drawLine(43,38,43,53,p);
            canvas.drawCircle(43,62,3,p);
        } else for (int dot : new int[]{32,43,54}) canvas.drawCircle(dot,51,4,p);
        return image;
    }
}
