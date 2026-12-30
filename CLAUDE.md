# CLAUDE.md — OpenGantt Enhanced 開発メモ

Obsidian プラグイン。OpenGantt（upstream: https://github.com/jebbycodes/OpenGantt）のフォーク。
`git remote upstream` を追加して `git fetch upstream` → マージで元の変更を取り込める構成を保つこと。

## 構成
- `src/main.js` — プラグイン本体。`GanttBlock`（1 チャート = 1 MarkdownRenderChild）と `EpqGanttPlugin`。
  - 編集はすべて `GanttBlock.edit(mutator)` 経由：`canonWithIds` → mutator → `patchSource` → `plugin.saveBlock` → Undo 履歴。
  - チャートごとの表示状態は `plugin.views[viewKey]`（`data.json` の `views`）。キーは `ノートパス#n`（n = ノート内のチャート順）か `ノートパス#id:<id>`。
  - 保存後に Obsidian が作り直す新しいブロックへは `putCarry/takeCarry` で選択・スクロール・名前変更待ちなどを引き継ぐ。
- `src/settings.js` — プラグイン全体の設定（既定値・上限・設定タブ）。
- `src/i18n.js` — 全 UI 文字列（`en` / `ja`）と日付書式。文字列は必ずここに追加し、両言語・同じ `{変数}` にする（`test/i18n.test.mjs` が検査）。
- `src/holidays.js` — 日本の祝日計算と会社休日の解析。表示専用（日付計算に使わない）。
- `src/patch.js` — 元の YAML テキストを保ったまま変更行だけ書き換える。検証に失敗したら `dumpYaml` で整形し直す（`exact: false`）。
- `src/chart.js` — 描画（HTML + SVG）。ドラッグ・名前変更・行ドラッグなどの操作はコールバック（`ctx.onBarDrag` 等）で main.js に返す。
- `src/lanes.js` — 予定・実績・進捗の並べ方（表示モード・バーの位置）、遅延／期限超過の判定、予定との差。DOM なしの純粋関数で、画面（chart.js）と出力（export.js）の両方が使う。進捗率は入力値だけを使い、日程から計算しない。
- `src/serialize.js` — 正規化データと `ops`（追加・削除・移動など）。`src/model.js` — YAML → タスク。
- `src/themes.js` / `src/styles.css` — テーマ。CSS 変数 `--og-*`（UI）、`--tsg-*`（チャート）、`--oge-*`（Enhanced 追加分）。
- `app/` `src-tauri/` `build-app.mjs` — 元のスタンドアロン版。**保守対象外**（upstream とのマージ用に残している）。

## コマンド
- `npm test` — 単体テスト（node のみ）
- `npm run build` — `main.js` / `styles.css` を生成（`manifest.json` の version は package.json から同期）
- `npm run test:e2e` — Chromium で実際のプラグインコードを動かす E2E。`test/browser/harness/obsidian-stub.js` は Obsidian API の代替であり、**Obsidian 本体での動作確認ではない**。
- `npm run check` — バージョン・ID の整合チェック

## 守ること
- ` ```gantt ` の YAML 書式・未知キーの保持・ブロック外を変更しないことを崩さない。
- 新しい UI 文字列は i18n.js へ。YAML キーは翻訳しない。
- リスナーは `registerDomEvent` / 自前で解除。`onunload` で DOM・style 要素・タイマーを片付ける。
- リリース：version を package.json / manifest.json / versions.json / CHANGELOG.md で揃えて `main` にマージすると自動で公開される（`.github/workflows/release.yml`。同じ番号のタグの push・手動実行でも可）。BRAT は Release の番号で更新を判定するため、利用者に届けたい変更では必ず version を上げる。
- 実機（Obsidian）で確認していないことを確認済みと書かない。
