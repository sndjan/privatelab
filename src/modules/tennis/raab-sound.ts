// Sounds of the "Schlag den Raab" wheel, made with Web Audio (no files).

let context: AudioContext | null = null;

function tone(frequency: number, at: number, seconds: number, volume: number, type: OscillatorType) {
  if (!context) return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const start = context.currentTime + at;
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds);
}

// Browsers only allow sound after a tap, so call this from the tap.
export function unlockSound() {
  try {
    context ??= new AudioContext();
    void context.resume();
  } catch {
    // No sound then.
  }
}

export const playTick = () => tone(1100, 0, 0.035, 0.25, "square");

export function playWin() {
  [523, 659, 784, 1047].forEach((frequency, i) => tone(frequency, i * 0.11, i === 3 ? 0.7 : 0.2, 0.3, "triangle"));
}
