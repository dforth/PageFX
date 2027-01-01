# PageFX

Fullscreen overlay effects for sites you control: snow, fireworks, confetti,
hearts, halloween, rain, storm. One JavaScript file, no dependencies, no
build step. Include it with a script tag, then trigger effects from your own
page code or let date and key triggers fire on their own.

The page comes out byte-identical. PageFX draws into a single fixed canvas,
removes it when the last effect ends, and takes down its listeners and its
animation loop with it.

## Effects

- `snow`: falling flakes
- `fireworks`: rockets and bursts, with six shell types, three palettes, wind, and a finale
- `confetti`: falling paper
- `hearts`: rising hearts
- `halloween`: bats, ghosts, and jack-o'-lanterns
- `rain`: streaks and splash ripples
- `storm`: rain plus lightning

## Include

```html
<script src="/js/pagefx/PageFX.js"></script>
```

Copy `PageFX.js` to wherever your site serves static assets. It must load
before you call into it. Including it twice is a no-op. Bump the `?v=` query
on the tag when you update the file so caches refresh.

### npm

```
npm install github:dforth/PageFX
```

Then either serve `node_modules/pagefx/PageFX.js` from your static route, or
import the package in bundled code (`import 'pagefx';` sets
`window.PageFX`). Requiring the package outside a browser throws a clear
error; PageFX needs a DOM.

### CDN

No install needed. jsDelivr and unpkg serve the file straight from this
repo:

```html
<script src="https://cdn.jsdelivr.net/gh/dforth/PageFX@v1.3.0/PageFX.js"></script>
```

Pin a version tag.

## Trigger effects

```js
PageFX.snow();
PageFX.fireworks({ duration: 15 });
PageFX.confetti({ intensity: 1.5 }).then(function () {
  // the effect finished; the page is back to normal
});
PageFX.hearts();
PageFX.halloween();
PageFX.rain();
PageFX.storm();
PageFX.play('confetti', { duration: 6 }); // generic form
PageFX.stop(); // end everything immediately
```

- `play(name, options)` returns a promise that resolves when that effect ends.
- `options.duration` is in seconds. Defaults: snow 20, fireworks 12, confetti 8, hearts 15, halloween 20, rain 15, storm 15.
- `options.intensity` scales particle counts. Default 1, clamped to 0.1 to 4.
- Fireworks takes extra options:
  - `shells`: array of burst shapes: `chrysanthemum`, `peony`, `willow`, `ring`, `crackle`, `palm`. Default: all six, picked per launch.
  - `palette`: `mixed` (default), `classic` (golds), or `patriot` (red/white/blue).
  - `wind`: -1 to 1 drift bias; a gentle wander is applied on top either way.
  - `finale`: true ramps launch cadence and burst size over the last 18% of the show.
- Unknown shells or palettes warn and fall back. Unknown effect names warn
  and resolve. PageFX never throws into the host page.
- Repeated calls stack.

## Automatic triggers (opt-in)

Set `window.PageFXConfig` before the script tag. The file ships with empty
config, so nothing fires until you configure it.

```js
window.PageFXConfig = {
  // Fires on configured dates (visitor's local timezone), at most once per
  // repeatHours, in any tab (localStorage timestamp):
  dates: [{ monthDay: '12-25', effect: 'snow' }],
  repeatHours: 1,
  // Fires on keypress. Combos like 'shift+f' are supported. Keys are ignored
  // while the visitor is typing in an input, textarea, select, or
  // contenteditable, and key repeats are ignored:
  keys: [{ key: 's', effect: 'snow' }]
};
```

`repeatHours` defaults to 1 and accepts 0 (every load) through 168. The rate
limit is the only gate: the next page view or refresh after the window has
passed fires the effect, in any tab. Reloads inside the window stay quiet.
Trigger entries also accept an `options` object passed through to `play()`,
like `{ monthDay: '12-31', effect: 'fireworks', options: { finale: true } }`.

## Guarantees

- One fixed canvas, `pointer-events: none`, top z-index. Clicks and hovers
  pass through to the page.
- The DOM is untouched apart from that canvas, which is removed when the last
  effect ends. The canvas, resize listener, and rAF loop are all torn down.
  Fireworks draw their glowing trails into an offscreen buffer that never
  touches the page and dies with the effect.
- One rAF loop, running only while an effect is live. Time does not advance
  in hidden tabs. Device pixel ratio is capped at 2. Particle counts are
  bounded.
- `prefers-reduced-motion: reduce` skips effects.
- No network requests, no fonts, no assets, no globals besides `PageFX`.

## Browser support

Any browser with canvas 2d and `Promise` support. That is every current
desktop and mobile browser. IE 11 is not supported.

## Development

```
npm test
```

The suite runs PageFX in a Node `vm` sandbox with a fake window, document,
localStorage, and rAF, so it needs no browser and no dependencies.

Open `demo/index.html` in a browser to try the effects by hand. The demo page
stands in for a real site: form fields, a high-z-index banner, buttons wired
to the API, and a date trigger demo. Opening the file directly works.

To add an effect, add an entry to the `EFFECTS` block in `PageFX.js`. Each
effect is `{ defaults, create(opts) }`, where `create` returns
`{ update(dt, w, h), draw(ctx, w, h, envelope) }`. Nothing else needs to
change.

## Versioning

Semantic versioning. The version lives in the `PageFX.js` header, in
`PageFX.version`, and in `package.json`; a test fails if `package.json`
drifts from the library. See `CHANGELOG.md`. Sites that include the file
should bump the `?v=` on their script tag when they update it.

## License

MIT. See [LICENSE](LICENSE).

## Origin

PageFX was built for Codehappy (codehappy.com), where the effects run on
every page. This repo is its canonical home.

## AI assistance

PageFX was built with AI assistance. The code was written by AI coding
agents (Qwen4-35B-A3B-oQ6e-mtp running locally via oMLX, driven in the pi
agent harness) from Don Forth's specifications. Don directs the work,
reviews the output, and is responsible for what ships here. The MIT license
applies as usual.
