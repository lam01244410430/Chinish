package app.chinish;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ChinishReview")
public class ChinishReviewPlugin extends Plugin {
    @PluginMethod
    public void signOut(PluginCall call) {
        if (getActivity() instanceof MainActivity activity) activity.clearOfflineReviewOnSignOut();
        call.resolve();
    }
}
