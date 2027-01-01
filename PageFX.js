/*!
 * PageFX 1.3.0 — fullscreen overlay effects for sites you control.
 *
 * Include once per page:
 *   <script src="/js/pagefx/PageFX.js"></script>
 *
 * Trigger effects from your own page code:
 *   PageFX.snow();
 *   PageFX.fireworks({ duration: 15, palette: 'patriot', finale: true });
 *   PageFX.confetti({ intensity: 1.5 }).then(function () { ... });
 *   PageFX.hearts();
 *   PageFX.halloween();
 *   PageFX.rain();
 *   PageFX.storm();
 *   PageFX.play('confetti', { duration: 6 });
 *   PageFX.stop();
 *
 * Automatic triggers are opt-in. Set window.PageFXConfig before this script
 * tag, or edit the DEFAULTS block below. Trigger entries accept an options
 * object passed through to play():
 *   window.PageFXConfig = {
 *     dates: [{ monthDay: '12-25', effect: 'snow', options: { duration: 30 } }],
 *     keys:  [{ key: 's', effect: 'snow' }]
 *   };
 *
 * Guarantees:
 *   - The overlay is a single fixed canvas with pointer-events: none. The
 *     page is not modified; clicks and hovers pass through to it.
 *   - When the last effect ends (or stop() is called) the canvas and every
 *     listener are removed. The page is byte-identical to before.
 *   - One rAF loop, running only while an effect is live. Time does not
 *     advance in hidden tabs. Device pixel ratio is capped at 2.
 *   - prefers-reduced-motion: effects are skipped.
 *   - Including this script twice is a no-op.
 *   - No network requests, no fonts, no assets, no globals besides PageFX.
 */
(function () {
	'use strict';

	if (window.PageFX) {
		return; // already included; double-include is a no-op
	}

	// ---------------------------------------------------------------- config

	var DEFAULTS = {
		dates: [],        // [{ monthDay: 'MM-DD', effect: 'name' }]
		keys: [],         // [{ key: 's' | 'shift+s', effect: 'name' }]
		repeatHours: 1    // date-trigger rate limit, in any tab
	};

	function mergeConfig(base, override) {
		var out = {};
		var k;
		for (k in base) {
			if (Object.prototype.hasOwnProperty.call(base, k)) {
				out[k] = base[k];
			}
		}
		if (override) {
			for (k in override) {
				if (Object.prototype.hasOwnProperty.call(override, k) &&
						override[k] !== undefined && override[k] !== null) {
					out[k] = override[k];
				}
			}
		}
		return out;
	}

	var config = mergeConfig(DEFAULTS, window.PageFXConfig);

	// --------------------------------------------------------------- helpers

	function rand(min, max) {
		return min + Math.random() * (max - min);
	}

	function pick(list) {
		return list[Math.floor(Math.random() * list.length)];
	}

	function clamp(v, lo, hi) {
		return v < lo ? lo : (v > hi ? hi : v);
	}

	function warn(message) {
		if (window.console && window.console.warn) {
			window.console.warn(message);
		}
	}

	function reducedMotion() {
		try {
			return !!(window.matchMedia &&
				window.matchMedia('(prefers-reduced-motion: reduce)').matches);
		} catch (e) {
			return false;
		}
	}

	// Fireworks glow with additive blending on dark pages; on light pages
	// additive sparks wash out to white, so there they draw with normal
	// compositing and darker colors. Decided once per canvas creation.
	function isDarkPage() {
		try {
			var bg = window.getComputedStyle(document.body).backgroundColor;
			var m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
			if (!m) {
				return false;
			}
			var alpha = m[4] === undefined ? 1 : parseFloat(m[4]);
			if (alpha < 0.5) {
				return false; // transparent body: assume the light default
			}
			var lum = (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255;
			return lum < 0.45;
		} catch (e) {
			return false;
		}
	}

	// Unit heart path, tip down, centered on the origin; s is the size.
	function heartPath(ctx, s) {
		ctx.moveTo(0, s * 0.7);
		ctx.bezierCurveTo(s * 1.0, s * 0.05, s * 0.85, -s * 0.9, 0, -s * 0.35);
		ctx.bezierCurveTo(-s * 0.85, -s * 0.9, -s * 1.0, s * 0.05, 0, s * 0.7);
		ctx.closePath();
	}

	// Ghost sheet centered on the origin: domed top, wavy hem.
	function ghostPath(ctx, s) {
		ctx.beginPath();
		ctx.moveTo(-s * 0.5, s * 0.28);
		ctx.quadraticCurveTo(-s * 0.5, -s * 0.55, 0, -s * 0.55);
		ctx.quadraticCurveTo(s * 0.5, -s * 0.55, s * 0.5, s * 0.28);
		ctx.quadraticCurveTo(s * 0.34, s * 0.5, s * 0.17, s * 0.28);
		ctx.quadraticCurveTo(0, s * 0.5, -s * 0.17, s * 0.28);
		ctx.quadraticCurveTo(-s * 0.34, s * 0.5, -s * 0.5, s * 0.28);
		ctx.closePath();
	}

	// Bat silhouette centered on the origin; flap in [-1, 1] beats the wings.
	function batPath(ctx, span, flap) {
		ctx.beginPath();
		ctx.moveTo(0, -span * 0.1);
		ctx.quadraticCurveTo(span * 0.5, -span * (0.15 + flap * 0.45), span, -span * (0.05 + flap * 0.5));
		ctx.quadraticCurveTo(span * 0.62, span * (0.18 + flap * 0.2), span * 0.5, span * 0.12);
		ctx.quadraticCurveTo(span * 0.35, span * 0.28, span * 0.16, span * 0.1);
		ctx.quadraticCurveTo(0, span * 0.34, -span * 0.16, span * 0.1);
		ctx.quadraticCurveTo(-span * 0.35, span * 0.28, -span * 0.5, span * 0.12);
		ctx.quadraticCurveTo(-span * 0.62, span * (0.18 + flap * 0.2), -span, -span * (0.05 + flap * 0.5));
		ctx.quadraticCurveTo(-span * 0.5, -span * (0.15 + flap * 0.45), 0, -span * 0.1);
		ctx.closePath();
		ctx.moveTo(-span * 0.1, -span * 0.14);
		ctx.lineTo(-span * 0.05, -span * 0.34);
		ctx.lineTo(0, -span * 0.16);
		ctx.moveTo(span * 0.1, -span * 0.14);
		ctx.lineTo(span * 0.05, -span * 0.34);
		ctx.lineTo(0, -span * 0.16);
	}

	function strokeBolt(ctx, pts) {
		ctx.beginPath();
		ctx.moveTo(pts[0].x, pts[0].y);
		for (var i = 1; i < pts.length; i++) {
			ctx.lineTo(pts[i].x, pts[i].y);
		}
		ctx.stroke();
	}

	// ---------------------------------------------------- date trigger state

	var memoryStore = {}; // fallback when localStorage is blocked (private mode)

	function storeGet(key) {
		try {
			return window.localStorage.getItem(key);
		} catch (e) {
			return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null;
		}
	}

	function storeSet(key, value) {
		try {
			window.localStorage.setItem(key, value);
		} catch (e) {
			memoryStore[key] = value;
		}
	}

	function monthDay(date) {
		var m = date.getMonth() + 1;
		var d = date.getDate();
		return (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
	}

	function shownKey(md, effect) {
		return 'pagefx.last.' + md + '.' + effect;
	}

	function repeatMs() {
		var hours = Number(config.repeatHours);
		if (!isFinite(hours) || hours < 0) {
			hours = 1;
		}
		return clamp(hours, 0, 168) * 3600000;
	}

	function lastFireTime(md, effect) {
		var t = parseFloat(storeGet(shownKey(md, effect)));
		// A legacy 'pagefx.shown.*'-era marker or junk reads as no record,
		// so old keys heal into timestamps on the next fire.
		return isFinite(t) ? t : null;
	}

	// The rate-limit stamp is the only gate. It is written synchronously
	// before play(), so a fast double-load inside the window stays quiet, and
	// the first page view past the window fires again, in any tab. There is
	// deliberately no per-tab session flag.
	function checkDates(now) {
		var nowDate = now || new Date();
		var md = monthDay(nowDate);
		var nowMs = nowDate.getTime();
		(config.dates || []).forEach(function (entry) {
			if (!entry || entry.monthDay !== md || !entry.effect) {
				return;
			}
			var last = lastFireTime(md, entry.effect);
			if (last !== null && nowMs - last < repeatMs()) {
				return; // rate limit: at most once per repeatHours
			}
			storeSet(shownKey(md, entry.effect), String(nowMs));
			play(entry.effect, entry.options);
		});
	}

	// ----------------------------------------------------- key trigger state

	function parseKeyCombo(spec) {
		var parts = String(spec).toLowerCase().split('+');
		var key = parts.pop();
		var mods = { shift: false, ctrl: false, alt: false, meta: false };
		parts.forEach(function (part) {
			part = part.trim();
			if (part === 'shift' || part === 'shiftkey') {
				mods.shift = true;
			} else if (part === 'ctrl' || part === 'control') {
				mods.ctrl = true;
			} else if (part === 'alt' || part === 'option' || part === 'altgraph') {
				mods.alt = true;
			} else if (part === 'meta' || part === 'cmd' || part === 'command' || part === 'os') {
				mods.meta = true;
			}
		});
		return { key: key, mods: mods };
	}

	function eventMatchesCombo(ev, combo) {
		return (ev.key || '').toLowerCase() === combo.key &&
			!!ev.shiftKey === combo.mods.shift &&
			!!ev.ctrlKey === combo.mods.ctrl &&
			!!ev.altKey === combo.mods.alt &&
			!!ev.metaKey === combo.mods.meta;
	}

	function isTypingTarget(target) {
		if (!target || target.nodeType !== 1) {
			return false;
		}
		var tag = target.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
			return true;
		}
		if (target.isContentEditable) {
			return true;
		}
		if (target.closest &&
				target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) {
			return true;
		}
		return false;
	}

	var keyCombos = [];

	function onKeyDown(ev) {
		if (ev.repeat || isTypingTarget(ev.target)) {
			return;
		}
		for (var i = 0; i < keyCombos.length; i++) {
			if (eventMatchesCombo(ev, keyCombos[i].combo)) {
				play(keyCombos[i].effect, keyCombos[i].options);
			}
		}
	}

	// ---------------------------------------------------------------- effects
	// Each effect is { defaults: {duration, intensity}, create(opts) ->
	// { update(dt, w, h), draw(ctx, w, h, envelope) } }. Add a new effect by
	// adding an entry here; nothing else needs to change.

	var EFFECTS = {};

	EFFECTS.snow = {
		defaults: { duration: 20, intensity: 1 },
		create: function (opts) {
			var count = Math.min(Math.round(140 * opts.intensity), 400);
			var flakes = [];
			var i;
			for (i = 0; i < count; i++) {
				flakes.push({
					x: Math.random(),            // fraction of width
					y: Math.random(),            // fraction of height
					r: rand(1, 3.2),
					speed: rand(0.03, 0.09),    // fraction of height per second
					sway: rand(8, 26),          // px
					swayFreq: rand(0.4, 1.1),
					phase: rand(0, Math.PI * 2),
					alpha: rand(0.45, 0.95)
				});
			}
			var t = 0;
			return {
				update: function (dt, w, h) {
					t += dt;
					for (var i = 0; i < flakes.length; i++) {
						var f = flakes[i];
						f.y += f.speed * dt * (h / 700 + 0.4);
						if (f.y > 1.02) {
							f.y -= 1.04; // recycle just above the top edge
							f.x = Math.random();
						}
					}
				},
				draw: function (ctx, w, h, envelope) {
					// Soft shadow edge first: white-on-white would vanish on
					// light sites, and the shadow is invisible on dark ones.
					for (var s = 0; s < flakes.length; s++) {
						var fs = flakes[s];
						var sx = fs.x * w + Math.sin(t * fs.swayFreq + fs.phase) * fs.sway;
						ctx.globalAlpha = envelope * 0.16;
						ctx.fillStyle = '#5a6e87';
						ctx.beginPath();
						ctx.arc(sx + 1, fs.y * h + 1.5, fs.r * 1.15, 0, Math.PI * 2);
						ctx.fill();
					}
					ctx.fillStyle = '#ffffff';
					for (var i = 0; i < flakes.length; i++) {
						var f = flakes[i];
						var x = f.x * w + Math.sin(t * f.swayFreq + f.phase) * f.sway;
						ctx.globalAlpha = envelope * f.alpha;
						ctx.beginPath();
						ctx.arc(x, f.y * h, f.r, 0, Math.PI * 2);
						ctx.fill();
					}
				}
			};
		}
	};

	EFFECTS.fireworks = {
		defaults: { duration: 12, intensity: 1 },
		create: function (opts) {
			// ---- option validation. Effects own their extra options;
			// normalizeOptions only polices duration and intensity.
			var SHELL_NAMES = ['chrysanthemum', 'peony', 'willow', 'ring', 'crackle', 'palm'];
			var shells;
			if (typeof opts.shells === 'string') {
				opts.shells = [opts.shells];
			}
			if (Array.isArray(opts.shells) && opts.shells.length) {
				shells = [];
				opts.shells.forEach(function (name) {
					if (SHELL_NAMES.indexOf(name) === -1) {
						warn('PageFX: unknown fireworks shell "' + name + '"; ignored.');
						return;
					}
					if (shells.indexOf(name) === -1) {
						shells.push(name);
					}
				});
				if (!shells.length) {
					shells = SHELL_NAMES.slice();
				}
			} else {
				shells = SHELL_NAMES.slice();
			}

			var PALETTES = {
				// Each entry is a base color; every spark jitters around it.
				mixed: [
					{ h: 45, s: 100, l: 62 },  // gold
					{ h: 205, s: 100, l: 62 }, // blue
					{ h: 340, s: 100, l: 62 }, // pink
					{ h: 120, s: 90, l: 58 },  // green
					{ h: 280, s: 95, l: 62 },  // violet
					{ h: 15, s: 100, l: 60 }   // orange
				],
				classic: [
					{ h: 44, s: 100, l: 60 },
					{ h: 38, s: 95, l: 55 },
					{ h: 50, s: 100, l: 65 }
				],
				patriot: [
					{ h: 355, s: 90, l: 58 }, // red
					{ h: 40, s: 18, l: 90 },  // warm white
					{ h: 215, s: 95, l: 60 }  // blue
				]
			};
			var palette;
			if (opts.palette && PALETTES[opts.palette]) {
				palette = PALETTES[opts.palette];
			} else {
				if (opts.palette !== undefined && opts.palette !== null) {
					warn('PageFX: unknown fireworks palette "' + opts.palette + '"; using "mixed".');
				}
				palette = PALETTES.mixed;
			}

			var windBias = clamp(Number(opts.wind) || 0, -1, 1);
			var finale = !!opts.finale;
			var finaleAt = opts.duration * 0.82;

			// ---- burst shapes. The spherical shells share one generator;
			// ring and palm build their own geometry in explode().
			var SPHERICAL = {
				chrysanthemum: { n: [50, 90], speed: [0.25, 1], life: [1.1, 1.9], grav: 1, r: [1, 2.4] },
				peony: { n: [70, 110], speed: [0.5, 0.9], life: [0.7, 1.15], grav: 0.9, r: [1.2, 2.6] },
				crackle: { n: [50, 80], speed: [0.45, 0.85], life: [0.9, 1.4], grav: 1, r: [1, 2.2], crackle: true },
				willow: { n: [40, 70], speed: [0.2, 0.55], life: [2.2, 3.2], grav: 1.5, r: [1.2, 2.6], gold: true }
			};
			var GOLD = { h: 46, s: 100, l: 62 };

			var rockets = [];
			var sparks = []; // burst sparks and rocket embers share one list
			var flashes = [];
			var t = 0;
			var lastDt = 1 / 60;
			var ch = 0;
			var inFinale = false;
			var windPhase = rand(0, Math.PI * 2);
			var nextLaunch = 0.15;
			var launchEvery = clamp(1.1 / opts.intensity, 0.3, 2);
			var MAX_SPARKS = 800;

			// Two slow sines wander the wind; the option bias rides on top.
			function currentWind() {
				var wander = Math.sin(t * 0.23 + windPhase) * 0.5 +
					Math.sin(t * 0.11 + windPhase * 1.7) * 0.3;
				return clamp(windBias + wander * 0.2, -1, 1);
			}

			// Spark colors are precomputed once per spark: dark pages get the
			// bright variant, light pages a darker one (additive sparks would
			// wash out to white there).
			function sparkColor(base) {
				var l = base.l + rand(-6, 6);
				if (!darkPage) {
					l *= 0.72;
				}
				return 'hsl(' + Math.round(base.h + rand(-10, 10)) + ', ' +
					Math.round(clamp(base.s + rand(-8, 8), 0, 100)) + '%, ' +
					Math.round(clamp(l, 5, 95)) + '%)';
			}

			function pushSpark(x, y, vx, vy, color, r, life, grav, extra) {
				if (sparks.length >= MAX_SPARKS) {
					return;
				}
				var s = {
					x: x, y: y, px: x, py: y,
					vx: vx, vy: vy,
					color: color,
					r: r,
					life: life, life0: life,
					grav: grav
				};
				if (extra) {
					for (var k in extra) {
						if (Object.prototype.hasOwnProperty.call(extra, k)) {
							s[k] = extra[k];
						}
					}
				}
				sparks.push(s);
			}

			function addFlash(x, y, base, scale) {
				if (flashes.length >= 6) {
					return;
				}
				var life = rand(0.12, 0.2);
				flashes.push({
					x: x,
					y: y,
					r: ch * 0.14 * scale * rand(0.9, 1.2),
					life: life,
					life0: life,
					h: base.h
				});
			}

			function explode(x, y, shell, base, scale) {
				addFlash(x, y, base, scale);
				var baseR = ch * 0.33;
				var i, angle, speed;

				if (shell === 'ring') {
					// A circle squashed on one axis, then rotated: reads as a
					// ring seen at an angle.
					var n = Math.round(rand(56, 84) * opts.intensity * scale);
					var tilt = rand(0.3, 0.55);
					var rot = rand(0, Math.PI * 2);
					var cosR = Math.cos(rot);
					var sinR = Math.sin(rot);
					var ringLife = rand(0.9, 1.4);
					for (i = 0; i < n; i++) {
						angle = (i / n) * Math.PI * 2 + rand(-0.05, 0.05);
						var ex = Math.cos(angle);
						var ey = Math.sin(angle) * tilt;
						speed = baseR * scale * rand(0.82, 1);
						pushSpark(x, y,
							(ex * cosR - ey * sinR) * speed,
							(ex * sinR + ey * cosR) * speed,
							sparkColor(base), rand(1, 2.2), ringLife * rand(0.9, 1.1), 0.45);
					}
					return;
				}

				if (shell === 'palm') {
					// A few thick fronds fanning upward, drooping under gravity.
					var arms = Math.round(rand(5, 8));
					var perArm = Math.round(rand(9, 14) * Math.min(opts.intensity, 2));
					for (var a = 0; a < arms; a++) {
						var armAngle = -Math.PI / 2 + rand(-1.15, 1.15);
						var armSpeed = baseR * scale * rand(0.75, 1.05);
						for (i = 0; i < perArm; i++) {
							var spread = rand(-0.13, 0.13);
							var frond = armSpeed * rand(0.55, 1);
							pushSpark(x, y,
								Math.cos(armAngle + spread) * frond,
								Math.sin(armAngle + spread) * frond,
								sparkColor(base), rand(1.6, 3), rand(1.4, 2.2), 1.1);
						}
					}
					return;
				}

				var spec = SPHERICAL[shell] || SPHERICAL.chrysanthemum;
				var count = Math.round(rand(spec.n[0], spec.n[1]) * opts.intensity * scale);
				var colorBase = spec.gold ? GOLD : base;
				var life0 = rand(spec.life[0], spec.life[1]);
				for (i = 0; i < count; i++) {
					angle = (i / count) * Math.PI * 2 + rand(-0.12, 0.12);
					speed = baseR * scale * rand(spec.speed[0], spec.speed[1]);
					pushSpark(x, y,
						Math.cos(angle) * speed,
						Math.sin(angle) * speed,
						sparkColor(colorBase),
						rand(spec.r[0], spec.r[1]),
						life0 * rand(0.85, 1.1),
						spec.grav,
						spec.crackle ? { crackle: true } : null);
				}
			}

			// The trail buffer lives offscreen and dies with the system: the
			// page itself never sees it.
			var trail = null;
			var tctx = null;

			function ensureTrail(w, h) {
				var bw = Math.max(1, Math.round(w * dpr));
				var bh = Math.max(1, Math.round(h * dpr));
				if (!trail) {
					trail = document.createElement('canvas');
					tctx = trail.getContext('2d');
				}
				if (trail.width !== bw || trail.height !== bh) {
					trail.width = bw; // resizing clears the buffer
					trail.height = bh;
				}
				tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			}

			function drawFlash(f) {
				var a = clamp(f.life / f.life0, 0, 1);
				var light = darkPage ? 82 : 68;
				var hue = Math.round(f.h);
				var g = tctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
				g.addColorStop(0, 'hsla(' + hue + ', 100%, ' + light + '%, ' + (0.4 * a).toFixed(3) + ')');
				g.addColorStop(0.55, 'hsla(' + hue + ', 100%, ' + light + '%, ' + (0.12 * a).toFixed(3) + ')');
				g.addColorStop(1, 'hsla(' + hue + ', 100%, ' + light + '%, 0)');
				tctx.fillStyle = g;
				tctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
			}

			function launchRocket(w, h) {
				rockets.push({
					baseX: rand(0.12, 0.88) * w,
					x: 0,
					drift: 0,
					y: h + 8,
					targetY: rand(0.12, 0.45) * h,
					speed: h * rand(0.55, 0.75),
					base: pick(palette),
					shell: pick(shells),
					scale: rand(0.75, 1.25) * (inFinale ? 1.15 : 1),
					wobbleAmp: w * rand(0.004, 0.012),
					wobbleFreq: rand(6, 11),
					wobblePhase: rand(0, Math.PI * 2),
					emberTimer: 0
				});
			}

			return {
				update: function (dt, w, h) {
					t += dt;
					lastDt = dt;
					ch = h;
					var wind = currentWind();
					inFinale = finale && t >= finaleAt;

					nextLaunch -= dt;
					if (nextLaunch <= 0 && rockets.length < (inFinale ? 6 : 3)) {
						nextLaunch = inFinale ? 0.18 : launchEvery * rand(0.7, 1.3);
						launchRocket(w, h);
					}

					var i;
					for (i = rockets.length - 1; i >= 0; i--) {
						var r = rockets[i];
						r.y -= r.speed * dt;
						r.drift += wind * w * 0.04 * dt;
						r.x = r.baseX + r.drift +
							Math.sin(t * r.wobbleFreq + r.wobblePhase) * r.wobbleAmp;
						r.emberTimer -= dt;
						if (r.emberTimer <= 0) {
							r.emberTimer = 0.024;
							pushSpark(r.x + rand(-1.5, 1.5), r.y + rand(2, 8),
								rand(-8, 8), rand(15, 45),
								sparkColor({ h: r.base.h, s: 70, l: 66 }),
								rand(0.6, 1.4), rand(0.18, 0.4), 0.15);
						}
						if (r.y <= r.targetY) {
							explode(r.x, r.y, r.shell, r.base, r.scale);
							rockets.splice(i, 1);
						}
					}

					var gravity = ch * 0.5;
					for (i = sparks.length - 1; i >= 0; i--) {
						var s = sparks[i];
						s.life -= dt;
						if (s.life <= 0) {
							sparks.splice(i, 1);
							continue;
						}
						s.px = s.x;
						s.py = s.y;
						s.vy += gravity * s.grav * dt;
						s.vx += wind * ch * 0.06 * dt;
						var drag = Math.max(0, 1 - 1.6 * dt);
						s.vx *= drag;
						s.vy *= drag;
						s.x += s.vx * dt;
						s.y += s.vy * dt;
					}

					for (i = flashes.length - 1; i >= 0; i--) {
						flashes[i].life -= dt;
						if (flashes[i].life <= 0) {
							flashes.splice(i, 1);
						}
					}
				},
				draw: function (ctx, w, h, envelope) {
					ensureTrail(w, h);
					var i, s;

					// Fade last frame's trails toward transparent. The rate is
					// normalized to 60fps so trails last the same at any
					// refresh rate.
					var fade = 1 - Math.pow(0.9, clamp(lastDt, 0.001, 0.05) * 60);
					tctx.save();
					tctx.globalCompositeOperation = 'destination-out';
					tctx.fillStyle = 'rgba(0, 0, 0, ' + fade.toFixed(4) + ')';
					tctx.fillRect(0, 0, w, h);
					tctx.restore();

					// Stamp this frame's motion: spark segments and burst
					// flashes accumulate into the glow.
					tctx.save();
					tctx.globalCompositeOperation = darkPage ? 'lighter' : 'source-over';
					tctx.lineCap = 'round';
					for (i = 0; i < sparks.length; i++) {
						s = sparks[i];
						tctx.globalAlpha = envelope * clamp(s.life / s.life0, 0, 1) * 0.8;
						tctx.strokeStyle = s.color;
						tctx.lineWidth = s.r;
						tctx.beginPath();
						tctx.moveTo(s.px, s.py);
						tctx.lineTo(s.x, s.y);
						tctx.stroke();
					}
					for (i = 0; i < flashes.length; i++) {
						drawFlash(flashes[i]);
					}
					tctx.restore();

					// Composite the trail buffer over the page.
					ctx.save();
					ctx.globalCompositeOperation = darkPage ? 'lighter' : 'source-over';
					ctx.globalAlpha = envelope;
					ctx.drawImage(trail, 0, 0, w, h);
					ctx.restore();

					// Crisp heads on top: rockets and spark leading edges.
					ctx.save();
					if (darkPage) {
						ctx.globalCompositeOperation = 'lighter';
					}
					ctx.lineCap = 'round';
					for (i = 0; i < rockets.length; i++) {
						var r = rockets[i];
						ctx.globalAlpha = envelope;
						ctx.strokeStyle = 'hsl(' + Math.round(r.base.h) + ', 100%, ' +
							(darkPage ? 75 : 55) + '%)';
						ctx.lineWidth = 2;
						ctx.beginPath();
						ctx.moveTo(r.x, r.y + 14);
						ctx.lineTo(r.x, r.y);
						ctx.stroke();
					}
					ctx.lineWidth = 2;
					var flicker = Math.floor(t * 30);
					for (i = 0; i < sparks.length; i++) {
						s = sparks[i];
						var alpha = envelope * clamp(s.life / s.life0, 0, 1);
						var color = s.color;
						if (s.crackle && s.life < s.life0 * 0.4 && ((flicker + i) & 1)) {
							color = '#ffffff'; // end-of-life crackle flicker
							alpha = Math.min(1, alpha * 1.6);
						}
						ctx.globalAlpha = alpha;
						ctx.strokeStyle = color;
						ctx.beginPath();
						ctx.moveTo(s.x - s.vx * 0.02, s.y - s.vy * 0.02);
						ctx.lineTo(s.x, s.y);
						ctx.stroke();
					}
					ctx.restore();
				},
				destroy: function () {
					trail = null;
					tctx = null;
				}
			};
		}
	};

	EFFECTS.confetti = {
		defaults: { duration: 8, intensity: 1 },
		create: function (opts) {
			var count = Math.min(Math.round(150 * opts.intensity), 500);
			var palette = ['#e63946', '#f4a261', '#ffd166', '#06d6a0', '#118ab2', '#9b5de5', '#f15bb5', '#ffffff'];
			var pieces = [];
			var i;
			for (i = 0; i < count; i++) {
				pieces.push({
					x: Math.random(),          // fraction of width
					y: rand(-1.1, -0.02),      // stagger above the viewport
					vy: rand(0.12, 0.3),       // fraction of height per second
					w: rand(5, 10),
					h: rand(3, 6),
					color: pick(palette),
					rot: rand(0, Math.PI * 2),
					vrot: rand(-4, 4),
					sway: rand(10, 34),
					swayFreq: rand(0.6, 1.4),
					phase: rand(0, Math.PI * 2)
				});
			}
			var t = 0;
			return {
				update: function (dt, w, h) {
					t += dt;
					for (var i = 0; i < pieces.length; i++) {
						var p = pieces[i];
						p.y += p.vy * dt * (h / 700 + 0.3);
						p.rot += p.vrot * dt;
						if (p.y > 1.1) {
							p.y = -1.1; // recycle so the whole duration keeps falling
							p.x = Math.random();
						}
					}
				},
				draw: function (ctx, w, h, envelope) {
					for (var i = 0; i < pieces.length; i++) {
						var p = pieces[i];
						var x = p.x * w + Math.sin(t * p.swayFreq + p.phase) * p.sway;
						ctx.save();
						ctx.translate(x, p.y * h);
						ctx.rotate(p.rot);
						ctx.globalAlpha = envelope;
						ctx.fillStyle = p.color;
						ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
						ctx.restore();
					}
				}
			};
		}
	};

	EFFECTS.hearts = {
		defaults: { duration: 15, intensity: 1 },
		create: function (opts) {
			var count = Math.min(Math.round(60 * opts.intensity), 180);
			var LIGHT_PALETTE = ['#c9184a', '#a4133c', '#ff477e', '#b5179e', '#800f2f'];
			var DARK_PALETTE = ['#ff5d8f', '#ff8fa3', '#e63946', '#ffffff', '#c9184a', '#ffb3c6'];
			var hearts = [];
			var i;
			for (i = 0; i < count; i++) {
				hearts.push({
					x: Math.random(),
					y: rand(1.05, 1.6),
					r: rand(6, 16),
					speed: rand(0.05, 0.12),
					sway: rand(10, 30),
					swayFreq: rand(0.5, 1.2),
					phase: rand(0, Math.PI * 2),
					tilt: rand(-0.35, 0.35),
					alpha: rand(0.55, 0.95),
					color: null // primed on first update, once darkPage is real
				});
			}
			var t = 0;
			var primed = false;
			return {
				update: function (dt, w, h) {
					t += dt;
					if (!primed) {
						primed = true;
						var palette = darkPage ? DARK_PALETTE : LIGHT_PALETTE;
						for (var pi = 0; pi < hearts.length; pi++) {
							hearts[pi].color = pick(palette);
						}
					}
					for (var j = 0; j < hearts.length; j++) {
						var p = hearts[j];
						p.y -= p.speed * dt * (h / 700 + 0.4);
						if (p.y < -0.12) {
							p.y = rand(1.05, 1.3);
							p.x = Math.random();
						}
					}
				},
				draw: function (ctx, w, h, envelope) {
					for (var i = 0; i < hearts.length; i++) {
						var p = hearts[i];
						var a = envelope * p.alpha;
						if (p.y < 0.18) {
							a *= clamp(p.y / 0.18, 0, 1); // fade out at the top
						}
						if (a <= 0.01) {
							continue;
						}
						var sway = Math.sin(t * p.swayFreq + p.phase);
						ctx.save();
						ctx.translate(p.x * w + sway * p.sway, p.y * h);
						ctx.rotate(p.tilt + sway * 0.12);
						ctx.globalAlpha = a;
						ctx.fillStyle = p.color;
						ctx.beginPath();
						heartPath(ctx, p.r);
						ctx.fill();
						ctx.restore();
					}
				}
			};
		}
	};

	EFFECTS.halloween = {
		defaults: { duration: 20, intensity: 1 },
		create: function (opts) {
			// Bats cross the sky, ghosts drift and bob, and jack-o'-lanterns
			// flicker along the bottom edge.
			var bats = [];
			var ghosts = [];
			var pumpkins = [];
			var i;
			var batCount = Math.min(Math.round(5 * opts.intensity), 10);
			var ghostCount = Math.min(Math.round(2 * opts.intensity) + 1, 5);
			var pumpkinCount = Math.min(Math.round(3 * opts.intensity) + 1, 7);
			for (i = 0; i < batCount; i++) {
				bats.push({
					dir: Math.random() < 0.5 ? 1 : -1,
					x: Math.random(),
					y: rand(0.08, 0.55),
					speed: rand(0.06, 0.16),
					span: rand(14, 30),
					flapFreq: rand(7, 11),
					phase: rand(0, Math.PI * 2),
					bobFreq: rand(1.5, 3),
					bobAmp: rand(4, 12)
				});
			}
			for (i = 0; i < ghostCount; i++) {
				ghosts.push({
					dir: Math.random() < 0.5 ? 1 : -1,
					x: Math.random(),
					y: rand(0.25, 0.7),
					speed: rand(0.02, 0.05),
					size: rand(24, 46),
					bobFreq: rand(0.8, 1.6),
					phase: rand(0, Math.PI * 2),
					alpha: rand(0.75, 0.95)
				});
			}
			for (i = 0; i < pumpkinCount; i++) {
				pumpkins.push({
					x: (i + 0.5) / pumpkinCount + rand(-0.04, 0.04),
					size: rand(18, 30),
					flickerPhase: rand(0, 100),
					flickerFreq: rand(6, 9)
				});
			}
			var t = 0;
			return {
				update: function (dt, w, h) {
					t += dt;
					var i, p;
					for (i = 0; i < bats.length; i++) {
						p = bats[i];
						p.x += p.dir * p.speed * dt;
						if (p.dir > 0 && p.x > 1.15) { p.x = -0.15; }
						if (p.dir < 0 && p.x < -0.15) { p.x = 1.15; }
					}
					for (i = 0; i < ghosts.length; i++) {
						p = ghosts[i];
						p.x += p.dir * p.speed * dt;
						if (p.dir > 0 && p.x > 1.15) { p.x = -0.15; }
						if (p.dir < 0 && p.x < -0.15) { p.x = 1.15; }
					}
				},
				draw: function (ctx, w, h, envelope) {
					var i;
					// pumpkins first: they anchor the bottom edge
					for (i = 0; i < pumpkins.length; i++) {
						var pk = pumpkins[i];
						var s = pk.size;
						var flick = 0.72 + 0.28 * Math.sin(t * pk.flickerFreq + pk.flickerPhase) *
							(0.8 + 0.2 * Math.sin(t * pk.flickerFreq * 2.7 + pk.flickerPhase * 1.3));
						if (Math.sin(t * 0.7 + pk.flickerPhase * 3) > 0.965) {
							flick *= 0.45; // occasional gutter
						}
						ctx.save();
						ctx.translate(pk.x * w, h - s * 0.42);
						if (darkPage) {
							ctx.globalCompositeOperation = 'lighter';
							var halo = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 1.7);
							halo.addColorStop(0, 'rgba(255, 170, 60, ' + (0.22 * flick).toFixed(3) + ')');
							halo.addColorStop(1, 'rgba(255, 170, 60, 0)');
							ctx.fillStyle = halo;
							ctx.fillRect(-s * 1.7, -s * 1.7, s * 3.4, s * 3.4);
							ctx.globalCompositeOperation = 'source-over';
						}
						ctx.globalAlpha = envelope;
						ctx.fillStyle = darkPage ? '#c96a1f' : '#d97718';
						ctx.beginPath();
						ctx.ellipse(0, 0, s * 0.62, s * 0.5, 0, 0, Math.PI * 2);
						ctx.fill();
						ctx.beginPath();
						ctx.ellipse(-s * 0.3, 0, s * 0.34, s * 0.46, 0, 0, Math.PI * 2);
						ctx.fill();
						ctx.beginPath();
						ctx.ellipse(s * 0.3, 0, s * 0.34, s * 0.46, 0, 0, Math.PI * 2);
						ctx.fill();
						ctx.fillStyle = '#5a4632';
						ctx.fillRect(-s * 0.06, -s * 0.66, s * 0.12, s * 0.2);
						ctx.fillStyle = darkPage
							? 'rgba(255, 214, 90, ' + (0.55 + 0.45 * flick).toFixed(3) + ')'
							: '#4a2506';
						ctx.beginPath();
						ctx.moveTo(-s * 0.28, -s * 0.26);
						ctx.lineTo(-s * 0.08, -s * 0.26);
						ctx.lineTo(-s * 0.18, -s * 0.06);
						ctx.closePath();
						ctx.moveTo(s * 0.28, -s * 0.26);
						ctx.lineTo(s * 0.08, -s * 0.26);
						ctx.lineTo(s * 0.18, -s * 0.06);
						ctx.closePath();
						ctx.moveTo(-s * 0.3, s * 0.14);
						ctx.lineTo(-s * 0.15, s * 0.28);
						ctx.lineTo(0, s * 0.14);
						ctx.lineTo(s * 0.15, s * 0.28);
						ctx.lineTo(s * 0.3, s * 0.14);
						ctx.lineTo(s * 0.3, s * 0.22);
						ctx.lineTo(s * 0.15, s * 0.36);
						ctx.lineTo(0, s * 0.22);
						ctx.lineTo(-s * 0.15, s * 0.36);
						ctx.lineTo(-s * 0.3, s * 0.22);
						ctx.closePath();
						ctx.fill();
						ctx.restore();
					}
					// ghosts
					for (i = 0; i < ghosts.length; i++) {
						var gh = ghosts[i];
						var gs = gh.size;
						var gy = gh.y * h + Math.sin(t * gh.bobFreq + gh.phase) * gs * 0.12;
						ctx.save();
						ctx.translate(gh.x * w, gy);
						if (!darkPage) {
							// shadow edge so white ghosts read on light pages
							ctx.save();
							ctx.translate(1.5, 2);
							ctx.fillStyle = 'rgba(90, 100, 120, 0.25)';
							ghostPath(ctx, gs);
							ctx.fill();
							ctx.restore();
						}
						ctx.globalAlpha = envelope * gh.alpha;
						ctx.fillStyle = '#f6f3ec';
						ghostPath(ctx, gs);
						ctx.fill();
						// One beginPath per part: ellipse() without a moveTo
						// connects to the previous subpath, and fill() fuses
						// the face into a blob.
						ctx.fillStyle = '#2b2b33';
						ctx.beginPath();
						ctx.ellipse(-gs * 0.16, -gs * 0.12, gs * 0.075, gs * 0.105, 0, 0, Math.PI * 2);
						ctx.fill();
						ctx.beginPath();
						ctx.ellipse(gs * 0.16, -gs * 0.12, gs * 0.075, gs * 0.105, 0, 0, Math.PI * 2);
						ctx.fill();
						ctx.beginPath();
						ctx.ellipse(0, gs * 0.1, gs * 0.065, gs * 0.085, 0, 0, Math.PI * 2);
						ctx.fill();
						ctx.restore();
					}
					// bats last, on top of everything
					for (i = 0; i < bats.length; i++) {
						var b = bats[i];
						ctx.save();
						ctx.translate(b.x * w, b.y * h + Math.sin(t * b.bobFreq + b.phase) * b.bobAmp);
						if (b.dir < 0) {
							ctx.scale(-1, 1);
						}
						if (darkPage) {
							// faint moon-glow so the silhouette reads at night
							ctx.globalCompositeOperation = 'lighter';
							var glow = ctx.createRadialGradient(0, 0, 0, 0, 0, b.span * 2.4);
							glow.addColorStop(0, 'rgba(255, 140, 40, 0.14)');
							glow.addColorStop(1, 'rgba(255, 140, 40, 0)');
							ctx.fillStyle = glow;
							ctx.fillRect(-b.span * 2.4, -b.span * 2.4, b.span * 4.8, b.span * 4.8);
							ctx.globalCompositeOperation = 'source-over';
						}
						ctx.globalAlpha = envelope;
						ctx.fillStyle = darkPage ? '#17141f' : '#201d26';
						batPath(ctx, b.span, Math.sin(t * b.flapFreq + b.phase));
						ctx.fill();
						ctx.restore();
					}
				}
			};
		}
	};

	// rain and storm share one builder; storm turns on lightning.
	function createRain(opts, withLightning) {
		var count = Math.min(Math.round(220 * opts.intensity), 600);
		var drops = [];
		var ripples = [];
		var i;
		for (i = 0; i < count; i++) {
			drops.push({
				x: Math.random(),
				y: Math.random(),
				speed: rand(1.1, 2.0),    // fraction of height per second
				lean: rand(-0.12, 0.12),  // fraction of width per second
				len: rand(0.025, 0.05),   // fraction of height
				alpha: rand(0.22, 0.5),
				width: rand(1, 1.8)
			});
		}
		var streakRgb = '';
		var rippleRgb = '';
		var primed = false;
		var bolt = null;
		var nextBolt = rand(1.2, 3.5);

		function makeBolt(w, h) {
			var pts = [{ x: rand(0.15, 0.85) * w, y: 0 }];
			var x = pts[0].x;
			var y = 0;
			var endY = rand(0.35, 0.7) * h;
			while (y < endY) {
				y = Math.min(y + rand(0.03, 0.07) * h, endY);
				x += rand(-0.045, 0.045) * w;
				pts.push({ x: x, y: y });
			}
			var branches = [];
			var n = Math.round(rand(1, 3));
			for (var b = 0; b < n; b++) {
				var from = pts[Math.round(rand(0.2, 0.7) * (pts.length - 1))];
				var bpts = [{ x: from.x, y: from.y }];
				var bx = from.x;
				var by = from.y;
				var blen = from.y + rand(0.08, 0.18) * h;
				var dir = Math.random() < 0.5 ? -1 : 1;
				while (by < blen) {
					by = Math.min(by + rand(0.02, 0.05) * h, blen);
					bx += dir * rand(0.01, 0.05) * w;
					bpts.push({ x: bx, y: by });
				}
				branches.push(bpts);
			}
			var life = rand(0.18, 0.3);
			return { pts: pts, branches: branches, life: life, life0: life };
		}

		return {
			update: function (dt, w, h) {
				if (!primed) {
					primed = true;
					streakRgb = darkPage ? '160, 190, 230' : '70, 90, 120';
					rippleRgb = darkPage ? '190, 215, 245' : '60, 80, 110';
				}
				for (var j = 0; j < drops.length; j++) {
					var d = drops[j];
					d.y += d.speed * dt;
					d.x += d.lean * dt;
					if (d.y > 1.02) {
						d.y = rand(-0.1, -0.02);
						d.x = Math.random();
						if (ripples.length < 90) {
							ripples.push({
								x: d.x * w,
								y: h - rand(0, h * 0.03),
								r: 1,
								life: 0.35,
								life0: 0.35
							});
						}
					}
				}
				for (var k = ripples.length - 1; k >= 0; k--) {
					var rp = ripples[k];
					rp.life -= dt;
					rp.r += 70 * dt;
					if (rp.life <= 0) {
						ripples.splice(k, 1);
					}
				}
				if (withLightning) {
					if (bolt) {
						bolt.life -= dt;
						if (bolt.life <= 0) {
							bolt = null;
						}
					} else {
						nextBolt -= dt;
						if (nextBolt <= 0) {
							bolt = makeBolt(w, h);
							nextBolt = rand(2.5, 6);
						}
					}
				}
			},
			draw: function (ctx, w, h, envelope) {
				var i;
				ctx.save();
				ctx.strokeStyle = 'rgba(' + streakRgb + ', 1)';
				ctx.lineCap = 'round';
				for (i = 0; i < drops.length; i++) {
					var d = drops[i];
					var px = d.x * w;
					var py = d.y * h;
					ctx.globalAlpha = envelope * d.alpha;
					ctx.lineWidth = d.width;
					ctx.beginPath();
					ctx.moveTo(px - d.lean * w * 0.05, py - d.len * h);
					ctx.lineTo(px, py);
					ctx.stroke();
				}
				ctx.strokeStyle = 'rgba(' + rippleRgb + ', 1)';
				ctx.lineWidth = 1.2;
				for (i = 0; i < ripples.length; i++) {
					var rp = ripples[i];
					ctx.globalAlpha = envelope * clamp(rp.life / rp.life0, 0, 1) * 0.6;
					ctx.beginPath();
					ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.35, 0, 0, Math.PI * 2);
					ctx.stroke();
				}
				ctx.restore();

				if (bolt) {
					var age = bolt.life0 - bolt.life;
					var a = clamp(bolt.life / bolt.life0, 0, 1);
					var flick = (Math.floor(age * 30) & 1) ? 0.45 : 1;
					var alpha = a * flick;
					ctx.save();
					ctx.globalCompositeOperation = darkPage ? 'lighter' : 'source-over';
					var veil = a * clamp(1 - age / (bolt.life0 * 0.6), 0, 1) * 0.28;
					if (veil > 0.004) {
						ctx.fillStyle = darkPage
							? 'rgba(190, 210, 255, ' + veil.toFixed(3) + ')'
							: 'rgba(150, 170, 220, ' + (veil * 0.8).toFixed(3) + ')';
						ctx.fillRect(0, 0, w, h);
					}
					ctx.lineJoin = 'round';
					ctx.lineCap = 'round';
					ctx.strokeStyle = darkPage ? 'rgba(150, 190, 255, 1)' : 'rgba(120, 140, 255, 1)';
					ctx.globalAlpha = alpha * 0.35;
					ctx.lineWidth = 6;
					strokeBolt(ctx, bolt.pts);
					for (var bi = 0; bi < bolt.branches.length; bi++) {
						strokeBolt(ctx, bolt.branches[bi]);
					}
					ctx.globalAlpha = alpha;
					ctx.strokeStyle = darkPage ? '#ffffff' : '#2b3a67';
					ctx.lineWidth = 2;
					strokeBolt(ctx, bolt.pts);
					ctx.lineWidth = 1.2;
					for (var bj = 0; bj < bolt.branches.length; bj++) {
						strokeBolt(ctx, bolt.branches[bj]);
					}
					ctx.restore();
				}
			}
		};
	}

	EFFECTS.rain = {
		defaults: { duration: 15, intensity: 1 },
		create: function (opts) {
			return createRain(opts, false);
		}
	};

	EFFECTS.storm = {
		defaults: { duration: 15, intensity: 1 },
		create: function (opts) {
			return createRain(opts, true);
		}
	};

	// ------------------------------------------------------------ draw engine

	var canvas = null;
	var ctx = null;
	var systems = [];
	var rafId = null;
	var lastTs = 0;
	var dpr = 1;
	var resizeHandler = null;
	var darkPage = false;

	function normalizeOptions(options, defaults) {
		var duration = Number(options.duration);
		var intensity = Number(options.intensity);
		if (!isFinite(duration) || duration <= 0) {
			duration = defaults.duration;
		}
		if (!isFinite(intensity) || intensity <= 0) {
			intensity = defaults.intensity;
		}
		var out = {
			duration: clamp(duration, 0.5, 300),
			intensity: clamp(intensity, 0.1, 4)
		};
		// Effect-specific options (fireworks' shells, palette, ...) pass
		// through untouched; each effect validates its own.
		for (var k in options) {
			if (Object.prototype.hasOwnProperty.call(options, k) &&
					k !== 'duration' && k !== 'intensity' &&
					options[k] !== undefined && options[k] !== null) {
				out[k] = options[k];
			}
		}
		return out;
	}

	function envelope(elapsed, duration) {
		var fadeIn = 0.6;
		var fadeOut = Math.min(1.5, duration * 0.25);
		var a = 1;
		if (elapsed < fadeIn) {
			a = elapsed / fadeIn;
		}
		var remaining = duration - elapsed;
		if (remaining < fadeOut) {
			a = Math.min(a, remaining / fadeOut);
		}
		return clamp(a, 0, 1);
	}

	function resizeCanvas() {
		var w = window.innerWidth || 1;
		var h = window.innerHeight || 1;
		canvas.style.width = w + 'px';
		canvas.style.height = h + 'px';
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
		if (ctx) {
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		}
	}

	function ensureCanvas() {
		if (canvas) {
			return;
		}
		canvas = document.createElement('canvas');
		canvas.setAttribute('aria-hidden', 'true');
		var s = canvas.style;
		s.position = 'fixed';
		s.left = '0';
		s.top = '0';
		s.margin = '0';
		s.padding = '0';
		s.border = '0';
		s.pointerEvents = 'none';
		s.zIndex = '2147483647';
		(canvas.parentNode || document.body || document.documentElement).appendChild(canvas);
		ctx = canvas.getContext('2d');
		darkPage = isDarkPage();
		dpr = clamp(window.devicePixelRatio || 1, 0.5, 2);
		resizeCanvas();
		resizeHandler = function () {
			if (canvas) {
				resizeCanvas();
			}
		};
		window.addEventListener('resize', resizeHandler);
	}

	function teardown() {
		if (rafId !== null) {
			window.cancelAnimationFrame(rafId);
			rafId = null;
		}
		if (resizeHandler) {
			window.removeEventListener('resize', resizeHandler);
			resizeHandler = null;
		}
		if (canvas && canvas.parentNode) {
			canvas.parentNode.removeChild(canvas);
		}
		canvas = null;
		ctx = null;
		lastTs = 0;
	}

	function frame(ts) {
		rafId = null;
		var dt = lastTs ? (ts - lastTs) / 1000 : 0;
		if (dt > 0.05) {
			dt = 0.05; // hidden tab or long frame: do not jump the simulation
		}
		lastTs = ts;
		var w = window.innerWidth || 1;
		var h = window.innerHeight || 1;
		ctx.clearRect(0, 0, w, h);
		var running = [];
		for (var i = 0; i < systems.length; i++) {
			var sys = systems[i];
			sys.elapsed += dt;
			if (sys.elapsed >= sys.duration || sys.stopped) {
				if (sys.destroy) {
					try {
						sys.destroy();
					} catch (e) {
						warn('PageFX: effect "' + sys.name + '" cleanup failed.');
					}
				}
				sys.resolve();
				continue;
			}
			sys.update(dt, w, h);
			ctx.save();
			sys.draw(ctx, w, h, envelope(sys.elapsed, sys.duration));
			ctx.restore();
			running.push(sys);
		}
		systems = running;
		if (systems.length > 0) {
			rafId = window.requestAnimationFrame(frame);
		} else {
			teardown();
		}
	}

	function ensureLoop() {
		if (rafId === null) {
			lastTs = 0;
			rafId = window.requestAnimationFrame(frame);
		}
	}

	function play(name, options) {
		var factory = EFFECTS[name];
		return new Promise(function (resolve) {
			if (!factory) {
				warn('PageFX: unknown effect "' + name + '"; ignored.');
				resolve();
				return;
			}
			if (reducedMotion()) {
				resolve();
				return;
			}
			var opts = normalizeOptions(options || {}, factory.defaults);
			var sys;
			try {
				sys = factory.create(opts);
			} catch (e) {
				warn('PageFX: effect "' + name + '" failed to start; skipped.');
				resolve();
				return;
			}
			sys.elapsed = 0;
			sys.duration = opts.duration;
			sys.stopped = false;
			sys.resolve = resolve;
			sys.name = name;
			sys.options = opts;
			systems.push(sys);
			ensureCanvas();
			ensureLoop();
		});
	}

	function stop() {
		for (var i = 0; i < systems.length; i++) {
			systems[i].stopped = true;
		}
		// The frame loop resolves stopped systems and tears down on the next
		// frame. Defensive path in case the loop is not running:
		if (rafId === null && systems.length > 0) {
			var pending = systems.slice();
			systems = [];
			teardown();
			pending.forEach(function (sys) {
				if (sys.destroy) {
					try {
						sys.destroy();
					} catch (e) {
						// already torn down; nothing to clean
					}
				}
				sys.resolve();
			});
		}
	}

	function shorthand(name) {
		return function (options) {
			return play(name, options);
		};
	}

	// ------------------------------------------------------------------- init

	function init() {
		(config.keys || []).forEach(function (entry) {
			if (entry && entry.key && entry.effect && EFFECTS[entry.effect]) {
				keyCombos.push({
					combo: parseKeyCombo(entry.key),
					effect: entry.effect,
					options: entry.options
				});
			}
		});
		if (keyCombos.length > 0) {
			window.addEventListener('keydown', onKeyDown);
		}
		if (document.readyState === 'loading') {
			document.addEventListener('DOMContentLoaded', function () {
				checkDates();
			}, { once: true });
		} else {
			checkDates();
		}
	}

	init();

	window.PageFX = {
		version: '1.3.0',
		play: play,
		stop: stop,
		snow: shorthand('snow'),
		fireworks: shorthand('fireworks'),
		confetti: shorthand('confetti'),
		hearts: shorthand('hearts'),
		halloween: shorthand('halloween'),
		rain: shorthand('rain'),
		storm: shorthand('storm'),
		// Test hooks. Not part of the API for pages.
		_internals: {
			monthDay: monthDay,
			shownKey: shownKey,
			repeatMs: repeatMs,
			mergeConfig: mergeConfig,
			parseKeyCombo: parseKeyCombo,
			eventMatchesCombo: eventMatchesCombo,
			isTypingTarget: isTypingTarget,
			checkDates: checkDates,
			getConfig: function () {
				return config;
			},
			getSystems: function () {
				return systems;
			},
			getCanvas: function () {
				return canvas;
			},
			EFFECTS: EFFECTS
		}
	};
}());