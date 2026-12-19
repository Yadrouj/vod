# AutoMix DJ controls

Open **AutoMix** on a player with two or more audio tracks. Choose the tracks in playback order and set a transition near the end or at a position on the outgoing track. The timeline shows the start, end, and live playhead. Advanced timing adds an explicit mix-out point, an incoming cue point, and equal-power, linear, or S-shaped gain curves. The mixer fits the window to the available audio if either track is short.

- **Beatmatch:** enable it to estimate the BPM and beat phase of upcoming pairs from small, bounded audio samples. Manual BPM and first-beat markers override estimates. The player preserves pitch while changing the incoming deck's tempo during overlap. This is a steady-tempo, single-grid estimate, not a variable-tempo analysis. Unsupported files, ambiguous beats, and large tempo differences fall back to a normal transition.
- **Deck controls:** the crossfader is automatic by default. In manual mode, once the second deck is ready during the overlap, move the crossfader toward B; reaching B completes the transition. Each deck has its own level and three-band EQ. EQ is opt-in and runs in the browser on compatible audio served through the site, using [Web Audio filters](https://developer.mozilla.org/en-US/docs/Web/API/BiquadFilterNode).
- **A/B loop:** enter the boundaries, capture the current playhead, or select a 4-, 8-, or 16-beat loop when BPM is known. Looping applies to the current track and temporarily suspends handoff. Turning it off resumes normal playback.

The plain player does not create an audio-processing graph. Native background handoffs can play tracks without browser-only DJ effects. AutoMix leaves the current deck audible if the next source stalls or is rejected.
