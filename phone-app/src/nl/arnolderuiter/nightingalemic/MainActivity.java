package nl.arnolderuiter.nightingalemic;

import android.Manifest;
import android.app.Activity;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputFilter;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.IOException;

public final class MainActivity extends Activity implements Microphone.Listener {
    private static final int[] COLORS = {0xFFFFD166, 0xFF6FD3FF};
    private static final String[] NAMES = {"yellow", "blue"};
    private static final String HINT = "Hold the phone close to your mouth, like a microphone.";
    private static final String DEFAULT_PORT = "64451";

    private SharedPreferences settings;
    private EditText server, name;
    private SingButton button;
    private TextView text;
    private Microphone microphone;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        settings = getSharedPreferences("settings", MODE_PRIVATE);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setGravity(Gravity.CENTER);
        page.setPadding(dp(24), dp(16), dp(24), dp(16));
        text = label(HINT, 18, 0xFFD8D4EC);
        text.setMinLines(3);
        name = field("Your name", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS, 24);
        server = field("Address on the TV, like 192.168.1.10", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI, 100);
        button = new SingButton(this);
        button.setOnClickListener(view -> { if (microphone == null) start(); else stop(HINT); });
        page.addView(label("Sing with your phone", 26, 0xFFFFFFFF));
        page.addView(name, size());
        page.addView(server, size());
        LinearLayout.LayoutParams round = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        round.topMargin = dp(12);
        page.addView(button, round);
        page.addView(text, size());
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setFitsSystemWindows(true);
        scroll.addView(page);
        setContentView(scroll);
        name.setText(settings.getString("name", ""));
        server.setText(settings.getString("server", ""));
    }

    private void start() {
        String who = name.getText().toString().trim(), where = address(server.getText().toString());
        if (who.isEmpty()) { text.setText("Type your name first."); name.requestFocus(); return; }
        if (where == null) { text.setText("Type the address that the TV shows under \"Sing with your phone\"."); server.requestFocus(); return; }
        settings.edit().putString("name", who).putString("server", server.getText().toString().trim()).apply();
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
            return;
        }
        try {
            microphone = new Microphone(this, where, who, this);
        } catch (IOException e) {
            text.setText(e.getMessage());
            return;
        }
        getSystemService(InputMethodManager.class).hideSoftInputFromWindow(name.getWindowToken(), 0);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        name.setEnabled(false);
        server.setEnabled(false);
        button.show("Stop", 0xFF5B4A86, 0xFFFFFFFF);
        text.setText("Connecting…");
    }

    private void stop(String reason) {
        if (microphone == null) return;
        microphone.stop();
        microphone = null;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        name.setEnabled(true);
        server.setEnabled(true);
        button.setLevel(0);
        button.show("Sing", 0xFF2A2648, 0xFFFFFFFF);
        text.setText(reason);
    }

    /** People type or paste the address in many ways: with https://, a slash at the end, or without the port. */
    static String address(String typed) {
        String host = typed.trim().replaceFirst("^[A-Za-z-]+://", "").replaceFirst("[/?#].*$", "");
        if (!host.matches("[A-Za-z0-9.-]+(:[0-9]{1,5})?")) return null;
        return "http://" + host + (host.contains(":") ? "" : ":" + DEFAULT_PORT);
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) start();
        else text.setText("Allow the microphone for this app in Android's settings, then press Sing.");
    }

    @Override protected void onStop() {
        super.onStop();
        stop("Stopped, because the app was closed. Press Sing to go on.");
    }

    // From the threads of Microphone: ignore what comes in after a stop.
    private void show(Runnable change) { runOnUiThread(() -> { if (microphone != null) change.run(); }); }

    @Override public void level(float level) { show(() -> button.setLevel(level)); }

    @Override public void connected(int place, boolean tvListens) {
        show(() -> {
            button.show("Stop", COLORS[place], 0xFF141226);
            String now = tvListens ? "You are " + NAMES[place] + " on the TV." : "The TV app is not listening. Open Nightingale on the TV.";
            if (!now.contentEquals(text.getText())) text.setText(now);
        });
    }

    @Override public void noConnection() {
        show(() -> {
            button.show("Stop", 0xFF5B4A86, 0xFFFFFFFF);
            text.setText("No connection. Use the same Wi-Fi as the TV and check the address.");
        });
    }

    @Override public void stopped(String reason) { show(() -> stop(reason)); }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private LinearLayout.LayoutParams size() {
        LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(dp(340), LinearLayout.LayoutParams.WRAP_CONTENT);
        size.topMargin = dp(16);
        return size;
    }

    private TextView label(String words, int size, int color) {
        TextView view = new TextView(this);
        view.setText(words);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER);
        return view;
    }

    private EditText field(String hint, int type, int length) {
        EditText view = new EditText(this);
        view.setHint(hint);
        view.setInputType(type);
        view.setSingleLine();
        view.setFilters(new InputFilter[]{new InputFilter.LengthFilter(length)});
        view.setTextSize(18);
        view.setTextColor(0xFFFFFFFF);
        view.setHintTextColor(0xFFA9A3C9);
        view.setGravity(Gravity.CENTER);
        view.setPadding(dp(12), dp(14), dp(12), dp(14));
        GradientDrawable box = new GradientDrawable();
        box.setColor(0xFF2A2648);
        box.setCornerRadius(dp(12));
        box.setStroke(dp(2), 0xFF5B4A86);
        view.setBackground(box);
        view.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        return view;
    }
}
