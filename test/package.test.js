// Package-surface tests: the CommonJS entry must refuse to load outside a
// browser with a clear error, and package.json must stay in sync with the
// library file. Same TAP-ish output as pagefx.test.js.
var assert = require('assert');
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
var pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
var source = fs.readFileSync(path.join(root, 'PageFX.js'), 'utf8');

var tests = [];
var failures = 0;

function test(name, fn) {
	tests.push({ name: name, fn: fn });
}

// ------------------------------------------------------------------- runner

function runAll() {
	var i = 0;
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
		try {
			t.fn();
			console.log('ok ' + (index + 1) + ' - ' + t.name);
		} catch (e) {
			failures++;
			console.log('not ok ' + (index + 1) + ' - ' + t.name);
			console.error('FAIL: ' + t.name + '\n' + (e && e.stack ? e.stack : e));
		}
		next();
	}
	next();
}

// -------------------------------------------------------------------- tests

test('the CommonJS entry refuses to load outside a browser', function () {
	// Node has no window, so the guard must throw before PageFX.js runs.
	assert.throws(function () {
		require(path.join(root, 'index.js'));
	}, /browser library/);
});

test('package.json version matches the library', function () {
	var m = source.match(/version: '([^']+)'/);
	assert.ok(m, 'the library declares a version');
	assert.strictEqual(m[1], pkg.version, 'package.json mirrors PageFX.version');
});

test('the package ships the library and the CommonJS entry', function () {
	assert.ok(pkg.files.indexOf('PageFX.js') !== -1, 'PageFX.js is in files');
	assert.ok(pkg.files.indexOf('index.js') !== -1, 'index.js is in files');
	assert.strictEqual(pkg.main, 'index.js', 'main points at the CommonJS entry');
});

runAll();
