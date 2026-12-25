/*
 * @honuware/ui/video — the video catalog's components (depends on foundation,
 * access and controls), for a site whose server has opted into honuware's video
 * routes. Watching: hw-video-player (with
 * hw-video-practice-controls and hw-video-chapters in it), hw-transcript-panel, hw-video-list and hw-video-watch.
 * Finding: hw-video-library, with hw-video-filter-stack, hw-video-filter and hw-video-card in it,
 * and hw-video-transcript-search for what is said in the videos.
 * Managing: hw-video-manage, with its form, chapter editor and share dialog, hw-video-categories and hw-video-tags. Selectors use the
 * `hw-` prefix.
 */
export { HwVideoPlayerComponent } from './player/video-player.component';
export type { VideoPosition } from './player/video-player.component';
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
export { HwTranscriptPanelComponent } from './transcript-panel/transcript-panel.component';
export type { TranscriptPlayer } from './transcript-panel/transcript-panel.component';
export { STANDARD_PLAYBACK_RATES } from './player/video-player-adapter';
export type { VideoPlayerAdapter, VideoPlayerEvent, VideoPlayerState } from './player/video-player-adapter';
export { YouTubePlayerAdapter, controllableYouTubeUrl } from './player/youtube-player-adapter';
export { Html5PlayerAdapter } from './player/html5-player-adapter';
export { BrowserVideoMedia, HONUWARE_VIDEO_MEDIA, YOUTUBE_FRAME_ORIGIN } from './player/video-media';
export type { VideoMedia, YouTubeFrame } from './player/video-media';

export { VIDEO_URL_HELP, isYouTubeVideoId, parseVideoUrl, youtubeEmbedUrl } from './video-url';
export type { VideoEmbed, VideoPlaybackOptions } from './video-url';
export { hasSpokenWords, markSpokenWords } from './spoken-words';
export type { SpokenPart } from './spoken-words';
export { formatVideoTime } from './video-time';
export {
  MAX_STACK_CHOICES, MAX_STACK_LEVELS, VIDEO_STACK_LABELS, dropUnmatchedChoices, filterVideosByStack, formatVideoStack, isGroupingKind,
  isNewVideo, narrowByDate, parseVideoStack, suggestFromVideos, videoChoices,
} from './video-stack';
export type { VideoDateChoice, VideoStackKind, VideoStackLevel, VideosByDate } from './video-stack';
export { HwVideoCardComponent, formatAddedDate } from './video-card/video-card.component';
export { HwVideoFilterComponent } from './video-filter/video-filter.component';
export type { VideoFilterSuggest } from './video-filter/video-filter.component';
export { HwVideoFilterStackComponent } from './video-filter-stack/video-filter-stack.component';
export type { VideoStackFilter, VideoStackSuggest } from './video-filter-stack/video-filter-stack.component';
export { HwVideoLibraryComponent } from './video-library/video-library.component';
export { HwVideoTranscriptSearchComponent } from './video-transcript-search/video-transcript-search.component';
export { HwVideoCategoriesComponent } from './video-categories/video-categories.component';
export { HwVideoTagsComponent } from './video-tags/video-tags.component';
export { HwVideoContinueComponent } from './video-continue/video-continue.component';
export { HwVideoSavedComponent } from './video-saved/video-saved.component';
