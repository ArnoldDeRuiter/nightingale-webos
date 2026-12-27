package nl.arnolderuiter.nightingalemic;

import android.annotation.SuppressLint;
import android.content.Context;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Listens, finds the note 20 times a second and sends it to phone-mic. No sound leaves the phone. */
final class Microphone {
    interface Listener {
        void level(float level);
        /** place is 0 to 3: yellow, blue, green, pink. */
        void connected(int place, boolean tvListens);
        void noConnection();
        /** It has stopped by itself. */
        void stopped(String reason);
    }

    private static final int RATE = 44100, SMALLER = 4, SIZE = 1024, STEP = RATE / 20;

    private final String server, name, id = Long.toHexString(System.nanoTime()) + Long.toHexString(Double.doubleToLongBits(Math.random()));
    private final Listener listener;
    private final AudioRecord record;
    private final Object fresh = new Object();
    private volatile boolean running = true;
    private double note;
    private boolean waiting;

    @SuppressLint("MissingPermission")
    Microphone(Context context, String server, String name, Listener listener) throws IOException {
        this.server = server;
        this.name = name;
        this.listener = listener;
        // Clean-up made for phone calls damages singing, so take the plainest sound the phone offers.
        AudioManager audio = context.getSystemService(AudioManager.class);
        boolean plain = "true".equals(audio.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
        int buffer = Math.max(STEP * 4, AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT));
        record = new AudioRecord(plain ? MediaRecorder.AudioSource.UNPROCESSED : MediaRecorder.AudioSource.VOICE_RECOGNITION,
                RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, buffer);
        if (record.getState() != AudioRecord.STATE_INITIALIZED) {
            record.release();
            throw new IOException("No microphone found.");
        }
        record.startRecording();
        if (record.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
            record.release();
            throw new IOException("Another app has the microphone. Close it and try again.");
        }
        new Thread(this::listen, "listen").start();
        new Thread(this::send, "send").start();
    }

    void stop() {
        running = false;
        synchronized (fresh) { fresh.notifyAll(); }
    }

    private void fail(String reason) {
        if (!running) return;
        stop();
        listener.stopped(reason);
    }

    private void listen() {
        android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_AUDIO);
        short[] part = new short[STEP], last = new short[SIZE * SMALLER];
        float[] small = new float[SIZE];
        try {
            while (running) {
                int count = record.read(part, 0, STEP);
                if (count <= 0) { fail("The microphone stopped. Press Sing to go on."); return; }
                System.arraycopy(last, count, last, 0, last.length - count);
                System.arraycopy(part, 0, last, last.length - count, count);
                double energy = 0;
                for (int i = 0; i < SIZE; i++) {
                    int sum = 0;
                    for (int j = 0; j < SMALLER; j++) sum += last[i * SMALLER + j];
                    small[i] = sum / (SMALLER * 32768f);
                    energy += small[i] * small[i];
                }
                listener.level((float) Math.sqrt(energy / SIZE));
                double heard = Pitch.detect(small, (double) RATE / SMALLER);
                synchronized (fresh) {
                    note = heard;       // on slow Wi-Fi the newest replaces the one that still waits
                    waiting = true;
                    fresh.notifyAll();
                }
            }
        } finally {
            record.release();
        }
    }

    private void send() {
        int missed = 0;
        while (true) {
            double now;
            synchronized (fresh) {
                while (running && !waiting) {
                    try { fresh.wait(); } catch (InterruptedException e) { return; }
                }
                if (!running) break;
                now = note;
                waiting = false;
            }
            try {
                JSONObject answer = post("sing", new JSONObject().put("id", id).put("name", name).put("colours", MainActivity.COLORS.length).put("note", now));
                missed = 0;
                if (answer.has("error")) { fail(answer.getString("error")); return; }
                if (running) listener.connected(answer.getInt("place"), answer.getInt("screens") > 0);
            } catch (Exception e) {
                if (running && ++missed == 3) listener.noConnection();
                try { Thread.sleep(300); } catch (InterruptedException stop) { return; }
            }
        }
        try { post("leave", new JSONObject().put("id", id)); } catch (Exception e) { /* phone-mic notices it by itself */ }
    }

    private JSONObject post(String path, JSONObject body) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(server + "/" + path).openConnection();
        connection.setConnectTimeout(3000);
        connection.setReadTimeout(3000);
        connection.setInstanceFollowRedirects(false);
        connection.setDoOutput(true);
        byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
        connection.setFixedLengthStreamingMode(bytes.length);
        try (OutputStream out = connection.getOutputStream()) { out.write(bytes); }
        boolean good = connection.getResponseCode() < 400;
        ByteArrayOutputStream text = new ByteArrayOutputStream();
        // Reading to the end lets the next note use the same connection.
        try (InputStream in = good ? connection.getInputStream() : connection.getErrorStream()) {
            byte[] part = new byte[512];
            for (int n; (n = in.read(part)) > 0; ) text.write(part, 0, n);
        }
        return new JSONObject(text.toString("UTF-8"));
    }
}
