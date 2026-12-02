# Unfair Go

[日本語](README.md) · [Play the original game](https://games.kikuta.dev/unfair-go/)

A Go game where only Black can cheat. Use extra moves, bombs, stone conversion and other unfair powers to challenge KataGo.

The AI runs locally in your browser via WebAssembly. Matches, records and replays are stored on your device. This standalone edition has no analytics or uploads.

## Run locally

Requires Node.js 22+ and Python 3.

```sh
git clone https://github.com/kikutadev/unfair-go.git
cd unfair-go
npm ci
npm run serve
```

Open http://localhost:4178/ in your browser. The server sets the COOP/COEP headers required by threaded WebAssembly. The prebuilt engine and model are included.

```sh
npm test
```

TypeScript sources are in `src/`; HTML, CSS and runtime assets are in `public/`. Run `npm run build` to compile TypeScript.

## License

The original game code is [MIT](LICENSE). KataGo and its dependencies retain their own licenses. See [third-party notices and engine rebuild instructions](THIRD_PARTY_NOTICES.md).
