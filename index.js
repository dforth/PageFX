// PageFX CommonJS entry.
//
// PageFX is a browser library: one script that draws to a fixed canvas and
// attaches window.PageFX. In a page, load it with a <script> tag. In bundled
// code, import or require the package:
//
//   import 'pagefx';                 // side-effect import: sets window.PageFX
//   var PageFX = require('pagefx');  // same, and returns the API
//
// Outside a browser this entry throws a clear error instead of letting the
// library hit an undefined `window` deep inside its IIFE.

'use strict';

if (typeof window === 'undefined' || typeof document === 'undefined') {
	throw new Error(
		'pagefx is a browser library: load it with a <script> tag, or import ' +
		'it from code bundled for the browser.'
	);
}

require('./PageFX.js');

module.exports = window.PageFX;
