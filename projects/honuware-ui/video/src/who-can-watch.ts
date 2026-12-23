import { VideoVisibility } from '@honuware/ui/access';

/** The choices under **Who can watch**, from the fewest people to everyone. */
export const WHO_CAN_WATCH: readonly { visibility: VideoVisibility; label: string }[] = [
  { visibility: 'private', label: 'Only managers' },
  { visibility: 'link', label: 'Anyone with a share link' },
  { visibility: 'signed_in', label: 'Anyone signed in' },
  { visibility: 'permission', label: 'People with a permission' },
  { visibility: 'public', label: 'Everyone' },
];

export function whoCanWatchLabel(visibility: VideoVisibility): string {
  return WHO_CAN_WATCH.find((choice) => choice.visibility === visibility)?.label ?? visibility;
}
