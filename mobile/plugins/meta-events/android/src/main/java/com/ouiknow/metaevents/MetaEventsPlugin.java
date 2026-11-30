package com.ouiknow.metaevents;

import android.os.Bundle;
import com.facebook.appevents.AppEventsLogger;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Iterator;

/**
 * Meta (Facebook) app events. The SDK starts itself from the app ID and
 * client token in the app's manifest and logs installs and launches on its
 * own. The website hands over the rest (sign-ups, a finished profile)
 * through `log`.
 */
@CapacitorPlugin(name = "MetaEvents")
public class MetaEventsPlugin extends Plugin {

    private AppEventsLogger logger;

    @Override
    public void load() {
        logger = AppEventsLogger.newLogger(getContext());
    }

    @PluginMethod
    public void log(PluginCall call) {
        String name = call.getString("name");
        if (name == null || name.isEmpty()) {
            call.reject("An event needs a name");
            return;
        }
        Bundle parameters = new Bundle();
        JSObject params = call.getObject("params", new JSObject());
        Iterator<String> keys = params.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            Object value = params.opt(key);
            if (value instanceof String) parameters.putString(key, (String) value);
            else if (value instanceof Integer || value instanceof Long) parameters.putLong(key, ((Number) value).longValue());
            else if (value instanceof Number) parameters.putDouble(key, ((Number) value).doubleValue());
        }
        logger.logEvent(name, parameters);
        call.resolve();
    }
}
