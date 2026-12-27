package nl.arnolderuiter.nightingalemic;

import android.app.Activity;
import android.content.Intent;
import android.graphics.ImageFormat;
import android.hardware.Camera;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.view.Gravity;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;

/** Shows the camera until it sees the code of "Sing with your phone". Uses the old camera API: far less code. */
@SuppressWarnings("deprecation")
public final class ScanActivity extends Activity implements SurfaceHolder.Callback, Camera.PreviewCallback {
    static final String ADDRESS = "address";

    private Camera camera;
    private int width, height;
    private FrameLayout page;
    private SurfaceView view;
    private TextView text;
    private HandlerThread thread;
    private Handler reader;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        page = new FrameLayout(this);
        view = new SurfaceView(this);
        view.getHolder().addCallback(this);
        text = new TextView(this);
        text.setText("On the TV: More, Sing with your phone. Point the camera at the code.");
        text.setTextSize(18);
        text.setTextColor(0xFFFFFFFF);
        text.setBackgroundColor(0xCC141226);
        text.setGravity(Gravity.CENTER);
        int space = Math.round(20 * getResources().getDisplayMetrics().density);
        text.setPadding(space, space, space, space);
        page.addView(view, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
        page.addView(text, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        page.setFitsSystemWindows(true);
        setContentView(page);
    }

    @Override public void surfaceCreated(SurfaceHolder holder) {
        thread = new HandlerThread("read");
        thread.start();
        reader = new Handler(thread.getLooper());
        try {
            camera = Camera.open();
            Camera.Parameters settings = camera.getParameters();
            // About 1280 wide: enough for a code across the room, and still quick to read.
            Camera.Size best = null;
            for (Camera.Size size : settings.getSupportedPreviewSizes()) {
                if (best == null || Math.abs(size.width - 1280) < Math.abs(best.width - 1280)) best = size;
            }
            width = best.width;
            height = best.height;
            settings.setPreviewSize(width, height);
            settings.setPreviewFormat(ImageFormat.NV21);
            if (settings.getSupportedFocusModes().contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE)) {
                settings.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);
            }
            camera.setParameters(settings);
            Camera.CameraInfo info = new Camera.CameraInfo();
            Camera.getCameraInfo(0, info);
            int rotation = getWindowManager().getDefaultDisplay().getRotation();
            int turn = (info.orientation - (rotation == Surface.ROTATION_90 ? 90 : rotation == Surface.ROTATION_180 ? 180 : rotation == Surface.ROTATION_270 ? 270 : 0) + 360) % 360;
            camera.setDisplayOrientation(turn);
            fit(turn % 180 != 0);
            camera.setPreviewDisplay(holder);
            camera.startPreview();
            camera.setOneShotPreviewCallback(this);
        } catch (Exception e) {
            text.setText("The camera does not work now. Go back and type the address.");
        }
    }

    /** Keeps the shape of the picture right. */
    private void fit(boolean upright) {
        float shape = upright ? (float) height / width : (float) width / height;
        int w = page.getWidth(), h = page.getHeight();
        view.setLayoutParams(new FrameLayout.LayoutParams(Math.min(w, Math.round(h * shape)), Math.min(h, Math.round(w / shape)), Gravity.CENTER));
    }

    @Override public void surfaceChanged(SurfaceHolder holder, int format, int w, int h) {}

    @Override public void surfaceDestroyed(SurfaceHolder holder) {
        if (camera != null) camera.release();
        camera = null;
        thread.quit();
    }

    @Override public void onPreviewFrame(byte[] picture, Camera source) {
        reader.post(() -> {
            String code = QrCode.read(picture, width, height);
            runOnUiThread(() -> found(code));
        });
    }

    private void found(String code) {
        if (camera == null) return;
        String address = code == null ? null : QrCode.address(code);
        if (address != null) {
            setResult(RESULT_OK, new Intent().putExtra(ADDRESS, address));
            finish();
            return;
        }
        if (code != null) text.setText("This is another code. On the TV: More, Sing with your phone.");
        camera.setOneShotPreviewCallback(this);
    }
}
