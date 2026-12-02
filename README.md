# 反則囲碁。

[English](README.en.md) · [ゲームを遊ぶ](https://games.kikuta.dev/unfair-go/)

黒だけが反則技を使える囲碁ゲーム。連打や爆弾、寝返りなどを使って、KataGoに挑戦できます。

AIはWebAssemblyでブラウザ内で動きます。対局・戦績・棋譜は端末内に保存され、サーバーへの送信やアクセス解析はありません。

## 起動

Node.js（22以上）とPython 3が必要です。

```sh
git clone https://github.com/kikutadev/unfair-go.git
cd unfair-go
npm ci
npm run serve
```

ブラウザで http://localhost:4178/ を開いてください。サーバーはマルチスレッドWASMに必要なCOOP/COEPヘッダーを設定します。AIモデルとビルド済みWASMは同梱されているため、別途AIの導入は不要です。

```sh
npm test
```

ゲーム本体は `src/`（TypeScript）にあります。HTML・CSS・WASMなどは `public/` にあり、`npm run build` でTypeScriptをJavaScriptへ変換します。

## ライセンス

ゲーム本体は [MIT](LICENSE)。KataGoと関連ライブラリはそれぞれのライセンスに従います。[外部ライセンス・AIエンジンの再ビルド](THIRD_PARTY_NOTICES.md) を参照してください。
