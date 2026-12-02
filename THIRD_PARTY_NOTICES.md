# Third-party notices

The repository's MIT license covers original Unfair Go code. The following components retain their own licenses.

- [KataGo](https://github.com/lightvector/KataGo) and [katago-webgpu](https://github.com/saigo-online/katago-webgpu), upstream commit [d5ad1c0423dba989c60a2f06b1848e7eec2b5941](https://github.com/saigo-online/katago-webgpu/tree/d5ad1c0423dba989c60a2f06b1848e7eec2b5941). The bundled `kataeval-mt.js` and `kataeval-mt.wasm` are built from that source with `scripts/katago-official-browser.patch`. See [KataGo license](public/engine/KATAGO-LICENSE.txt) and [contributors](public/engine/licenses/KataGo-CONTRIBUTORS).
- [KataGo g170e-b10c128-s1141046784-d204142634](https://github.com/lightvector/KataGo/blob/master/TrainingHistory.md), bundled as `model-b10c128.bin.gz`, is from the g170 training run ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), [network license](https://katagotraining.org/network_license/)). SHA-256: `1a8e05a4ea3fca20dab79410cbb566c760767fcdd2fa0b701cfe259a84cc8b04`.
- The engine includes third-party components from KataGo, Eigen, Emscripten/LLVM, zlib and Dawn WebGPU. License texts and notices are in [public/engine/licenses](public/engine/licenses/); source is available from the pinned KataGo fork, [Eigen](https://gitlab.com/libeigen/eigen), [Emscripten](https://github.com/emscripten-core/emscripten), [zlib](https://github.com/madler/zlib) and [Dawn](https://dawn.googlesource.com/dawn).

## Rebuild the engine

The bundled engine can be used without recompilation. To rebuild, activate an Emscripten environment (the original build used an Emscripten toolchain with the emdawnwebgpu port), install Eigen headers, then run:

```sh
EIGEN_INCLUDE_DIR=/path/to/eigen3 bash scripts/build-katago-official-wasm.sh
```

The script obtains the pinned upstream source, applies the included patch and builds the threaded engine. It replaces only the engine JS/WASM. Exact binary reproducibility across different compiler versions is not guaranteed.
