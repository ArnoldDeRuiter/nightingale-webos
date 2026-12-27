package nl.arnolderuiter.nightingalemic;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

/** The songs page of phone-mic: search, and put a song in the queue under your name. */
public final class SongsActivity extends Activity {
    static final String SERVER = "server", NAME = "name";

    private WebView page;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Uri server = Uri.parse(getIntent().getStringExtra(SERVER));
        FrameLayout frame = new FrameLayout(this);
        frame.setFitsSystemWindows(true);
        page = new WebView(this);
        page.setBackgroundColor(0xFF141226);
        page.getSettings().setJavaScriptEnabled(true);
        page.getSettings().setDomStorageEnabled(true);
        page.getSettings().setAllowFileAccess(false);
        page.getSettings().setAllowContentAccess(false);
        page.setWebViewClient(new WebViewClient() {
            // This screen is only for that one page.
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !String.valueOf(server.getAuthority()).equals(request.getUrl().getAuthority());
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) say("No connection. Use the same Wi-Fi as the TV and check the address.");
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame()) say("Choosing songs is not set up on this server yet. It needs phone-mic 0.6.0 or newer, with NIGHTINGALE_URL.");
            }
        });
        frame.addView(page);
        setContentView(frame);
        page.loadUrl(server.buildUpon().path("songs").appendQueryParameter("name", getIntent().getStringExtra(NAME)).build().toString());
    }

    private void say(String words) {
        TextView text = new TextView(this);
        text.setText(words);
        text.setTextSize(18);
        text.setTextColor(0xFFD8D4EC);
        text.setGravity(Gravity.CENTER);
        int space = Math.round(32 * getResources().getDisplayMetrics().density);
        text.setPadding(space, space, space, space);
        setContentView(text);
    }

    @Override protected void onDestroy() {
        page.destroy();
        super.onDestroy();
    }
}
