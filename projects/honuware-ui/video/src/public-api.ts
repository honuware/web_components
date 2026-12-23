/*
 * @honuware/ui/video — the video catalog's components (depends on foundation,
 * access and controls), for a site whose server has opted into honuware's video
 * routes. Watching: hw-video-player. Selectors use the `hw-` prefix.
 */
export { HwVideoPlayerComponent } from './player/video-player.component';
export { STANDARD_PLAYBACK_RATES } from './player/video-player-adapter';
export type { VideoPlayerAdapter, VideoPlayerEvent, VideoPlayerState } from './player/video-player-adapter';
export { YouTubePlayerAdapter, controllableYouTubeUrl } from './player/youtube-player-adapter';
export { Html5PlayerAdapter } from './player/html5-player-adapter';
export { BrowserVideoMedia, HONUWARE_VIDEO_MEDIA, YOUTUBE_FRAME_ORIGIN } from './player/video-media';
export type { VideoMedia, YouTubeFrame } from './player/video-media';

export { VIDEO_URL_HELP, isYouTubeVideoId, parseVideoUrl, youtubeEmbedUrl } from './video-url';
export type { VideoEmbed, VideoPlaybackOptions } from './video-url';
export { formatVideoTime } from './video-time';
