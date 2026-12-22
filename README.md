# O1DR - Original 1 Day Routine

時刻に合わせて写真と文章をならべるだけで、1日のルーティン動画が作れて、公開できるサイト。登録なし・無料。

**サイト：https://kaikomziu.github.io/o1dr/**

- 制作：かるわか
- **AI（Claude Code）で作成**

## 手元で動かす
```
python -m http.server 5545
```
`http://localhost:5545` を開く。公開は本物のサーバーにつながる。`js/config.js` の URL を空にすると、その端末の中だけの「おためしモード」になる。

## 自分のサーバーにつなぐ
1. Supabase で `supabase/schema.sql` を流す
2. `js/config.js` に URL と publishable key を入れる（secret key は入れない）

## 使っているもの
- [mp4-muxer](https://github.com/Vanilagy/mp4-muxer)（MIT、`vendor/` に同梱）
- Zen Kaku Gothic New、Gabarito（SIL OFL、Google Fonts から読み込み）
- BGM はプログラムで合成したもの。素材は使っていない
