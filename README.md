# Quantum Physics Calculator

A static, client-side physics calculator. It runs in the browser and can be hosted
on GitHub Pages; no backend or server-side Python is needed.
See [the calculator guide](guide.html) for usage examples.

The calculator is available at [index.html](index.html). The promotional landing
page is at [landing.html](landing.html), with direct links to the calculator and
guide. It defaults to English; the EN/DE selector switches the complete page to
German and remembers the explicit choice locally, including offline.
The PWA and Android app continue to open the calculator directly.
The former unit converter and
qubit Hamiltonians are preserved on the `legacy-converter-hamiltonians` branch.

Open `index.html` in a browser or serve this directory with any static HTTP server,
for example `python3 -m http.server 5000`. Calculation, formula editing and
formula rendering use local assets and do not load scripts or fonts from a CDN.

For GitHub Pages, select **Deploy from a branch**, then choose **main** and **/(root)**.
All navigation and asset paths are relative and work under a repository subpath.
Changes become public after they are pushed and the Pages deployment completes.
After modifying a CSS or JavaScript asset, run `python3 scripts/version_assets.py`
before committing. It updates the content hashes in the page URLs so browsers
request the matching asset versions. The static-site test checks these hashes.

## Calculator input

Use uppercase `E` for scientific notation (`1E6`); lowercase `e` is the elementary
charge. Use Ctrl+K to insert a constant and Ctrl+E to browse units. Suggestions
appear while typing; use the arrow keys and Enter or Tab to insert them.
Examples: `hbar * 10 GHz`, `2 kg * 9.81 m / s^2`, `20 degC - 10 degC`.

Frequency (`Hz`, `rad_s`) and energy equivalents (`Hz_energy`, `rad_s_energy`,
`K_energy`, `T_energy`, `nm_energy`) are distinguished. Celsius and Fahrenheit
are absolute temperatures; `deltaC` and `deltaF` denote differences. Plain K
can represent either. A positive wavelength is required for `nm_energy`.

A unit directly after a denominator number belongs to it: `5V / 10A` means
`5V / (10 A)`, while `5V / 10 A` means `(5V / 10) * A`. Use parentheses to
make grouping explicit. US and UK liquid measures have distinct names, such as
`gal_US` and `gal_UK`. Unit pickers show base symbols; the result chooses a
readable SI prefix automatically.

Append `eq` and a target unit, for example `hbar * 25 GHz eq meV` or
`10 m / 2s eq km/h`. Base units use a readable SI prefix automatically;
an explicitly entered prefix is retained. Energy results can also
use energy equivalents such as `eq GHz`, `eq K_energy` or `eq nm_energy`.
Conversions between equivalents also work, for example `1 GHz eq K`,
`1 rad_s eq eV` or `500 nm eq Hz`. The result shows the relations and constants used.

The default output unit follows an explicitly entered unit of the resulting
dimension when possible. Otherwise, energies involving Planck's constant,
Boltzmann's constant or the Bohr magneton default to electronvolts; other
results use standard units. A manually selected output unit takes precedence.

Saved calculations retain their expression, angle setting and selected result
unit locally in this browser. The Copy LaTeX button copies the formatted input
expression. On small screens, type names to use autocomplete.

The mobile interface keeps the active calculation in a single viewport. Its math
editor displays editable fractions, powers, subscripts and constant symbols, and
can be expanded; unit conversion, symbol browsing,
saved calculations and examples open in dialogs. Tap **Done** to dismiss the
calculator keyboard and access the bottom navigation. The alphabetic tab retains
the type-and-select workflow for constants, units and functions. Shift types
capitals for case-sensitive symbols without displaying alternate symbols on the
unshifted keys. Only the active decimal separator is shown on the alphabetic tab.
Both physical `/` and the fraction key capture adjacent terms on either side
of the cursor, including constants, units and coefficients. For example, press
`/` between the digits of `45` to make the fraction 4 over 5. If there is no
following term, the denominator starts empty. `*` multiplies; `=` is an alias
for unit conversion with `eq`, e.g. `1 m = cm`. Complete typed names use the
same mathematical symbols and colors as selected suggestions; function names
become upright operators, with `sqrt(` opening an editable root. Recognized
prefixes can still be extended, for example `G` to `GHz` and `sin` to `sinh`.

The gear button opens device-local settings for decimal point/comma, automatic,
decimal, scientific or engineering result formatting, 3–15 significant digits,
unit prefix scaling, angle mode and QWERTZ/QWERTY/AZERTY/Dvorak keyboards. With
decimal comma, use `;` between function arguments. Saved expressions and internal
calculation precision remain independent of display preferences.

The calculator can be installed as a PWA through a compatible browser on HTTPS
(or localhost). After the first online visit its application files are cached
for offline use, including the formula editor, results and math fonts.

## SciPy Special

Open **Functions → Open full SciPy Special workspace** or visit
[the workspace](scipy.html) via the static server. It runs the public Python
`scipy.special` API from SciPy 1.18.0 locally, including NumPy broadcasting,
complex numbers, and functions with multiple outputs. Use the existing
calculator for physical units and saved calculations.

Enter Python code and select **Run** (Ctrl/Command+Enter). Try
`gamma([0.5, 1, 5])`, `lambertw(-1, k=1)` or `airy(1)`.
`np`, `scipy`, `special`, and the public special functions are already in
scope. The catalog searches their names and descriptions and shows the
documentation from the installed package. The last expression is displayed;
use `print()` for additional output. Python variables are kept between runs
until the page is closed or the session is stopped or reset.

The runtime is about 30 MB and is only loaded on the first run, never when
using the ordinary calculator. The PWA caches it for offline use after a
successful online run. See the [runtime provenance and license notes](assets/vendor/pyodide/README.md).
Unlike native Python, WebAssembly does not expose hardware floating-point
exception flags. For example, an out-of-domain `logit(2)` returns `nan`
without a hardware-derived `errstate` warning; errors reported directly by
SciPy, such as the domain error in `ndtri(-1)`, still honor `errstate`.

## Android

The `android` project packages the same static application in a WebView.
With JDK 17 or newer, Gradle 8.13 and Android SDK 35 installed, run
`gradle -p android assembleDebug`. The debug APK is written to
`android/app/build/outputs/apk/debug/app-debug.apk`. Debug builds are signed
with the local Android debug key and are intended for testing.

Run `gradle -p android :app:assembleRelease` from the repository root to build
the unsigned release APK at `android/app/build/outputs/apk/release/app-release-unsigned.apk`.
The Android app opens bundled assets via WebViewAssetLoader rather than loading
a hosted site. It does not request the Internet permission; external links open
in the system browser.

### F-Droid releases

The package ID is `de.quantumphysicscalculator`. Increase `versionCode` for
subsequent releases and tag the release commit as `v<versionName>`. Store text and
graphics are in [Fastlane metadata](fastlane/metadata/android/). The
[F-Droid recipe](.fdroid.yml) can be tested locally with `fdroid build` and copied
to `metadata/de.quantumphysicscalculator.yml` in
[fdroiddata](https://gitlab.com/fdroid/fdroiddata) for submission. F-Droid signs the
APK with its own key; a debug APK cannot be upgraded in place to that build.

## Constants and maintenance

The source catalog is generated from SciPy 1.14.1
`scipy.constants.physical_constants` (CODATA 2018). The calculator exposes a
curated set with conventional, unambiguous symbols (for example `gamma_e`,
`gamma_p` and `gamma_n`). Ratios and alternate units can be calculated from
those symbols. Legacy long names remain accepted only for retained constants;
saved expressions using removed constants need to be updated. SciPy is only
needed when regenerating the local data file, not to use or deploy the site. To
regenerate it, install SciPy 1.14.1 separately and run
`python scripts/generate_scipy_constants.py`. Review the CODATA source label if
changing SciPy versions.

## Tests

Run with Node.js:

```sh
node tests/js/physics-engine.test.js
node tests/js/math-editor.test.js
node tests/js/settings.test.js
node tests/js/static-site.test.js
```

The Android UI smoke test runs against Chrome in a connected emulator with Node.js
22 or newer (no package installation). Start the local server, open
`http://localhost:5000/` in emulator Chrome, then run:

```sh
adb reverse tcp:5000 tcp:5000
adb forward tcp:9222 localabstract:chrome_devtools_remote
node tests/android/calculator-ui.mjs
```

Set `ADB` to the adb executable path when it is not on PATH. The test exercises
touch input with the math keyboard, fractions, constant symbols, suggestions,
long expressions, dialogs,
unit conversion and saved calculations, and restores the existing saved entries.
Screenshots are written to the system temporary directory.

The feedback regression suite uses hardware keyboard and touch/IME input at laptop, tablet
(portrait and landscape) and narrow phone sizes. With a separate Chrome test
profile running `--remote-debugging-port=9333`, run
`node tests/browser/calculator-feedback.mjs`. Set `CDP_PORT=9222` to run the
same input and settings checks in emulator Chrome. It restores existing settings.
The suite also checks direct unit/constant rendering, typed and nested functions,
fraction capture with both slash and the on-screen key, denominator focus and
long expressions. Set `TEST_FORMATS=tablet,tablet-landscape,phone-small` to run
only selected viewport cases while debugging.

Open `http://localhost:5000/landing.html` in that test browser and run
`node tests/browser/landing.mjs` to check the promotional page at laptop, tablet
and phone sizes, including navigation to the calculator and guide and offline
reloads. Set `CDP_PORT=9222` for the Android Chrome check. Screenshots are written
to the system temporary directory.

With the local calculator open in Chrome and its service worker active, run
`node tests/browser/calculator-offline.mjs` to reload without network access and
check rendering, fonts and unit exponents. To run it against the installed debug
APK in airplane mode, forward its WebView DevTools socket and use its asset URL:

```sh
adb forward tcp:9225 localabstract:webview_devtools_remote_$(adb shell pidof de.quantumphysicscalculator)
CDP_PORT=9225 CALCULATOR_TEST_URL=https://appassets.androidplatform.net/assets/www/index.html node tests/browser/calculator-offline.mjs
```

The PWA and adaptive Android launcher icons share `assets/logo.svg` as their
visual source; PNG exports and Android vector paths are checked into the repo.
Run `python3 scripts/generate_icons.py` after editing the logo to regenerate the
PWA, maskable, legacy Android, adaptive and monochrome assets. This maintenance
script needs ImageMagick's `convert` command and no additional Python packages.
Then run `python3 scripts/version_assets.py` to refresh asset and cache versions.

## Additional units

`Oe` measures Gaussian magnetic field strength (`1 Oe = 1000/(4π) A/m`), not
magnetic flux density (`G` or `T`). In this calculator, `emu` specifically
means magnetic moment (`1 emu = 1 erg/G = 1E-3 A m^2`); use `emu/cm^3`
for volume magnetization. Other supported units include `abA`, `abV`,
`statC`, `Ah` (and `mAh`), `b`, `mb`, and `Ci`. Conversion sources:
[NIST SP 811, Appendix B.9](https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9)
and [Units for Magnetic Properties](https://www.nist.gov/publications/units-magnetic-properties).

## Scientific functions and angles

Use the Rad/Deg button in the header to choose radians or degrees for
`sin`, `cos`, `tan`, `asin`, `acos`, `atan`, and `arg`. Explicit `deg` or `rad`
units are honored independently of the switch; hyperbolic functions are
unitless and unaffected by it.

Functions can be typed or inserted with **Ctrl+Y**: `sqrt`, `sin`, `cos`,
`tan`, `asin`, `acos`, `atan`, `sinh`, `cosh`, `tanh`, `ln`, `log` (base 10),
`exp`, `erf`, `abs`, `re`/`Re`, `im`/`Im`, `conj`, `arg`/`Arg`, `floor`, `ceil`,
`factorial`, `binom`/`nCr`, `mod`, `pow`, `recip`, `percent`, and `tenpow`.
Use `log(8,2)` for a logarithm to base 2, `erf(1)` for the real error function,
`binom(5,2)` or `nCr(5,2)` for “5 choose 2”, and `|-1|` or `abs(-1)`
for absolute value. With decimal comma, write `log(8;2)`. `mod(a,b)`
uses the signed remainder, and `pow(a,b)` computes a power. Postfix `!` and
`%` are also supported. Factorials require integers from 0 to 170. Use `i` for
the imaginary unit and `euler` for Euler's number; `e` remains the elementary
charge. Complex arithmetic, roots, logarithms, and trigonometric/hyperbolic
functions are supported; inverse trigonometric functions currently accept real
arguments only. `sqrt` preserves dimensional powers, while trigonometric and
logarithmic functions require dimensionless arguments.

## Licensing and math renderer

Project code and original assets, including the [calculator mark](assets/logo.svg)
and its generated launcher icons, are [MIT-licensed](LICENSE). Third-party
components retain their original terms:

- [MathLive 0.111.4](assets/vendor/mathlive/README.md) (MIT), with its unmodified
  [KaTeX fonts](assets/vendor/mathlive/fonts/OFL.txt) (SIL Open Font License 1.1).
- The generated CODATA table is sourced from [SciPy 1.14.1](https://github.com/scipy/scipy/tree/v1.14.1/scipy/constants);
  the [SciPy BSD notice](assets/vendor/scipy/LICENSE.txt) is included.

MathLive handles editing and static formula rendering. No JavaScript package
installation or build step is needed.
`assets/js/math-editor.js` translates mathematical input to the existing physics
engine and preserves distinct unit and constant identities. Saved calculations
keep the existing canonical text format.

When updating MathLive, review its license and the recorded package integrity,
update the offline asset list in `service-worker.js`, and run the asset version
script and Android UI checks.
