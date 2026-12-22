# O1DR の解説（作業前に読む）

素の HTML/CSS/JS（ES modules・ビルドなし）。プレビューは launch.json の "o1dr"（localhost:5545）。

## ファイル
| 場所 | 役割 |
|---|---|
| `js/sky.js` | 時刻→空の色。サイトと動画の見た目の芯。時刻の並べ替え（1日のはじまり）もここ |
| `js/render.js` | `drawFrame(ctx,W,H,p,imgs,t)` が1コマを描く。プレビュー・公開ページ・書き出しは全部これを使う |
| `js/exporter.js` | mp4 書き出し（WebCodecs → だめなら MediaRecorder） |
| `js/music.js` | BGM の合成 |
| `js/player.js` | 再生機 |
| `js/editor.js` / `js/finish.js` | 編集画面 / 「動画にする」「公開する」の小窓 |
| `js/app.js` | 画面切りかえ、トップ、公開ページ |
| `js/photo.js` | EXIF の撮影時刻、縮小（位置情報はここで消える） |
| `js/store.js` | IndexedDB。`routines`＝手元の作品、`local`＝おためし公開 |
| `js/cloud.js` | 公開。`mode` は cloud / local（localhost）/ off |
| `js/pwa.js` / `sw.js` | アプリとして入れる案内 / オフライン用のキャッシュ。JS を足したら `sw.js` の一覧にも足す |
| `supabase/schema.sql` | 表・関数・写真置き場の規則。`tools/test-sql.mjs` で確かめる |

## 公開先
- サイト：https://kaikomziu.github.io/o1dr/ （GitHub `kaikomziu/o1dr` の main を push すると反映）
- Supabase：共有プロジェクト `kifnzvktwbomxthzvvgy` の `o1dr_*` とバケット `o1dr`。ほかのサイトと同居なので、ほかの表にさわらない
- 通報でかくれた作品は `o1dr_routines.status = 'hidden'`。もどすときは 'live' にする
- バージョンは `js/version.js`・`sw.js`・`CHANGELOG.md` の3か所

## 決めごと
- 公開で送るのは文章と縮めた写真だけ。見る人のブラウザで描くので動画ファイルは置かない（容量と通信量の節約）
- 動画の見た目を足すときは `STYLES` と `LAYOUT` の両方。`style`・`size`・`music` の名前は英小文字12字まで（SQL の検査）
- 文字数・個数の上限は画面側と SQL 側の両方にある（題30・名前20・文章140・24個・15秒）
- 自分の曲は公開しない（権利のため）
- 利用者の文章は `h()` で入れる。`innerHTML` に入れない
- 色：紺 `#14213d`・太陽の黄 `#ffc21a`・紙 `#f3f6f9`＋時刻の空の色
