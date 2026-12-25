import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Says when the server has saved a video for the viewer or taken one out, from
 * whichever component asked. Somebody can be back on the videos page before the
 * answer to **Remove from Saved** comes, and its **Saved** filter then asks again.
 */
@Injectable({ providedIn: 'root' })
export class VideoSaves {
  readonly changed = new Subject<void>();
}
