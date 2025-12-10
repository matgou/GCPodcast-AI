export interface NewsItem {
  title: string;
  uri: string;
  source: string;
}

export interface PodcastState {
  status: 'idle' | 'searching' | 'scripting' | 'generating_audio' | 'ready' | 'error';
  uploadStatus: 'idle' | 'uploading' | 'success' | 'error';
  errorMessage?: string;
  newsItems: NewsItem[];
  audioBuffer: AudioBuffer | null;
  script: string | null;
  coverImage: string | null;
}

export interface AppSettings {
  model: string;
  customInstructions: string;
}

export enum VoiceGender {
  MALE = 'MALE',
  FEMALE = 'FEMALE'
}

export interface GenerationConfig {
  topic: string;
  duration: 'short' | 'medium'; // short ~1min, medium ~3min
}