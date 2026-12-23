/*
 * @honuware/ui/video — the video catalog's components (depends on foundation,
 * access and controls), for a site whose server has opted into honuware's video
 * routes. Watching: hw-video-player (with
 * hw-video-practice-controls and hw-video-chapters in it), hw-video-list and hw-video-watch.
 * Managing: hw-video-manage, with its form, chapter editor and share dialog. Selectors use the
 * `hw-` prefix.
 */
export { HwVideoPlayerComponent } from './player/video-player.component';
export { HwVideoListComponent } from './video-list/video-list.component';
export { HwVideoWatchComponent } from './video-watch/video-watch.component';
export { HwVideoManageComponent } from './video-manage/video-manage.component';
export { HwVideoFormComponent } from './video-form/video-form.component';
export { HwVideoShareDialogComponent } from './video-share-dialog/video-share-dialog.component';
export type { HwVideoShareDialogData } from './video-share-dialog/video-share-dialog.component';
export { WHO_CAN_WATCH, whoCanWatchLabel } from './who-can-watch';
export { HwVideoPracticeControlsComponent } from './practice-controls/practice-controls.component';
export type { VideoPartLoop } from './practice-controls/practice-controls.component';
export { HwVideoChaptersComponent } from './chapters/video-chapters.component';
export { HwVideoChapterEditorComponent } from './chapter-editor/video-chapter-editor.component';
export { STANDARD_PLAYBACK_RATES } from './player/video-player-adapter';
export type { VideoPlayerAdapter, VideoPlayerEvent, VideoPlayerState } from './player/video-player-adapter';
export { YouTubePlayerAdapter, controllableYouTubeUrl } from './player/youtube-player-adapter';
export { Html5PlayerAdapter } from './player/html5-player-adapter';
export { BrowserVideoMedia, HONUWARE_VIDEO_MEDIA, YOUTUBE_FRAME_ORIGIN } from './player/video-media';
export type { VideoMedia, YouTubeFrame } from './player/video-media';

export { VIDEO_URL_HELP, isYouTubeVideoId, parseVideoUrl, youtubeEmbedUrl } from './video-url';
export type { VideoEmbed, VideoPlaybackOptions } from './video-url';
export { formatVideoTime } from './video-time';
