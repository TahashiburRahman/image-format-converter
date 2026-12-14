# HEIF decoder notices and source

LocalConvert v1.1.1 uses the unmodified `heif-dec` JavaScript loader and WebAssembly from [@ai-ecoverse/wasm-libheif 1.23.7-1](https://registry.npmjs.org/@ai-ecoverse/wasm-libheif/-/wasm-libheif-1.23.7-1.tgz). It runs only for HEIC/HEIF input and does not upload the source. That package contains libheif 1.23.7 and libde265 1.1.3 (LGPL-3.0-or-later), dav1d (BSD-2-Clause), and components listed in the distributed notice files. This notice describes the decoder components, not a licence grant for unrelated project code.

- [Exact pinned npm distribution with licences and relinkable objects](https://registry.npmjs.org/@ai-ecoverse/wasm-libheif/-/wasm-libheif-1.23.7-1.tgz)
- [Upstream build recipe, pinned input tarballs, and patches](https://github.com/ai-ecoverse/homescoop/tree/main/packages/libheif)
- [libheif 1.23.7 source](https://github.com/strukturag/libheif/tree/v1.23.7) and [libde265 1.1.3 source](https://github.com/strukturag/libde265/tree/v1.1.3)

To use a modified decoder: follow the dependency's README and run its `share/libheif/relink/relink.sh` against your rebuilt libraries. Replace `bin/heif-dec` and `bin/heif-dec.wasm` in the pinned local package, then run `npm run build` from the app source without reinstalling dependencies. The hosted and standalone builds use those replacement files. The Windows ZIP opens the same standalone HTML. Build a separate signed APK from the replacement HTML if you want to load it in the Android wrapper.
