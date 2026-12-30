package cl.onestop.gms4all;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(AvisosPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
