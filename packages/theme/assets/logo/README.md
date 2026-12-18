# The logo

`LogoTransparent.png` is the mark on transparency and `Logo.jpg` is the same
mark on white. Both came from the site repository, and both are here so that
the icons can be regenerated from this repository alone.

Every icon the applications use is derived from the transparent one:

| File | What it is |
|---|---|
| `apps/desktop/build/icon.png` | the window and taskbar icon, and the file electron-builder packages |
| `apps/desktop/public/favicon.png` | the browser tab, for a browser in light mode |
| `apps/desktop/public/favicon-dark.png` | the same mark in white, for a browser in dark mode |
| `apps/mobile/assets/icon.png` | the phone's launcher icon |

Two things differ from the source. The mark is scaled up to 512, and 1024 for
the launcher, because the source is 122. And the launcher icon is opaque,
because iOS will not accept an icon with an alpha channel — it is the mark on
white rather than on transparency.

A white background is the opposite of what a dark surface needs: it is a white
square with a dark mark on it, which reads on a light background and
disappears on a dark one. So the dark favicon is the mark recoloured white,
keeping the transparency.
