# Video

`mkt video SPEC.json` turns a list of scenes into a finished MP4 (H.264, ready for Reels, Shorts, X and LinkedIn) plus an `.srt`
subtitles file. Each scene has a background (a HireAnything photo, an AI image, or a video clip), animated text, the logo and the URL.
Scenes cross-fade, photos slowly zoom, and text slides in. Music and voiceover are added if you give the files.

## Workflow

1. **Concept** from research: one problem, one turn, one CTA. 15 to 30 seconds for Reels and Shorts.
2. **Script**: hook (0 to 2 s), problem, turn, how HireAnything helps (only real features), CTA. Write the voiceover line for each scene.
3. **Scenes**: 4 to 7, 2.5 to 5 seconds each. On-screen text is short (it must be read in the time).
4. **Backgrounds**: pick from `assets\photos`. For scenes no photo covers, and after I agree to the cost, make AI clips:
   `mkt imagine video "prompt" --ratio 9:16 --seconds 5 --out video\clip-1.mp4` (Grok Imagine, needs `XAI_API_KEY`).
   Prompts: describe camera, subject, light and motion; no text, logos or signs in the clip; no famous faces.
5. **Write the spec** (`video\spec.json`) and run `mkt video video\spec.json`. Rendering takes about 5 to 10 seconds per second of video.
6. **Watch it** (open the MP4). Check text timing, spelling, that nothing is cut off. Re-render after changes.
7. **Caption, hashtags, title** per platform (modules\content.md, modules\hashtags-seo.md). Save next to the video.
8. Make **2 or 3 variations** (different hook scene, photo order or length) and say which you would post and why.

```json
{
  "size": "story",
  "fps": 30,
  "scenes": [
    { "template": "photo", "photo": "photos/live-performance.jpg", "eyebrow": "31 December", "headline": "The party's booked.", "duration": 3, "say": "The party's booked." },
    { "template": "photo", "photo": "photos/business-travel.jpg", "headline": "But how is everyone *getting home?*", "duration": 3.5 },
    { "template": "bold", "headline": "Minibuses, coaches and chauffeurs. *Zero surge pricing.*", "body": "From checked UK operators.", "duration": 4 },
    { "template": "end", "headline": "Need it? *Hire it.*", "cta": "Book on HireAnything", "duration": 3.5 }
  ],
  "music": "video/music.mp3",
  "out": "nye-ride-home.mp4"
}
```

Scene fields are the poster fields (modules\posters.md) plus: `duration` (seconds), `clip` (a video file used as the background instead
of `photo`), `say` (voiceover line, also used in the subtitles). Top level: `size` (`story` for 9:16, `square`, `portrait`, `x` or `youtube` for 16:9),
`fps`, `music` and `voiceover` (audio files we have the rights to; optional), `out`.

## Styles

| Style | How |
|---|---|
| Problem-solution, educational, checklist | photos + `bold` and `checklist` scenes (works now, no cost) |
| Motion graphics, launch, announcement | `bold` and `end` scenes, short durations, no photos |
| Meme or trend format | AI image or clip of the situation + top text as the headline; never a real person's photo |
| Cinematic or storytelling ad | Grok Imagine clips (one per scene) + short text |
| UGC-style or presenter | a real person films it on a phone, using the script; then add text scenes with `mkt video` using the phone clip as `clip` |

We do not make AI avatars of real people or fake customer testimonials. Music: use a track we have rights to, or add music in the
Instagram or TikTok app when posting.
