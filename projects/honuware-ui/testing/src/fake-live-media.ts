import type { HostSound, LiveDeviceChoice, LiveDevices, LiveMedia, MicrophoneLevel } from '@honuware/ui/live';

let soundContext: AudioContext | undefined;

/** A real track that carries silence, from no microphone. */
export function fakeAudioTrack(): MediaStreamTrack {
  soundContext ??= new AudioContext();
  return soundContext.createMediaStreamDestination().stream.getAudioTracks()[0];
}

/** A real track that carries an empty picture, from no camera. */
export function fakeVideoTrack(): MediaStreamTrack {
  const canvas = document.createElement('canvas');
  canvas.getContext('2d');
  return canvas.captureStream().getVideoTracks()[0];
}

/** The host's sound, which plays nothing: it records who was put in and what was made for whom. */
export class FakeHostSound implements HostSound {
  microphone: MediaStream | null = null;
  /** What each guest sends, by their ID. */
  readonly guests = new Map<number, MediaStream | null>();
  /** What was made for each guest to hear, by their ID. */
  readonly mixes = new Map<number, MediaStreamTrack>();
  isClosed = false;

  setMicrophone(stream: MediaStream | null): void {
    this.microphone = stream;
  }

  setGuest(guestId: number, stream: MediaStream | null): void {
    this.guests.set(guestId, stream);
  }

  trackFor(guestId: number): MediaStreamTrack {
    const mix = this.mixes.get(guestId) ?? fakeAudioTrack();
    this.mixes.set(guestId, mix);
    return mix;
  }

  removeGuest(guestId: number): void {
    this.guests.delete(guestId);
    this.mixes.delete(guestId);
  }

  close(): void {
    this.isClosed = true;
  }
}

/**
 * A camera and microphone that aren't there, for `HONUWARE_LIVE_MEDIA`. What it
 * opens are real tracks of nothing, so a test can check that they were stopped.
 */
export class FakeLiveMedia implements LiveMedia {
  /** What was asked for at each opening. */
  readonly opened: LiveDeviceChoice[] = [];
  /** What each opening gave. */
  readonly streams: MediaStream[] = [];
  readonly sounds: FakeHostSound[] = [];
  /** The next opening fails with an error of this name, once: `NotAllowedError`, `NotFoundError`, `NotReadableError`. */
  failNextWith: string | null = null;
  level = 0;
  available: LiveDevices = {
    cameras: [{ id: 'camera-1', label: 'Webcam' }, { id: 'camera-2', label: 'OBS Virtual Camera' }],
    microphones: [{ id: 'microphone-1', label: 'Headset' }, { id: 'microphone-2', label: 'Desk microphone' }],
  };

  /** How many tracks are still on, of all that were opened. */
  get tracksOn(): number {
    return this.streams.flatMap((stream) => stream.getTracks()).filter((track) => track.readyState === 'live').length;
  }

  async open(choice: LiveDeviceChoice): Promise<MediaStream> {
    this.opened.push(choice);
    if (this.failNextWith) {
      const name = this.failNextWith;
      this.failNextWith = null;
      throw new DOMException('', name);
    }
    const video = fakeVideoTrack();
    const audio = fakeAudioTrack();
    video.getSettings = () => ({ deviceId: choice.cameraId ?? this.available.cameras[0]?.id });
    audio.getSettings = () => ({ deviceId: choice.microphoneId ?? this.available.microphones[0]?.id });
    const stream = new MediaStream([video, audio]);
    this.streams.push(stream);
    return stream;
  }

  async devices(): Promise<LiveDevices> {
    return this.available;
  }

  watchLevel(): MicrophoneLevel {
    return { read: () => this.level, stop: () => undefined };
  }

  createHostSound(): FakeHostSound {
    const sound = new FakeHostSound();
    this.sounds.push(sound);
    return sound;
  }
}
