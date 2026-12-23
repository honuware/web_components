import { Directive, ElementRef, effect, inject, input } from '@angular/core';

/** Plays a stream in a `<video>`, which has no attribute for one. */
@Directive({ selector: 'video[hwMediaStream]', standalone: true })
export class HwMediaStreamDirective {
  readonly hwMediaStream = input.required<MediaStream | null>();

  constructor() {
    const video = inject<ElementRef<HTMLVideoElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const stream = this.hwMediaStream();
      video.srcObject = stream;
      if (stream) {
        video.play().catch((error) => {
          // On a page nobody has clicked, a browser plays only what makes no
          // sound. The picture is better than nothing.
          if (error?.name === 'NotAllowedError' && !video.muted) {
            video.muted = true;
            video.play().catch(() => undefined);
          }
        });
      }
      onCleanup(() => (video.srcObject = null));
    });
  }
}
