import { light } from "./designs";

// Everything is synthesized locally after the visitor presses the speaker.
export function ambience() {
  const audio = new AudioContext();
  const master = audio.createGain();
  master.gain.value = 0;
  master.connect(audio.destination);
  const buffer = audio.createBuffer(1, audio.sampleRate * 5, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const noise = audio.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const water = audio.createBiquadFilter();
  water.type = "lowpass";
  water.frequency.value = 810;
  const breeze = audio.createBiquadFilter();
  breeze.type = "bandpass";
  breeze.frequency.value = 440;
  const wind = audio.createGain();
  noise.connect(water).connect(master);
  noise.connect(breeze).connect(wind).connect(master);
  noise.start();

  function note(
    frequency: number,
    end: number,
    start: number,
    length: number,
    volume: number,
  ) {
    const voice = audio.createOscillator(),
      envelope = audio.createGain();
    voice.frequency.setValueAtTime(frequency, start);
    voice.frequency.exponentialRampToValueAtTime(end, start + length);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(volume, start + 0.025);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    voice.connect(envelope).connect(master);
    voice.start(start);
    voice.stop(start + length);
  }
  let call = -1;
  return {
    audio,
    update(t: number) {
      const time = audio.currentTime;
      const { day, dusk, night } = light(t);
      const tide =
        0.5 + 0.5 * Math.sin(time * 1.15 + 0.45 * Math.cos(time * 1.9));
      master.gain.setTargetAtTime(0.124 + 0.046 * tide, time, 0.15);
      water.frequency.setTargetAtTime(420 + day * 520 + 220 * tide, time, 0.22);
      wind.gain.setTargetAtTime(
        0.2 + 0.76 * dusk + 0.18 * Math.sin(time * 0.7),
        time,
        0.22,
      );
      const cycle = Math.floor(time / 6.5);
      if (cycle === call) return;
      call = cycle;
      if (day > 0.4) {
        note(1760, 2540, time + 0.07, 0.23, 0.045 * day);
        note(2390, 1840, time + 0.32, 0.2, 0.035 * day);
      }
      if (night > 0.4)
        for (let i = 0; i < 4; i++)
          note(3120, 3220, time + 0.1 + i * 0.15, 0.11, 0.018 * night);
    },
  };
}
