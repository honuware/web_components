import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { fakeVideoTrack } from '@honuware/ui/testing';

import { HwMediaStreamDirective } from './media-stream.directive';

@Component({
  standalone: true,
  imports: [HwMediaStreamDirective],
  template: '<video [hwMediaStream]="stream()"></video>',
})
class HostComponent {
  readonly stream = signal<MediaStream | null>(null);
}

describe('HwMediaStreamDirective', () => {
  function open() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const video: HTMLVideoElement = fixture.nativeElement.querySelector('video');
    const show = (stream: MediaStream | null) => {
      fixture.componentInstance.stream.set(stream);
      fixture.detectChanges();
    };
    return { fixture, video, show };
  }

  it('plays the stream it is given, the next one, and none', () => {
    const { video, show } = open();
    const play = spyOn(video, 'play').and.resolveTo();
    const [first, second] = [new MediaStream([fakeVideoTrack()]), new MediaStream([fakeVideoTrack()])];
    show(first);
    expect(video.srcObject).toBe(first);
    show(second);
    expect(video.srcObject).toBe(second);
    expect(play).toHaveBeenCalledTimes(2);
    show(null);
    expect(video.srcObject).toBeNull();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('plays without sound where the browser allows no more', async () => {
    const { video, show } = open();
    const play = spyOn(video, 'play').and.returnValues(Promise.reject(new DOMException('', 'NotAllowedError')), Promise.resolve());
    show(new MediaStream([fakeVideoTrack()]));
    await new Promise((resolve) => setTimeout(resolve));
    expect(video.muted).toBeTrue();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('lets go of the stream when it goes', () => {
    const { fixture, video, show } = open();
    show(new MediaStream([fakeVideoTrack()]));
    fixture.destroy();
    expect(video.srcObject).toBeNull();
  });
});
