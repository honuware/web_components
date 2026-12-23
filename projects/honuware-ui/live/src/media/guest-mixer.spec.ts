import { GuestMixer } from './guest-mixer';

const SAMPLE_RATE = 8000;
/** Each person is a note of their own, so what somebody hears says who is in it. */
const NOTES: Record<string, number> = { host: 400, 'guest 1': 700, 'guest 2': 1100, 'guest 3': 1600 };

/** Who is heard in `mix`, by how strong each one's note is in it. */
function heardIn(mix: Float32Array): string[] {
  return Object.entries(NOTES).filter(([, frequency]) => {
    let [real, imaginary] = [0, 0];
    mix.forEach((sample, index) => {
      const angle = (2 * Math.PI * frequency * index) / SAMPLE_RATE;
      real += sample * Math.cos(angle);
      imaginary += sample * Math.sin(angle);
    });
    return (2 * Math.hypot(real, imaginary)) / mix.length > 0.05;
  }).map(([name]) => name);
}

// Real sound, worked out by the browser's own Web Audio, faster than it would play.
describe('GuestMixer', () => {
  let context: OfflineAudioContext;
  let hostHears: GainNode;
  let mixer: GuestMixer;

  beforeEach(() => {
    // One channel for each listener: guests 1 to 3, then the host.
    context = new OfflineAudioContext(4, SAMPLE_RATE, SAMPLE_RATE);
    hostHears = context.createGain();
    mixer = new GuestMixer(context, hostHears);
  });

  function voiceOf(name: string): AudioNode {
    const note = new OscillatorNode(context, { frequency: NOTES[name] });
    const quieter = new GainNode(context, { gain: 0.2 });
    note.connect(quieter);
    note.start();
    return quieter;
  }

  /** What each guest and then the host hears. */
  async function listen(): Promise<string[][]> {
    const channels = new ChannelMergerNode(context, { numberOfInputs: 4 });
    [mixer.mixFor(1), mixer.mixFor(2), mixer.mixFor(3), hostHears].forEach((mix, index) => mix.connect(channels, 0, index));
    channels.connect(context.destination);
    const sound = await context.startRendering();
    return [0, 1, 2, 3].map((channel) => heardIn(sound.getChannelData(channel)));
  }

  const EVERYBODY_BUT_THEMSELVES = [
    ['host', 'guest 2', 'guest 3'],
    ['host', 'guest 1', 'guest 3'],
    ['host', 'guest 1', 'guest 2'],
    ['guest 1', 'guest 2', 'guest 3'],
  ];

  it('gives each of three guests the host and the other two, never themselves, and the host all three', async () => {
    mixer.setHost(voiceOf('host'));
    for (const id of [1, 2, 3]) {
      mixer.mixFor(id);
      mixer.setGuest(id, voiceOf(`guest ${id}`));
    }
    expect(await listen()).toEqual(EVERYBODY_BUT_THEMSELVES);
  });

  it('comes to the same whatever order they arrive in', async () => {
    mixer.setGuest(3, voiceOf('guest 3'));
    mixer.mixFor(2);
    mixer.setGuest(1, voiceOf('guest 1'));
    mixer.setHost(voiceOf('host'));
    mixer.mixFor(1);
    mixer.setGuest(2, voiceOf('guest 2'));
    expect(await listen()).toEqual(EVERYBODY_BUT_THEMSELVES);
  });

  it('lets go of a guest who left, and of the microphone and voice that were replaced', async () => {
    mixer.setHost(voiceOf('guest 1'));
    mixer.setHost(voiceOf('host'));
    mixer.setGuest(2, voiceOf('guest 3'));
    mixer.setGuest(2, voiceOf('guest 2'));
    mixer.mixFor(3);
    mixer.setGuest(3, voiceOf('guest 3'));
    mixer.removeGuest(3);
    expect(await listen()).toEqual([['host', 'guest 2'], ['host'], ['host', 'guest 2'], ['guest 2']]);
  });
});
