// Synthesised garage sounds, one per assembly stage. No audio files needed.
export function createCarSounds(context) {
  const output = context.createDynamicsCompressor()
  const volume = context.createGain()
  volume.gain.value = 0.6
  volume.connect(output)
  output.connect(context.destination)

  const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

  let current // lets a new sound fade out the previous one

  // Gain node with a click-free fade in and fade out
  function envelope(bus, start, peak, attack, length) {
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(peak, start + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
    gain.connect(bus)
    return gain
  }

  function tone(bus, start, { type = 'sine', from, to = from, peak, attack = 0.005, length }) {
    const oscillator = context.createOscillator()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, start)
    oscillator.frequency.exponentialRampToValueAtTime(to, start + length)
    oscillator.connect(envelope(bus, start, peak, attack, length))
    oscillator.start(start)
    oscillator.stop(start + length)
  }

  function hiss(bus, start, { from, to = from, q = 1, peak, attack = 0.003, length }) {
    const source = context.createBufferSource()
    source.buffer = noise
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = q
    filter.frequency.setValueAtTime(from, start)
    filter.frequency.exponentialRampToValueAtTime(to, start + length)
    source.connect(filter)
    filter.connect(envelope(bus, start, peak, attack, length))
    source.start(start, Math.random())
    source.stop(start + length)
  }

  // Engine: stacked detuned oscillators through a filter that opens with revs
  function rev(bus, start, length, pitches, peak) {
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 3
    filter.connect(envelope(bus, start, peak, 0.12, length))
    const glide = (param, scale) => {
      param.setValueAtTime(pitches[0] * scale, start)
      pitches.slice(1).forEach((pitch, i) => {
        param.exponentialRampToValueAtTime(pitch * scale, start + (length * (i + 1)) / (pitches.length - 1))
      })
    }
    glide(filter.frequency, 9)
    for (const [type, ratio] of [['sawtooth', 1], ['sawtooth', 1.007], ['square', 0.5], ['triangle', 2]]) {
      const oscillator = context.createOscillator()
      oscillator.type = type
      glide(oscillator.frequency, ratio)
      oscillator.connect(filter)
      oscillator.start(start)
      oscillator.stop(start + length)
    }
  }

  // Soft clipping adds the grit of a loud exhaust
  const grit = new Float32Array(1024)
  for (let i = 0; i < grit.length; i++) grit[i] = Math.tanh((i / 511.5 - 1) * 4)

  // F1 engine: points are [seconds, firing pitch in Hz, loudness 0 to 1]
  function f1Engine(bus, start, points) {
    const drive = context.createWaveShaper()
    drive.curve = grit
    drive.oversample = '4x'
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 2
    const level = context.createGain()
    drive.connect(filter).connect(level).connect(bus)

    const length = points[points.length - 1][0]
    const follow = (param, value) => {
      param.setValueAtTime(value(points[0]), start)
      points.slice(1).forEach((point) => param.exponentialRampToValueAtTime(value(point), start + point[0]))
    }
    follow(level.gain, ([, , loud]) => Math.max(loud * 0.55, 0.0001))
    follow(filter.frequency, ([, pitch, loud]) => 500 + pitch * 14 * loud)

    // Low rumble, main note and high scream
    for (const [type, ratio, mix] of [['sawtooth', 0.5, 0.5], ['sawtooth', 1, 0.45], ['sawtooth', 1.012, 0.35], ['square', 1.5, 0.15], ['sawtooth', 2, 0.2]]) {
      const oscillator = context.createOscillator()
      oscillator.type = type
      follow(oscillator.frequency, ([, pitch]) => pitch * ratio)
      const gain = context.createGain()
      gain.gain.value = mix
      oscillator.connect(gain).connect(drive)
      oscillator.start(start)
      oscillator.stop(start + length)
    }
  }

  const stages = [
    // Chassis: heavy thud and a metal clank as it lands
    (bus, t) => {
      tone(bus, t, { from: 130, to: 42, peak: 0.9, length: 0.45 })
      hiss(bus, t, { from: 900, to: 200, peak: 0.5, length: 0.18 })
      for (const [pitch, peak] of [[523, 0.16], [1187, 0.11], [1873, 0.07]]) tone(bus, t + 0.02, { from: pitch, peak, length: 0.6 })
    },
    // Wheels: two bursts from a pit-stop wheel gun
    (bus, t) => {
      for (const burst of [0, 0.34]) {
        for (let i = 0; i < 9; i++) hiss(bus, t + burst + i * 0.022, { from: 2400, q: 2, peak: 0.55, length: 0.025 })
        tone(bus, t + burst, { type: 'triangle', from: 320, to: 760, peak: 0.22, attack: 0.02, length: 0.24 })
      }
    },
    // Power unit: engine fires, blips and settles
    (bus, t) => rev(bus, t, 1.5, [48, 170, 88, 205, 62], 0.3),
    // Final assembly: drum, drum, then launch through the gears
    (bus, t) => {
      f1Engine(bus, t, [
        [0, 90, 0.3],
        [0.16, 330, 1], [0.42, 100, 0.35], // first blip
        [0.56, 390, 1], [0.86, 95, 0.4], // second blip
        [1.05, 110, 0.6],
        [1.75, 430, 1], [1.82, 270, 0.7], // first gear, shift
        [2.45, 470, 1], [2.52, 320, 0.7], // second gear, shift
        [3.2, 500, 1], [3.29, 370, 0.7], // third gear, shift
        [4.0, 540, 0.9],
        [4.8, 420, 0.001], // car pulls away
      ])
      // Kick under each blip
      for (const at of [0.14, 0.54]) tone(bus, t + at, { from: 120, to: 40, peak: 0.8, length: 0.3 })
      // Exhaust crackles when the throttle lifts
      for (const at of [0.34, 0.39, 0.46, 0.78, 0.84, 0.92, 1.82, 2.52, 3.29]) {
        hiss(bus, t + at, { from: 1400, to: 300, peak: 0.7, length: 0.05 })
      }
      // Turbo whistle climbing with the car
      tone(bus, t + 1.05, { from: 1800, to: 5200, peak: 0.05, attack: 1.5, length: 3.2 })
    },
  ]

  return {
    play(stageIndex, when = context.currentTime) {
      current?.gain.setTargetAtTime(0, when, 0.03)
      current = context.createGain()
      current.connect(volume)
      stages[stageIndex](current, when + 0.01)
    },
  }
}
