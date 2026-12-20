package in.starmanufacturing.billing;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/** Sends a file straight into WhatsApp (or WhatsApp Business), optionally to one number. */
@CapacitorPlugin(name = "WhatsApp")
public class WhatsAppPlugin extends Plugin {

    @PluginMethod
    public void shareFile(PluginCall call) {
        String path = call.getString("path");
        String mime = call.getString("mime", "application/pdf");
        String text = call.getString("text", "");
        String phone = call.getString("phone", "");
        if (path == null) { call.reject("No file"); return; }
        try {
            File file = new File(Uri.parse(path).getPath());
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            String[] pkgs = { "com.whatsapp", "com.whatsapp.w4b" };
            for (String pkg : pkgs) {
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType(mime);
                i.putExtra(Intent.EXTRA_STREAM, uri);
                if (text != null && !text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
                if (phone != null && phone.length() >= 10) i.putExtra("jid", phone + "@s.whatsapp.net");
                i.setPackage(pkg);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    getActivity().startActivity(i);
                    JSObject ret = new JSObject();
                    ret.put("app", pkg);
                    call.resolve(ret);
                    return;
                } catch (ActivityNotFoundException e) { /* try next */ }
            }
            call.reject("WhatsApp is not installed on this phone.", "NOT_INSTALLED");
        } catch (Exception e) {
            call.reject("Could not open WhatsApp: " + e.getMessage());
        }
    }
}
