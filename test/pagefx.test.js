// PageFX tests — the overlay contract: triggers fire effects, effects end,
// and the page comes back byte-identical. PageFX is a classic browser script,
// so it runs in a vm sandbox with a fake window/document/localStorage/rAF and
// a no-op 2d context proxy. No dependencies; run with `npm test`.
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var scriptPath = path.join(__dirname, '..', 'PageFX.js');
var source = fs.readFileSync(scriptPath, 'utf8');

// ------------------------------------------------------------------ sandbox

function makeCtxStub() {
	// Every canvas method is a no-op; every property assignment is accepted.
	// Gradient factories return a stub with addColorStop so effects that
	// build gradients (fireworks flashes) run without crashing.
	var gradientStub = { addColorStop: function () {} };
	return new Proxy({}, {
		get: function (target, prop) {
			if (prop in target) {
				return target[prop];
			}
			if (prop === 'createRadialGradient' || prop === 'createLinearGradient' ||
					prop === 'createPattern') {
				return function () {
					return gradientStub;
				};
			}
			return function () {};
		},
		set: function (target, prop, value) {
			target[prop] = value;
			return true;
		}
	});
}

function makeSandbox(opts) {
	opts = opts || {};
	var rafQueue = [];
	var rafIdCounter = 1;
	var now = 0;
	var warnings = [];
	var windowListeners = {};
	var docListeners = {};
	var appendedNodes = [];

	function makeCanvas() {
		return {
			nodeType: 1,
			tagName: 'CANVAS',
			style: {},
			attrs: {},
			width: 0,
			height: 0,
			parentNode: null,
			setAttribute: function (k, v) {
				this.attrs[k] = v;
			},
			getContext: function () {
				return makeCtxStub();
			}
		};
	}

	var body = {
		nodeType: 1,
		tagName: 'BODY',
		children: [],
		appendChild: function (node) {
			node.parentNode = this;
			this.children.push(node);
			appendedNodes.push(node);
		},
		removeChild: function (node) {
			var i = this.children.indexOf(node);
			if (i !== -1) {
				this.children.splice(i, 1);
			}
			node.parentNode = null;
		}
	};

	var store = opts.storage || {};
	var localStorageStub;
	if (opts.storageThrows) {
		localStorageStub = {
			getItem: function () { throw new Error('storage blocked'); },
			setItem: function () { throw new Error('storage blocked'); },
			removeItem: function () { throw new Error('storage blocked'); }
		};
	} else {
		localStorageStub = {
			getItem: function (k) {
				return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null;
			},
			setItem: function (k, v) {
				store[k] = String(v);
			},
			removeItem: function (k) {
				delete store[k];
			}
		};
	}

	var sessionStore = opts.sessionStorage || {};
	var sessionStorageStub;
	if (opts.sessionStorageThrows) {
		sessionStorageStub = {
			getItem: function () { throw new Error('storage blocked'); },
			setItem: function () { throw new Error('storage blocked'); },
			removeItem: function () { throw new Error('storage blocked'); }
		};
	} else {
		sessionStorageStub = {
			getItem: function (k) {
				return Object.prototype.hasOwnProperty.call(sessionStore, k) ? sessionStore[k] : null;
			},
			setItem: function (k, v) {
				sessionStore[k] = String(v);
			},
			removeItem: function (k) {
				delete sessionStore[k];
			}
		};
	}

	var documentStub = {
		readyState: opts.readyState || 'complete',
		body: body,
		documentElement: { nodeType: 1, tagName: 'HTML' },
		addEventListener: function (type, fn) {
			if (!docListeners[type]) {
				docListeners[type] = [];
			}
			docListeners[type].push(fn);
		},
		removeEventListener: function () {},
		createElement: function (tag) {
			return tag === 'canvas' ? makeCanvas() : { style: {}, setAttribute: function () {} };
		}
	};

	function pump(dtMs) {
		now += dtMs;
		var queue = rafQueue;
		rafQueue = [];
		queue.forEach(function (fn) {
			fn(now);
		});
	}

	function pumpSeconds(seconds) {
		var frames = Math.ceil(seconds / 0.05);
		for (var i = 0; i < frames; i++) {
			pump(50);
		}
	}

	var sandbox = {
		console: {
			log: function () {},
			warn: function (m) {
				warnings.push(String(m));
			}
		},
		document: documentStub,
		localStorage: localStorageStub,
		sessionStorage: sessionStorageStub,
		Math: Math,
		Date: opts.Date || Date,
		Promise: Promise,
		Number: Number,
		Object: Object,
		String: String,
		isFinite: isFinite,
		devicePixelRatio: opts.devicePixelRatio || 2,
		innerWidth: opts.innerWidth || 1280,
		innerHeight: opts.innerHeight || 800,
		matchMedia: function (query) {
			return {
				matches: !!(opts.reducedMotion && String(query).indexOf('prefers-reduced-motion') !== -1)
			};
		},
		addEventListener: function (type, fn) {
			if (!windowListeners[type]) {
				windowListeners[type] = [];
			}
			windowListeners[type].push(fn);
		},
		removeEventListener: function (type, fn) {
			if (!windowListeners[type]) {
				return;
			}
			windowListeners[type] = windowListeners[type].filter(function (f) {
				return f !== fn;
			});
		},
		requestAnimationFrame: function (fn) {
			rafQueue.push(fn);
			return rafIdCounter++;
		},
		cancelAnimationFrame: function () {
			rafQueue.length = 0;
		},
		__warnings: warnings,
		__body: body,
		__appended: appendedNodes,
		__store: store,
		__sessionStore: sessionStore,
		__windowListeners: windowListeners,
		__dispatchWindow: function (type, ev) {
			(windowListeners[type] || []).slice().forEach(function (fn) {
				fn(ev);
			});
		},
		__dispatchDoc: function (type) {
			(docListeners[type] || []).slice().forEach(function (fn) {
				fn();
			});
		},
		__pump: pump,
		__pumpSeconds: pumpSeconds
	};
	sandbox.window = sandbox;
	if (opts.PageFXConfig !== undefined) {
		sandbox.PageFXConfig = opts.PageFXConfig;
	}

	var context = vm.createContext(sandbox);
	vm.runInContext(source, context, { filename: 'PageFX.js' });
	sandbox.__context = context;
	sandbox.__runAgain = function () {
		vm.runInContext(source, context, { filename: 'PageFX.js (second include)' });
	};
	return sandbox;
}

// A Date whose no-argument construction is pinned to a local calendar date.
function fixedDate(year, monthIndex, day) {
	var RealDate = Date;
	return function FakeDate() {
		return new RealDate(year, monthIndex, day, 12, 0, 0);
	};
}

function bodyTarget() {
	return { nodeType: 1, tagName: 'BODY', isContentEditable: false, closest: function () { return null; } };
}

function inputTarget() {
	return { nodeType: 1, tagName: 'INPUT', isContentEditable: false, closest: function () { return null; } };
}

function editableTarget() {
	return { nodeType: 1, tagName: 'DIV', isContentEditable: true, closest: function () { return null; } };
}

function keyEvent(key, extra) {
	var ev = {
		key: key,
		repeat: false,
		shiftKey: false,
		ctrlKey: false,
		altKey: false,
		metaKey: false,
		target: bodyTarget()
	};
	if (extra) {
		Object.keys(extra).forEach(function (k) {
			ev[k] = extra[k];
		});
	}
	return ev;
}

// ------------------------------------------------------------------- runner
// Same output shape as the other suites (ok N - name, # X/Y passing), with
// async support so promise-resolution tests can await.

var tests = [];
var failures = 0;

function test(name, fn) {
	tests.push({ name: name, fn: fn });
}

function runAll() {
	var i = 0;
	function recordOk(index, name) {
		console.log('ok ' + (index + 1) + ' - ' + name);
	}
	function recordFail(index, name, err) {
		failures++;
		console.log('not ok ' + (index + 1) + ' - ' + name);
		console.error('FAIL: ' + name + '\n' + (err && err.stack ? err.stack : err));
	}
	function next() {
		if (i >= tests.length) {
			console.log('# ' + (tests.length - failures) + '/' + tests.length + ' passing');
			if (failures > 0) {
				process.exit(1);
			}
			return;
		}
		var index = i++;
		var t = tests[index];
		var result;
		try {
			result = t.fn();
		} catch (e) {
			recordFail(index, t.name, e);
			return next();
		}
		if (result && typeof result.then === 'function') {
			result.then(function () {
				recordOk(index, t.name);
				next();
			}, function (e) {
				recordFail(index, t.name, e);
				next();
			});
		} else {
			recordOk(index, t.name);
			next();
		}
	}
	next();
}

// -------------------------------------------------------------------- tests

test('including the script twice is a no-op', function () {
	var sb = makeSandbox({ PageFXConfig: { keys: [{ key: 's', effect: 'snow' }] } });
	var fx = sb.window.PageFX;
	assert.ok(fx, 'first include defines PageFX');
	assert.strictEqual(sb.__windowListeners.keydown.length, 1, 'keydown wired once');

	sb.__runAgain(); // second include: the guard must return early
	assert.strictEqual(sb.__windowListeners.keydown.length, 1, 'keydown still wired once');

	sb.__dispatchWindow('keydown', keyEvent('s'));
	assert.strictEqual(fx._internals.getSystems().length, 1, 'one effect, not two');
});

test('monthDay formats local MM-DD', function () {
	var sb = makeSandbox({});
	var fx = sb.window.PageFX;
	assert.strictEqual(fx._internals.monthDay(new Date(2026, 11, 25)), '12-25');
	assert.strictEqual(fx._internals.monthDay(new Date(2026, 0, 5)), '01-05');
	assert.strictEqual(fx._internals.shownKey('12-25', 'snow'), 'pagefx.last.12-25.snow');
});

test('external config wins over file defaults', function () {
	var sb = makeSandbox({});
	var merge = sb.window.PageFX._internals.mergeConfig;
	// Field-by-field: the merged object comes from the vm realm, so its
	// prototype differs from the host realm's and deepStrictEqual rejects it.
	var merged = merge({ dates: ['a'], keys: ['b'] }, { dates: ['c'] });
	assert.strictEqual(merged.dates[0], 'c', 'override replaces the array');
	assert.strictEqual(merged.keys[0], 'b', 'base key survives');
	var merged2 = merge({ dates: ['a'] }, { dates: null, keys: undefined });
	assert.strictEqual(merged2.dates[0], 'a', 'null override is ignored');
	assert.strictEqual(merged2.keys, undefined, 'undefined override is ignored');
});

test('date trigger rate-limits repeats across tabs', function () {
	var sharedStore = {};
	var config = { dates: [{ monthDay: '12-25', effect: 'snow' }] };
	var atNoon = fixedDate(2026, 11, 25);

	var first = makeSandbox({
		PageFXConfig: config,
		Date: atNoon,
		storage: sharedStore
	});
	assert.strictEqual(first.window.PageFX._internals.getSystems().length, 1,
		'fires on the configured date');
	var stamped = sharedStore['pagefx.last.12-25.snow'];
	assert.ok(/^[0-9]+$/.test(String(stamped)), 'records the fire time');

	// Same origin, same instant, different tab: the rate limit holds it back.
	var sameHour = makeSandbox({
		PageFXConfig: config,
		Date: atNoon,
		storage: sharedStore
	});
	assert.strictEqual(sameHour.window.PageFX._internals.getSystems().length, 0,
		'a fresh tab inside the repeat window does not refire');

	// Time travel in a tab that never fired: quiet halfway, live past the window.
	var later = makeSandbox({
		PageFXConfig: config,
		Date: atNoon,
		storage: sharedStore
	});
	assert.strictEqual(later.window.PageFX._internals.getSystems().length, 0,
		'init inside the window stays quiet');
	later.window.PageFX._internals.checkDates(new Date(Number(stamped) + 30 * 60000));
	assert.strictEqual(later.window.PageFX._internals.getSystems().length, 0,
		'halfway through the window stays quiet');
	later.window.PageFX._internals.checkDates(new Date(Number(stamped) + 61 * 60000));
	assert.strictEqual(later.window.PageFX._internals.getSystems().length, 1,
		'past the window it fires again');

	var nextDay = makeSandbox({
		PageFXConfig: config,
		Date: fixedDate(2026, 11, 26),
		storage: sharedStore
	});
	assert.strictEqual(nextDay.window.PageFX._internals.getSystems().length, 0,
		'a different date does not match');
	assert.strictEqual(sharedStore['pagefx.last.12-26.snow'], undefined,
		'nothing written for the non-matching date');
});

test('a same-tab refresh fires again once the window passes', function () {
	var sb = makeSandbox({
		PageFXConfig: { dates: [{ monthDay: '12-25', effect: 'snow' }] },
		Date: fixedDate(2026, 11, 25)
	});
	var fx = sb.window.PageFX;
	var stamped = sb.__store['pagefx.last.12-25.snow'];
	assert.strictEqual(fx._internals.getSystems().length, 1, 'fires on first load');
	assert.strictEqual(sb.__sessionStore['pagefx.session.12-25.snow'], undefined,
		'no per-tab session flag is written');

	// The rate limit, not a session flag, is what holds a refresh back.
	fx._internals.checkDates(new Date(Number(stamped) + 5 * 60000));
	assert.strictEqual(fx._internals.getSystems().length, 1,
		'a same-tab refresh inside the window stays quiet');

	fx._internals.checkDates(new Date(Number(stamped) + 5 * 3600000));
	assert.strictEqual(fx._internals.getSystems().length, 2,
		'a same-tab refresh past the window fires again');
});

test('an old per-tab session marker no longer suppresses the trigger', function () {
	var sb = makeSandbox({
		PageFXConfig: { dates: [{ monthDay: '12-25', effect: 'snow' }] },
		Date: fixedDate(2026, 11, 25),
		sessionStorage: { 'pagefx.session.12-25.snow': '1' }
	});
	assert.strictEqual(sb.window.PageFX._internals.getSystems().length, 1,
		'a marker left by an older version does not hold the effect back');
});

test('repeatHours 0 lifts the cross-tab rate limit', function () {
	var sharedStore = {};
	var config = { dates: [{ monthDay: '12-25', effect: 'snow' }], repeatHours: 0 };
	var first = makeSandbox({
		PageFXConfig: config,
		Date: fixedDate(2026, 11, 25),
		storage: sharedStore
	});
	var stamped = sharedStore['pagefx.last.12-25.snow'];
	var second = makeSandbox({
		PageFXConfig: config,
		Date: fixedDate(2026, 11, 25),
		storage: sharedStore
	});
	assert.strictEqual(second.window.PageFX._internals.getSystems().length, 1,
		'with no rate limit a fresh tab fires at the same instant');
	second.window.PageFX._internals.checkDates(new Date(Number(stamped) + 1000));
	assert.strictEqual(second.window.PageFX._internals.getSystems().length, 2,
		'with no rate limit even the same tab refires on the next check');
});

test('legacy once-per-day markers read as no record', function () {
	var store = { 'pagefx.last.12-25.snow': '1' };
	var sb = makeSandbox({
		PageFXConfig: { dates: [{ monthDay: '12-25', effect: 'snow' }] },
		Date: fixedDate(2026, 11, 25),
		storage: store
	});
	assert.strictEqual(sb.window.PageFX._internals.getSystems().length, 1,
		'an unparseable marker does not suppress the trigger');
	assert.ok(/[0-9]{10,}/.test(String(store['pagefx.last.12-25.snow'])),
		'healed into a timestamp');
});

test('date trigger defers to DOMContentLoaded while the page loads', function () {
	var sb = makeSandbox({
		PageFXConfig: { dates: [{ monthDay: '12-25', effect: 'snow' }] },
		Date: fixedDate(2026, 11, 25),
		readyState: 'loading'
	});
	assert.strictEqual(sb.window.PageFX._internals.getSystems().length, 0,
		'waits for the DOM');
	sb.__dispatchDoc('DOMContentLoaded');
	assert.strictEqual(sb.window.PageFX._internals.getSystems().length, 1,
		'fires once the DOM is ready');
});

test('keys fire effects and ignore typing targets and repeats', function () {
	var sb = makeSandbox({
		PageFXConfig: { keys: [{ key: 's', effect: 'confetti' }] }
	});
	var fx = sb.window.PageFX;

	sb.__dispatchWindow('keydown', keyEvent('s'));
	assert.strictEqual(fx._internals.getSystems().length, 1, 'plain s fires');

	sb.__dispatchWindow('keydown', keyEvent('s', { target: inputTarget() }));
	assert.strictEqual(fx._internals.getSystems().length, 1, 'text input is ignored');

	sb.__dispatchWindow('keydown', keyEvent('s', { target: editableTarget() }));
	assert.strictEqual(fx._internals.getSystems().length, 1, 'contenteditable is ignored');

	sb.__dispatchWindow('keydown', keyEvent('s', { repeat: true }));
	assert.strictEqual(fx._internals.getSystems().length, 1, 'key repeats are ignored');
});

test('key combos require their modifiers', function () {
	var sb = makeSandbox({
		PageFXConfig: { keys: [{ key: 'shift+f', effect: 'fireworks' }] }
	});
	var fx = sb.window.PageFX;

	sb.__dispatchWindow('keydown', keyEvent('F', { shiftKey: true }));
	assert.strictEqual(fx._internals.getSystems().length, 1, 'shift+f fires');

	sb.__dispatchWindow('keydown', keyEvent('f'));
	assert.strictEqual(fx._internals.getSystems().length, 1, 'plain f does not');

	sb.__dispatchWindow('keydown', keyEvent('f', { shiftKey: true, ctrlKey: true }));
	assert.strictEqual(fx._internals.getSystems().length, 1, 'extra modifiers do not');
});

test('no key listener when keys config is empty', function () {
	var sb = makeSandbox({ PageFXConfig: { dates: [] } });
	assert.ok(!sb.__windowListeners.keydown || sb.__windowListeners.keydown.length === 0,
		'no listener attached');
	sb.__dispatchWindow('keydown', keyEvent('s'));
	assert.strictEqual(sb.window.PageFX._internals.getSystems().length, 0, 'nothing fires');
});

test('unknown effect warns, resolves, and draws nothing', function () {
	var sb = makeSandbox({});
	var fx = sb.window.PageFX;
	return fx.play('sparkles').then(function () {
		assert.strictEqual(sb.__warnings.length, 1);
		assert.ok(sb.__warnings[0].indexOf('sparkles') !== -1, 'warning names the effect');
		assert.strictEqual(sb.__appended.length, 0, 'no canvas created');
	});
});

test('stop() resolves promises and removes the canvas', function () {
	var sb = makeSandbox({});
	var fx = sb.window.PageFX;
	var resolved = false;
	var p = fx.confetti().then(function () {
		resolved = true;
	});
	sb.__pump(50);
	assert.ok(fx._internals.getCanvas(), 'canvas exists while running');
	fx.stop();
	sb.__pump(50);
	return p.then(function () {
		assert.ok(resolved, 'the promise resolves on stop');
		assert.strictEqual(sb.__body.children.length, 0, 'canvas removed from the page');
		assert.ok(!sb.__windowListeners.resize || sb.__windowListeners.resize.length === 0,
			'resize listener removed');
	});
});

test('effects end on their own and clean up', function () {
	var sb = makeSandbox({});
	var fx = sb.window.PageFX;
	var p = fx.snow({ duration: 1 });
	sb.__pumpSeconds(1.5);
	return p.then(function () {
		assert.strictEqual(fx._internals.getSystems().length, 0, 'no systems left');
		assert.strictEqual(sb.__body.children.length, 0, 'canvas removed');
		assert.strictEqual(sb.__appended.length, 1, 'exactly one canvas was ever added');
	});
});

test('reduced motion skips effects', function () {
	var sb = makeSandbox({ reducedMotion: true });
	var fx = sb.window.PageFX;
	return fx.snow().then(function () {
		assert.strictEqual(sb.__appended.length, 0, 'no canvas created');
		assert.strictEqual(fx._internals.getSystems().length, 0);
	});
});

test('blocked storage falls back to memory for date dedup', function () {
	var sb = makeSandbox({
		PageFXConfig: { dates: [{ monthDay: '12-25', effect: 'snow' }] },
		Date: fixedDate(2026, 11, 25),
		storageThrows: true
	});
	var fx = sb.window.PageFX;
	assert.strictEqual(fx._internals.getSystems().length, 1, 'fires despite blocked storage');
	fx._internals.checkDates();
	assert.strictEqual(fx._internals.getSystems().length, 1,
		'the memory fallback still dedupes within the window');
});

test('resize keeps the canvas matched to the viewport', function () {
	var sb = makeSandbox({});
	var fx = sb.window.PageFX;
	fx.confetti();
	var canvas = fx._internals.getCanvas();
	assert.strictEqual(canvas.style.width, '1280px');
	sb.innerWidth = 1400;
	sb.innerHeight = 900;
	sb.__dispatchWindow('resize');
	assert.strictEqual(canvas.style.width, '1400px');
	assert.strictEqual(canvas.style.height, '900px');
	assert.strictEqual(canvas.width, 2800, 'backing store scales with capped dpr');
	assert.strictEqual(canvas.height, 1800);
});

test('fireworks polish options pass through and validate', function () {
	var sb = makeSandbox({});
	var fx = sb.window.PageFX;
	var p = fx.fireworks({
		duration: 1.5,
		shells: ['willow', 'ring', 'not-a-shell'],
		palette: 'patriot',
		wind: 0.5,
		finale: true
	});
	// play() validates and starts the system synchronously, so the option
	// plumbing can be checked before any frame runs.
	var sys = fx._internals.getSystems()[0];
	assert.ok(sys, 'fireworks system running');
	assert.strictEqual(sys.options.palette, 'patriot', 'palette reaches the system');
	assert.strictEqual(sys.options.finale, true, 'finale reaches the system');
	assert.strictEqual(sb.__warnings.length, 1, 'the unknown shell name warns once');
	assert.ok(sb.__warnings[0].indexOf('not-a-shell') !== -1, 'warning names the shell');
	assert.strictEqual(sb.__appended.length, 1, 'the trail canvas never touches the DOM');
	sb.__pumpSeconds(2); // run past the 1.5s duration
	return p.then(function () {
		assert.strictEqual(fx._internals.getSystems().length, 0, 'ends cleanly');
		assert.strictEqual(sb.__body.children.length, 0, 'canvas removed');
	});
});

test('unknown palette warns and falls back to mixed', function () {
	var sb = makeSandbox({});
	var fx = sb.window.PageFX;
	var p = fx.fireworks({ duration: 1, palette: 'smurf' });
	sb.__pumpSeconds(1.5);
	assert.strictEqual(sb.__warnings.length, 1);
	assert.ok(sb.__warnings[0].indexOf('smurf') !== -1, 'warning names the palette');
	return p.then(function () {
		assert.strictEqual(fx._internals.getSystems().length, 0, 'still ends cleanly');
	});
});

test('every shell type bursts without throwing', function () {
	var sb = makeSandbox({});
	var fx = sb.window.PageFX;
	var shells = ['chrysanthemum', 'peony', 'willow', 'ring', 'crackle', 'palm'];
	var promises = shells.map(function (shell) {
		return fx.fireworks({ duration: 2, shells: [shell], intensity: 2 });
	});
	sb.__pumpSeconds(3);
	return Promise.all(promises).then(function () {
		assert.strictEqual(sb.__warnings.length, 0, 'all six shell names are known');
		assert.strictEqual(fx._internals.getSystems().length, 0, 'every show ended');
		assert.strictEqual(sb.__appended.length, 1,
			'one main canvas for the stack; the trail buffers stayed offscreen');
	});
});

test('date triggers pass entry options through to play', function () {
	var sb = makeSandbox({
		PageFXConfig: {
			dates: [{
				monthDay: '12-25',
				effect: 'fireworks',
				options: { palette: 'classic', finale: true }
			}]
		},
		Date: fixedDate(2026, 11, 25)
	});
	var fx = sb.window.PageFX;
	var sys = fx._internals.getSystems()[0];
	assert.ok(sys, 'the date trigger fires');
	assert.strictEqual(sys.options.palette, 'classic');
	assert.strictEqual(sys.options.finale, true);
});

test('key triggers pass entry options through to play', function () {
	var sb = makeSandbox({
		PageFXConfig: { keys: [{ key: 'f', effect: 'fireworks', options: { duration: 3 } }] }
	});
	var fx = sb.window.PageFX;
	sb.__dispatchWindow('keydown', keyEvent('f'));
	var sys = fx._internals.getSystems()[0];
	assert.ok(sys, 'the key fires');
	assert.strictEqual(sys.options.duration, 3);
});

test('hearts, halloween, rain and storm run and clean up', function () {
	var sb = makeSandbox({});
	var fx = sb.window.PageFX;
	assert.strictEqual(typeof fx.hearts, 'function', 'hearts shorthand');
	assert.strictEqual(typeof fx.halloween, 'function', 'halloween shorthand');
	assert.strictEqual(typeof fx.rain, 'function', 'rain shorthand');
	assert.strictEqual(typeof fx.storm, 'function', 'storm shorthand');
	var p1 = fx.hearts({ duration: 1 });
	var p2 = fx.halloween({ duration: 1 });
	var p3 = fx.rain({ duration: 1, intensity: 2 });
	var p4 = fx.storm({ duration: 4, intensity: 2 }); // 4s guarantees a bolt fires
	sb.__pumpSeconds(5);
	return Promise.all([p1, p2, p3, p4]).then(function () {
		assert.strictEqual(sb.__warnings.length, 0, 'no warnings');
		assert.strictEqual(fx._internals.getSystems().length, 0, 'every show ended');
		assert.strictEqual(sb.__appended.length, 1, 'one canvas for the stack');
		assert.strictEqual(sb.__body.children.length, 0, 'canvas removed');
	});
});

runAll();