# Twemoji font

`twemoji.woff2` is bundled with the app so country flag Emoji render on Windows
without downloading a font during development or relying on system flag support.

- Font: Twemoji 17.0.3, COLRv0, converted to WOFF2 by Sav22999/emoji.
- Source: https://github.com/Sav22999/emoji/tree/master/font
- Artwork: https://github.com/jdecked/twemoji
- Graphics copyright: Twitter, Inc. and other contributors.
- License: Creative Commons Attribution 4.0 International. See
  [twemoji-LICENSE.txt](./twemoji-LICENSE.txt).

The bundled file is subsetted from upstream using `fontTools.subset` to keep only regional indicator / flag glyphs (`U+1F1E6-1F1FF`, `U+1F3F4`, `U+200D`, `U+2620`, `U+FE0F`, `U+E0061-E007F`) with COLR/CPAL/GSUB tables intact, shrinking font size from 624.7 KB to ~105.6 KB.
