package in.kotalabs.tailor;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Hide customer information from screenshots, screen recording and task previews.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
}
