package app.chinish;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ChinishReview")
public class ChinishReviewPlugin extends Plugin {
    @PluginMethod
    public void prepareSignOut(PluginCall call) {
        if (getActivity() instanceof MainActivity activity) activity.prepareOfflineReviewSignOut(call);
        else call.resolve();
    }
}
