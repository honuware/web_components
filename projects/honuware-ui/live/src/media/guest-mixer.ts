/**
 * Who hears whom in the host's room. Each guest gets a mix of their own: the
 * host's microphone and every other guest, and never themselves, as hearing
 * yourself a moment late makes it hard to speak. The host hears every guest.
 */
export class GuestMixer {
  private host: AudioNode | null = null;
  private readonly mixes = new Map<number, AudioNode>();
  private readonly voices = new Map<number, AudioNode>();

  /** `hostHears` is where the host listens: the speakers, or their headphones. */
  constructor(private readonly context: BaseAudioContext, private readonly hostHears: AudioNode) {}

  /** The node takes only what this gives it: whatever it was connected to is let go. */
  setHost(microphone: AudioNode | null): void {
    this.host?.disconnect();
    this.host = microphone;
    this.mixes.forEach((mix) => microphone?.connect(mix));
  }

  /** The guest's voice, or null while there is none. */
  setGuest(guestId: number, voice: AudioNode | null): void {
    this.voices.get(guestId)?.disconnect();
    this.voices.delete(guestId);
    if (voice) {
      this.voices.set(guestId, voice);
      voice.connect(this.hostHears);
      this.mixes.forEach((mix, listenerId) => {
        if (listenerId !== guestId) {
          voice.connect(mix);
        }
      });
    }
  }

  /** What this guest hears. It follows who comes and goes. */
  mixFor(guestId: number): AudioNode {
    let mix = this.mixes.get(guestId);
    if (!mix) {
      mix = this.context.createGain();
      this.mixes.set(guestId, mix);
      this.host?.connect(mix);
      for (const [speakerId, voice] of this.voices) {
        if (speakerId !== guestId) {
          voice.connect(mix);
        }
      }
    }
    return mix;
  }

  removeGuest(guestId: number): void {
    this.setGuest(guestId, null);
    const mix = this.mixes.get(guestId);
    if (mix) {
      this.host?.disconnect(mix);
      this.voices.forEach((voice) => voice.disconnect(mix));
      mix.disconnect();
      this.mixes.delete(guestId);
    }
  }
}
