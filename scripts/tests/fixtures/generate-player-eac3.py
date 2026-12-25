"""Generate player-eac3.mkv with Python and PyAV 18.0.0. No media inputs."""

from array import array
from math import pi, sin
from pathlib import Path

import av


def generate(path):
    seconds, fps, rate = 50, 8, 32000
    with av.open(str(path), "w", format="matroska", options={"fflags": "+bitexact"}) as mux:
        video = mux.add_stream("libx264", rate=fps)
        video.width, video.height, video.pix_fmt = 160, 90, "yuv420p"
        video.options = {
            "tune": "zerolatency",
            "profile": "baseline",
            "crf": "28",
            "x264-params": f"keyint={2 * fps}:scenecut=0:threads=1",
        }
        audio = mux.add_stream("eac3", rate=rate)
        audio.layout, audio.bit_rate = "5.1(side)", 25000
        mux.start_encoding()
        packets = []
        for i in range(seconds * fps):
            frame = av.VideoFrame(video.width, video.height, video.pix_fmt)
            # Alternate two solid shades at keyframes so seeks are visible.
            for plane, level in zip(frame.planes, (66 + 28 * (i // (2 * fps) % 2), 140, 110)):
                plane.update(bytes([level]) * plane.buffer_size)
            frame.pts = i
            packets.extend(video.encode(frame))
        packets.extend(video.encode())

        size = audio.codec_context.frame_size
        tone = array("f", (0.4 * sin(2 * pi * 1500 * t / rate) for t in range(size)))
        silence = bytes(4 * size)
        for i in range(seconds * rate // size):
            frame = av.AudioFrame(format="fltp", layout="5.1(side)", samples=size)
            frame.sample_rate = rate
            frame.pts = i * size
            # Simulate dialogue on FC only, 720 ms on followed by 240 ms off.
            for channel, plane in enumerate(frame.planes):
                plane.update(tone if channel == 2 and i % 20 < 15 else silence)
            packets.extend(audio.encode(frame))
        packets.extend(audio.encode())

        for packet in sorted(packets, key=lambda p: p.dts * p.time_base):
            mux.mux(packet)


if __name__ == "__main__":
    generate(Path(__file__).with_name("player-eac3.mkv"))
