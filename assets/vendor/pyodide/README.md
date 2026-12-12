# Pyodide runtime

`314.0.8/` contains the unmodified files needed to load NumPy 2.4.6 and
SciPy 1.18.0 on Pyodide 314.0.8 (CPython 3.14.2). The names and wheel
checksums are in the upstream `pyodide-lock.json`. To verify the bundle:

```sh
cd assets/vendor/pyodide/314.0.8
sha256sum -c SHA256SUMS
```

Runtime files come from the [Pyodide distribution](https://cdn.jsdelivr.net/pyodide/v314.0.8/full/)
for the [Pyodide 314.0.8 release](https://github.com/pyodide/pyodide/tree/314.0.8).
Licenses for [Pyodide](https://github.com/pyodide/pyodide/blob/314.0.8/LICENSE)
and [CPython](https://github.com/python/cpython/blob/v3.14.2/LICENSE) accompany
the files. Licenses for [NumPy](https://github.com/numpy/numpy/tree/v2.4.6),
[SciPy](https://github.com/scipy/scipy/tree/v1.18.0), and libraries bundled
in the wheels are included in each wheel's `.dist-info` directory.

The site serves these files from its own origin on first use; the Android
APK packages them as assets. F-Droid releases with this workspace need a
review of their build-from-source packaging for these WebAssembly dependencies.
