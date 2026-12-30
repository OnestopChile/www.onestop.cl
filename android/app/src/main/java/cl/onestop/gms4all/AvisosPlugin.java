package cl.onestop.gms4all;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Avisos en la bandeja del teléfono mientras la app está abierta. */
@CapacitorPlugin(name = "Avisos", permissions = { @Permission(alias = "avisos", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class AvisosPlugin extends Plugin {
    private static final String CHANNEL = "tratos";

    @PluginMethod
    public void pedirPermiso(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("avisos") != PermissionState.GRANTED) requestPermissionForAlias("avisos", call, "listo");
        else call.resolve();
    }

    @PermissionCallback
    private void listo(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void mostrar(PluginCall call) {
        Context context = getContext();
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        if (manager.areNotificationsEnabled()) {
            if (Build.VERSION.SDK_INT >= 26) context.getSystemService(NotificationManager.class)
                .createNotificationChannel(new NotificationChannel(CHANNEL, "Tratos", NotificationManager.IMPORTANCE_HIGH));
            Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            try {
                manager.notify(call.getInt("id", 1), new NotificationCompat.Builder(context, CHANNEL)
                    .setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(call.getString("title", "Gms4All"))
                    .setContentText(call.getString("body", ""))
                    .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE))
                    .setAutoCancel(true)
                    .build());
            } catch (SecurityException ignored) {
                // Sin permiso: la app igual muestra el aviso dentro.
            }
        }
        call.resolve();
    }
}
