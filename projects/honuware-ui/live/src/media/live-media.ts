import { InjectionToken } from '@angular/core';

import { GuestMixer } from './guest-mixer';

export interface LiveDevice {
  id: string;
  label: string;
}

export interface LiveDevices {
  cameras: LiveDevice[];
  microphones: LiveDevice[];
}

/** Which camera and microphone, or whichever the browser picks. */
export interface LiveDeviceChoice {
  cameraId?: string;
  microphoneId?: string;
}

/** How loud a microphone is right now, from 0 to 1. */
export interface MicrophoneLevel {
  read(): number;
  stop(): void;
}

/** The sound in the host's room. GuestMixer has the rule for who hears whom. */
export interface HostSound {
  setMicrophone(stream: MediaStream | null): void;
  /** What a guest sends, or null while there is nothing. */
  setGuest(guestId: number, stream: MediaStream | null): void;
  /** What to send to a guest. */
  trackFor(guestId: number): MediaStreamTrack;
  removeGuest(guestId: number): void;
  close(): void;
}

/**
 * The camera, the microphone and Web Audio: everything the live components need
 * from the computer they run on. A spec provides FakeLiveMedia
 * (@honuware/ui/testing) for HONUWARE_LIVE_MEDIA, which opens no real device.
 */
export interface LiveMedia {
  /** Asks the browser, which asks the person. Whoever opens it stops its tracks. */
  open(choice: LiveDeviceChoice): Promise<MediaStream>;
  /** What there is to choose from. They have names only once something was opened. */
  devices(): Promise<LiveDevices>;
  watchLevel(stream: MediaStream): MicrophoneLevel;
  createHostSound(): HostSound;
}

export class BrowserLiveMedia implements LiveMedia {
  async open({ cameraId, microphoneId }: LiveDeviceChoice): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) {
      // A page that isn't served over https has no camera to ask for.
      throw new DOMException('This page may not use a camera.', 'NotAllowedError');
    }
    return navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...(cameraId ? { deviceId: { exact: cameraId } } : {}) },
      audio: { echoCancellation: true, ...(microphoneId ? { deviceId: { exact: microphoneId } } : {}) },
    });
  }

  async devices(): Promise<LiveDevices> {
    const found = (await navigator.mediaDevices?.enumerateDevices()) ?? [];
    const named = (kind: MediaDeviceKind, name: string) => found
      .filter((device) => device.kind === kind)
      .map(({ deviceId, label }, index) => ({ id: deviceId, label: label || `${name} ${index + 1}` }));
    return { cameras: named('videoinput', 'Camera'), microphones: named('audioinput', 'Microphone') };
  }

  watchLevel(stream: MediaStream): MicrophoneLevel {
    const context = new AudioContext();
    const analyser = new AnalyserNode(context, { fftSize: 512 });
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    return {
      read: () => {
        analyser.getFloatTimeDomainData(samples);
        // Speech is far quieter than the loudest a microphone can be.
        return Math.min(1, 4 * Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length));
      },
      stop: () => void context.close(),
    };
  }

  createHostSound(): HostSound {
    return new BrowserHostSound();
  }
}

export class BrowserHostSound implements HostSound {
  private readonly context = new AudioContext();
  private readonly mixer = new GuestMixer(this.context, this.context.destination);
  private readonly outputs = new Map<number, MediaStreamAudioDestinationNode>();
  private readonly players = new Map<number, HTMLAudioElement>();

  setMicrophone(stream: MediaStream | null): void {
    this.mixer.setHost(this.sourceOf(stream));
  }

  setGuest(guestId: number, stream: MediaStream | null): void {
    this.stopPlayer(guestId);
    if (stream) {
      // Chrome gives Web Audio nothing from a connection until an element plays
      // it as well. Muted, or the host would hear the guest twice.
      const player = new Audio();
      player.muted = true;
      player.srcObject = stream;
      player.play().catch(() => undefined);
      this.players.set(guestId, player);
    }
    this.mixer.setGuest(guestId, this.sourceOf(stream));
  }

  trackFor(guestId: number): MediaStreamTrack {
    let output = this.outputs.get(guestId);
    if (!output) {
      output = this.context.createMediaStreamDestination();
      this.mixer.mixFor(guestId).connect(output);
      this.outputs.set(guestId, output);
    }
    return output.stream.getAudioTracks()[0];
  }

  removeGuest(guestId: number): void {
    this.stopPlayer(guestId);
    this.mixer.removeGuest(guestId);
    this.outputs.delete(guestId);
  }

  close(): void {
    [...this.players.keys()].forEach((guestId) => this.stopPlayer(guestId));
    void this.context.close();
  }

  private sourceOf(stream: MediaStream | null): AudioNode | null {
    return stream && stream.getAudioTracks().length > 0 ? this.context.createMediaStreamSource(stream) : null;
  }

  private stopPlayer(guestId: number): void {
    const player = this.players.get(guestId);
    if (player) {
      player.pause();
      player.srcObject = null;
      this.players.delete(guestId);
    }
  }
}

export function stopTracks(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

/**
 * What there is to choose from after an opening failed, or null when the browser
 * won't say. It gives no IDs to a page that was never allowed to open anything.
 */
export async function devicesAfterFailure(media: LiveMedia): Promise<LiveDevices | null> {
  try {
    const { cameras, microphones } = await media.devices();
    const found = { cameras: cameras.filter(({ id }) => id), microphones: microphones.filter(({ id }) => id) };
    return found.cameras.length + found.microphones.length > 0 ? found : null;
  } catch {
    return null;
  }
}

/** The choice without a device that isn't there any more, which could never open. */
export function choiceAmong({ cameraId, microphoneId }: LiveDeviceChoice, devices: LiveDevices): LiveDeviceChoice {
  return {
    cameraId: devices.cameras.some(({ id }) => id === cameraId) ? cameraId : undefined,
    microphoneId: devices.microphones.some(({ id }) => id === microphoneId) ? microphoneId : undefined,
  };
}

/** Whether a list shows this device: the one that is on or, with nothing on, the one that would be. Any is ''. */
export function isShownDevice(
  stream: MediaStream | null, choice: LiveDeviceChoice, kind: 'video' | 'audio', deviceId: string,
): boolean {
  if (stream) {
    return stream.getTracks().find((track) => track.kind === kind)?.getSettings().deviceId === deviceId;
  }
  return ((kind === 'video' ? choice.cameraId : choice.microphoneId) ?? '') === deviceId;
}

/** What to say when the camera and microphone wouldn't open. */
export function mediaProblem(error: unknown): string {
  switch ((error as { name?: string } | null)?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Your browser is blocking the camera or microphone. Allow them for this site, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera or microphone was found. Plug one in, then try again.';
    case 'NotReadableError':
    case 'AbortError':
      return 'Another program is using your camera or microphone. Close it, then try again.';
    default:
      return "Your camera and microphone couldn't be turned on. Please try again.";
  }
}

export const HONUWARE_LIVE_MEDIA = new InjectionToken<LiveMedia>(
  'HONUWARE_LIVE_MEDIA',
  { providedIn: 'root', factory: () => new BrowserLiveMedia() },
);
