package ir.sarvnema.app;

public class HandoffClockSpec {
    public static void main(String[] args) {
        assert HandoffClock.target(91234, 1000, 1.25f, -1) == 92484;
        assert HandoffClock.target(91234, 0, 1f, 0) == 91234;
        assert HandoffClock.target(91234, 500, 1f, 91500) == 91499;
        assert HandoffClock.target(0, 0, 1f, 48000) == 0;
        assert !HandoffClock.aligned(0, 91234);
        assert HandoffClock.aligned(91100, 91234);
        System.out.println("PASS: lock-screen playback clock");
    }
}
