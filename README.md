# amfinder.js

Zero-dependency Node.js scraper to find **Alight Motion preset links** from TikTok and YouTube videos. Pure `fetch` — no Chromium, no API keys, no login.

**Author:** AvarynDev

## What it does

- Fetches video metadata, description, creator bio, and comments (TikTok also scans top comment replies) looking for preset/file links.
- Classifies links by host and file extension (`.xml`, `.zip`, `.json`, Drive, MediaFire, Mega, Dropbox, Pastebin, GitHub, `5mb`/`alight.link`), with a `confident` flag for host + extension matches.
- Deduplicates by canonical URL (Google Drive file IDs are normalized), and keeps a ±120 character snippet around each link.
- Supports TikTok (`tikwm.com/api`) and YouTube (`youtubei/v1/next`, `WEB` client).

## Requirements

Node.js 18+ (uses global `fetch`). No `npm install`.

## Usage

```bash
node amfinder.js "<tiktok-or-youtube-url>" [out.json]
```

Prints JSON to stdout; if `out.json` is given, also writes the result to that file.

Examples:

```bash
node amfinder.js "https://www.tiktok.com/@user/video/7123456789012345678" result.json
node amfinder.js "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
node amfinder.js "dQw4w9WgXcQ"
```

As a module:

```js
const { find, detectPlatform } = require('./amfinder');

const result = await find('https://www.youtube.com/watch?v=...', {
  maxComments: 100,       // default 100
  includeReplies: true,   // default true (TikTok replies)
});
console.log(result.presetLinks);
```

## Output

```json
{
  "author": "AvarynDev",
  "platform": "tiktok",
  "ok": true,
  "found": true,
  "presetLinks": [
    {
      "type": "xml",
      "url": "https://...",
      "source": "comment",
      "detail": "@username",
      "verified": true,
      "snippet": "...text around the link..."
    }
  ],
  "otherLinks": [],
  "context": { "level": "core", "matched": ["alightmotion"] },
  "scanned": { "description": true, "bioChecked": true, "comments": 42, "replies": 3 },
  "videoId": "...",
  "videoUrl": "https://www.tiktok.com/@...",
  "video": {},
  "authorDetail": {}
}
```

`presetLinks` contains confident matches (`verified: true`); uncertain candidates go to `otherLinks`. `context.level` is `core` when Alight Motion terms appear, otherwise `broad`.

## Exports

`AUTHOR`, `find`, `detectPlatform`, `extractCandidates`, `extractLinks`, `classifyLink`, `canonicalKey`, `contextOf`.

## Notes

- Uses unofficial public endpoints (TikWM, YouTube InnerTube); response schemas may change.
- Instagram is not supported because comment fetching requires login.
- Errors are printed as JSON on stderr with a non-zero exit code.
