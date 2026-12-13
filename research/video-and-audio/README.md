# Video and audio

**Priority: 8. Effort: S to M. Libraries: none required. The browser's `<video>`/`<audio>` elements and YouTube's privacy-enhanced embed are enough. Optional: `media-chrome` 4.19.5 (MIT) for consistent controls.**

## Summary

Two needs:

1. **An existing video**: "show me a video of a hummingbird's wings in slow motion", "how do you tie a bowline". The answer is a YouTube embed, chosen by the server from a search, never a URL the model invents.
2. **A sound**: "what does a theremin sound like", "play middle C", "what does a 440 Hz tone sound like". Real recordings come from Wikimedia Commons audio; tones and notes are generated in the browser with the Web Audio API.

## Video

### Finding a video

The model writes a search query; the server looks it up. Options:

| Option | Cost and limits | Notes |
| --- | --- | --- |
| **YouTube Data API v3 `search.list`** | needs an API key; 10,000 quota units a day by default, a search costs 100 units (about 100 searches a day) | the standard route; terms in the YouTube API Services Terms of Service apply |
| Wikimedia Commons video (`filetype:video`) | free, openly licensed, WebM | small catalogue, but no tracking and no third-party player |
| Curated list | free | for demos and tests |

Plan: use the YouTube Data API when `YOUTUBE_API_KEY` is set, with `type=video`, `videoEmbeddable=true`, `safeSearch=strict`, `maxResults=3`; fall back to Commons video otherwise. Cache results for a day. Then confirm the chosen id is embeddable and get its title through oEmbed (`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=<id>&format=json`), which needs no key.

### Schema

```python
class VideoClip(Strict):
    component: Literal["video"]
    title: str
    query: str                       # what to search for
    start_seconds: int | None        # jump to the relevant part, when the model knows it
    caption: str
```

Server-only fields added by a patch after lookup: `provider: "youtube" | "commons" | null`, `video_id: str | null` (YouTube ids match `^[A-Za-z0-9_-]{11}$`; validate), `src` for Commons (an app-origin proxy URL), `resolved_title`, `channel`.

### Rendering (`web/src/components/VideoView.tsx`)

- YouTube: render a click-to-load poster first (thumbnail from `https://i.ytimg.com/vi/<id>/hqdefault.jpg` through the server's image proxy, a play button, title and channel). Only on click insert:

  ```html
  <iframe src="https://www.youtube-nocookie.com/embed/<id>?start=<n>&rel=0"
          title="<resolved title>" allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerpolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          loading="lazy"></iframe>
  ```

  `youtube-nocookie.com` is YouTube's privacy-enhanced mode, which does not store viewer information until the viewer plays the video. Click-to-load means no request to Google happens until the user chooses. The player requires `allow-scripts allow-same-origin` to work; it is cross-origin, so this does not give it access to the app.
- Commons: `<video controls preload="metadata" src="/api/media/<id>">` with captions when Commons has timed text.
- Aspect ratio 16:9 with `aspect-ratio` CSS.

### CSP

When the main page gets a CSP (see `research/widget-sandbox/`), add `frame-src https://www.youtube-nocookie.com` and `media-src 'self'`.

## Audio

### Recordings

Same server search as images, with `filetype:audio` on Commons (Ogg Vorbis, Opus, FLAC, WAV, MP3). Commons holds instrument samples, bird songs (also see xeno-canto, CC licences, API v3 needs a key), speech pronunciations and historical recordings. Proxy through `/api/media/{id}`; show author and licence.

### Generated sound

```python
class Tone(Strict):
    kind: Literal["sine", "square", "sawtooth", "triangle", "noise"]
    frequency_hz: float | None        # 20 to 20,000
    note: str | None                  # scientific pitch like "C4", "A#3"
    start_seconds: float
    duration_seconds: float           # up to 10
    gain: float                       # 0 to 1

class SoundClip(Strict):
    component: Literal["sound"]
    title: str
    source: Literal["recording", "synth"]
    query: str | None                 # for recording
    tones: list[Tone] | None          # for synth, up to 64
    caption: str
```

Render synth clips with Web Audio (`OscillatorNode`, `GainNode` with short attack and release ramps to avoid clicks, an `AudioBuffer` of random samples for noise). Show a waveform or a piano-key strip as the visual. Browsers block audio until a user gesture, so always use a play button, never autoplay. For musical notation, see `research/science-and-music/` (abcjs plays the score it draws).

Clamp frequency to 20–20,000 Hz and gain to ≤0.5 to protect ears and speakers; cap total length at 30 seconds.

### Voice path conflict

On the voice path the bot is speaking through the same speakers. Starting a clip while the bot talks is confusing, and the microphone may pick it up and transcribe it. Rules:

- Never autoplay on voice.
- When the user presses play on voice, send a `client.media_playing` message on the WebSocket; the server mutes bot output or pauses the user-turn detector until `client.media_stopped`. Deepgram will transcribe a narrator in a video otherwise. If that is too much work, show "Pause the conversation to play" and keep playback manual.

## Router

```python
("video", re.compile(r"\b(video|clip|footage|watch|how (do|to) (i |you )?(tie|fold|cook|knit|fix))\b", re.I), "video"),
("sound", re.compile(r"\b(what does .+ sound like|play (a |the )?(sound|note|tone|chord)|hear (a|the))\b", re.I), "sound"),
```

## Security and policy

- No model-written URLs: ids and file names come from the server's lookup and are validated against strict patterns.
- YouTube: follow the YouTube API Services Terms (attribution to YouTube is the player itself; do not modify or hide player controls; respect the embeddable flag).
- `safeSearch=strict` for YouTube; the Commons content caveat from `research/images-and-galleries/` applies.

## Effort

| Step | Effort |
| --- | --- |
| Video schema, YouTube and Commons lookup, oEmbed check, cache | M |
| Click-to-load player, Commons `<video>` | S |
| Synth sound component | S |
| Recording search (shared with images) | S |
| Voice-path mute handshake | S to M |

## Acceptance criteria

- "Show me a video of how to tie a bowline" shows a poster; no request goes to Google before the user clicks.
- A spec with an invalid `video_id` (wrong length, bad characters) is rejected.
- "Play an A4" plays 440 Hz after a click, at a safe level, and never autoplays.
- On voice, playing a video does not produce a transcript of the video's narration.
