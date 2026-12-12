// 用短包络电钢琴、低音和滤波噪声合成深夜电台。只在玩家手动开启后创建音频上下文。
let audio, timer;
export function radio(enabled) {
  if (!enabled) {
    clearInterval(timer);
    audio?.close().catch(() => {});
    audio = null;
    return false;
  }
  if (audio) return true;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return false;
  audio = new Audio();
  const master = audio.createGain();
  master.gain.value = 0.14;
  master.connect(audio.destination);
  const noise = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() - 0.5) * 0.17;
  const rain = audio.createBufferSource();
  rain.buffer = noise;
  rain.loop = true;
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1650;
  rain.connect(filter).connect(master);
  rain.start();
  const chords = [
    [38, 53, 60, 64, 69],
    [43, 53, 59, 64, 67],
    [36, 52, 59, 62, 67],
    [33, 52, 55, 61, 65],
  ];
  let bar = 0;
  function note(midi, t, length, gain, type = 'sine') {
    const env = audio.createGain(),
      osc = audio.createOscillator();
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    osc.type = type;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env).connect(master);
    osc.start(t);
    osc.stop(t + length + 0.1);
  }
  function measure() {
    if (document.hidden) return;
    const t = audio.currentTime + 0.04;
    const [bass, ...chord] = chords[bar % 4];
    note(bass, t, 2.45, 0.44, 'triangle');
    note(bass + 7, t + 1.8, 1.6, 0.24, 'triangle');
    chord.forEach((v, i) => note(v, t + 0.57 + i * 0.02, 3.4, 0.22));
    if (bar % 2) note(chord[bar % 3] + 12, t + 2.38, 2.5, 0.17);
    bar++;
  }
  measure();
  timer = setInterval(measure, 3600);
  return true;
}
