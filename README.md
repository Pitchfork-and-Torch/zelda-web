# Zelda

Browser SNES player for [zelda.jonbailey.xyz](https://zelda.jonbailey.xyz/).

You choose a cartridge file on your device. The site does not host one. Saves stay in that browser.

Controls: keyboard, a standard controller, and on-screen buttons for mouse and touch. Sword is the X key. The equipped item is the S key. The on-page chart lists the rest.

Emulation is [EmulatorJS](https://emulatorjs.org/) (snes9x core), loaded from their CDN. This repo is the player shell only.

## Use it

Open [https://zelda.jonbailey.xyz/](https://zelda.jonbailey.xyz/) and choose a cartridge you already have. Accepted names end in `.sfc`, `.smc`, `.fig`, `.swc`, `.zip`, or `.7z`.

To run this copy yourself, serve the `public` folder and open the site root in a browser. Do not open `index.html` as a file URL. Paths such as `/player.js` only work from a site root, and the page still loads the emulator from the network.

```powershell
py -3 -m http.server 8080 --directory public
```

Then open `http://127.0.0.1:8080/`.

That simple server ignores `public/_headers` and the not-found page. To preview the site the way it is hosted, with the same response headers, use:

```powershell
npx wrangler pages dev public
```

Do not add cartridge files to this repo.

## Share card and icons

Regenerating the share image, the app icons, and `favicon.ico` needs Python and Pillow:

```powershell
py -3 -m pip install pillow
py -3 scripts\generate_og_card.py
```

## Response headers

`public/_headers` sets the security headers, including the content security policy that lists every host the page may load from: this site, the EmulatorJS CDN, the visit counter, and Cloudflare Web Analytics. If you add a script, style, font, or request from another host, add that host to the policy in the same change, or the browser will block it.

The policy allows `unsafe-eval` because the emulator core needs it to start. Inline scripts stay blocked.

## Version

The version number lives in `public/VERSION`, `public/llms.txt`, and the `?v=` links and structured data in `public/index.html` and `public/404.html`. Change them together so browsers pick up new styles and scripts.

## Deploy

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

License: MIT for this shell. snes9x has its own non-commercial license.
