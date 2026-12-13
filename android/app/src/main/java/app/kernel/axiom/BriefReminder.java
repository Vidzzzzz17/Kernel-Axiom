package app.kernel.axiom;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.util.Calendar;

/** One opt-in, inexact local reminder. No WebView, network or conversation access. */
public final class BriefReminder extends BroadcastReceiver {
    private static final String CHANNEL = "axiom_daily_brief";
    private static final String FIRE = "app.kernel.axiom.BRIEF_ALARM";
    static final String OPEN = "app.kernel.axiom.OPEN_BRIEF";
    private static final int CODE = 731;
    private static final int FLAGS = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;

    static String time(Context context) {
        return context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE).getString("time", "");
    }

    static boolean valid(String time) {
        return time != null && time.matches("([01][0-9]|2[0-3]):[0-5][0-9]");
    }

    private static boolean allowed(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Daily brief",
            NotificationManager.IMPORTANCE_DEFAULT));
        return manager.areNotificationsEnabled() &&
            manager.getNotificationChannel(CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    private static PendingIntent alarm(Context context) {
        return PendingIntent.getBroadcast(context, CODE,
            new Intent(context, BriefReminder.class).setAction(FIRE), FLAGS);
    }

    static void configure(Context context, String value, FreeChat.Output reply) {
        try {
            if ("get".equals(value)) {
                reply.send("ok", time(context), 0);
                return;
            }
            if ("off".equals(value)) {
                context.getSystemService(AlarmManager.class).cancel(alarm(context));
                context.getSystemService(NotificationManager.class).cancel(CODE);
                value = "";
            } else {
                if (!valid(value) || !allowed(context)) {
                    reply.send("error", "Allow daily brief notifications in Android Settings.", 0);
                    return;
                }
                schedule(context, value);
            }
            context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE).edit().putString("time", value).apply();
            reply.send("ok", value, 0);
        } catch (RuntimeException error) {
            reply.send("error", "Android could not change this reminder.", 0);
        }
    }

    static void schedule(Context context, String time) {
        if (!valid(time)) return;
        Calendar next = Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY, Integer.parseInt(time.substring(0, 2)));
        next.set(Calendar.MINUTE, Integer.parseInt(time.substring(3)));
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= System.currentTimeMillis()) next.add(Calendar.DATE, 1);
        context.getSystemService(AlarmManager.class).setAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), alarm(context));
    }

    @Override public void onReceive(Context context, Intent intent) {
        String time = time(context);
        if (!valid(time)) return;
        try {
            schedule(context, time);
            if (!FIRE.equals(intent.getAction()) || !allowed(context)) return;
            Intent open = new Intent(context, MainActivity.class).setAction(OPEN)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            Notification notification = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.peek_icon)
                .setContentTitle("Axiom Companion")
                .setContentText("Open your daily brief")
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(PendingIntent.getActivity(context, CODE, open, FLAGS))
                .setAutoCancel(true).build();
            context.getSystemService(NotificationManager.class).notify(CODE, notification);
        } catch (RuntimeException ignored) {
            // The user can revoke notifications or restrict alarms at any time.
        }
    }
}
