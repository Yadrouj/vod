package ir.sarvnema.app;

/** Playback times are milliseconds. Android can report -1 until a stream is indexed. */
final class HandoffClock {
    static long target(long position, long elapsed, float rate, long duration) {
        long expected = Math.max(0, position) + Math.round(Math.max(0, elapsed) * (double)rate);
        return duration > 0 ? Math.min(expected, duration - 1) : expected;
    }

    static boolean aligned(long actual, long expected) {
        return actual >= 0 && Math.abs(actual - expected) <= 600;
    }
}
