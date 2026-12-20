# Posters and graphics

Posters are drawn by `mkt poster` in a real browser from a short JSON spec. The words, logo and URL are exactly what you write,
so there is never misspelt text or a distorted logo. Backgrounds are HireAnything's own photos (`assets/photos`) or an AI image you made.

## Make one

1. Write a spec file in the campaign folder, for example `posters/nye-transport.json`. One object, or a list for several.
2. Run `mkt poster posters/nye-transport.json`.
3. **Look at the PNG** before showing it. Fix anything cramped, cut off or hard to read and draw again.

```json
{
  "template": "photo",
  "size": "portrait",
  "eyebrow": "New Year's Eve",
  "headline": "Booked the party. *Forgot the ride home?*",
  "body": "Minibuses, coaches and chauffeurs from checked UK operators. Zero surge pricing on passenger transport.",
  "cta": "Book your transport",
  "photo": "photos/live-performance.jpg",
  "out": "nye-transport-portrait.png"
}
```

| Field | Meaning |
|---|---|
| `template` | `photo` (full photo, text over a dark fade), `bold` (navy, big headline, photo in a card), `checklist` (light, numbered `points`), `end` (logo card) |
| `size` | `square` 1080x1080 (Instagram, Facebook), `portrait` 1080x1350 (Instagram feed, carousels), `story` 1080x1920 (Stories, Reels cover), `x` 1600x900, `linkedin` 1200x627, `youtube` 1280x720 (thumbnails) |
| `headline` | Up to about 12 words. Put `*stars*` around the words to colour in mint. `\n` for a line break. |
| `eyebrow` | Short label above the headline (2 to 4 words) |
| `body` | One or two sentences. Optional. |
| `points` | Up to 6 short lines (for `checklist`, also works on others) |
| `cta` | Button text, 2 to 4 words. The URL `hireanything.com` is always shown. |
| `photo` | A file in `assets/photos` (`boat-hire`, `business-travel`, `live-performance`, `spare-room`, `storage-hire`, `tradesperson`), a path in the campaign folder, or an AI image |
| `out` | Output file (`.png`, or `.jpg` for smaller files), relative to the spec file |

The headline shrinks itself to fit; if it gets small, the text is too long. Cut words.

## Design rules

- One message per poster. Headline, then one supporting line, then the CTA. Nothing else.
- Choose the photo that shows the actual service. Do not show a service HireAnything does not offer.
- Use the size of the platform. Make variations by changing the template, photo and headline, not by adding more text.
- No fake screenshots of the website or app, no fake reviews or star ratings, no prices unless taken from a live listing that day.

## AI images (Grok Imagine)

For a background no photo covers (a meme scene, a seasonal mood), and only after I agree to the cost:
`mkt imagine image "prompt" --ratio 4:5 --out posters/bg-nye.jpg`, then use it as `photo` in the spec.
Prompt for a background without any text, logos or readable signs (text is added by the poster). Do not generate real people's faces
that look like someone famous, brand logos, or copyrighted characters.
