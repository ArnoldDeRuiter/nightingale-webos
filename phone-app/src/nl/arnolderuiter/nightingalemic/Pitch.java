package nl.arnolderuiter.nightingalemic;

/** Which note is being sung. The same method as js/pitch.js: keep them equal. */
final class Pitch {
    private Pitch() {}

    /** Returns a note number (69 is the A of 440 Hz), or 0 for silence and noise. */
    static double detect(float[] samples, double rate) {
        int size = samples.length, half = size / 2;
        int low = (int) Math.floor(rate / 1000), high = Math.min(half, (int) Math.ceil(rate / 70));
        double energy = 0;
        for (float sample : samples) energy += sample * sample;
        if (energy / size < 0.00002) return 0;
        double[] scores = new double[high + 1];
        double best = 0;
        for (int lag = low; lag <= high; lag++) {
            double same = 0, power = 0;
            for (int i = 0; i < half; i++) {
                double a = samples[i], b = samples[i + lag];
                same += a * b;
                power += a * a + b * b;
            }
            scores[lag] = power > 0 ? 2 * same / power : 0;
            best = Math.max(best, scores[lag]);
        }
        if (best < 0.6) return 0;
        // The first high peak: later ones are the same note an octave or more too low.
        for (int lag = low + 1; lag < high; lag++) {
            if (scores[lag] >= best * 0.9 && scores[lag] >= scores[lag - 1] && scores[lag] >= scores[lag + 1]) {
                double bend = scores[lag - 1] - 2 * scores[lag] + scores[lag + 1];
                double exact = lag + (bend != 0 ? (scores[lag - 1] - scores[lag + 1]) / (2 * bend) : 0);
                return 69 + 12 * Math.log(rate / exact / 440) / Math.log(2);
            }
        }
        return 0;
    }
}
