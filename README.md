# SiR Web Battle Simulator

Sister in Ruina の戦闘を参考にした、カード・敵・遭遇のアイデア検証用 React + TypeScript プロジェクトです。ローカルの Godot プロジェクトからカードデータと画像を取り込み、本体の初期デッキと Chapter 1 Battle 01 を参照戦闘として再現します。

## 起動

```powershell
npm install
npm run dev
```

修道女の立ち絵は、開発版と公開ビルドの両方で初期衣装の待機アニメーションを再生します。Spine アセットは `public/assets/game/characters/sister/spine4/` にあり、ビルド時に同じ相対パスでコピーされます。Google AI Studio へ取り込む場合も、`public` フォルダーを含めてください。ビルド環境から Godot プロジェクトにアクセスする必要はありません。

Spine Runtimes の著作権表示とライセンスは、タイトル画面のリンクと [配布用ライセンス](public/licenses/Spine-Runtimes-LICENSE.txt) で確認できます。

## ビルド

```powershell
npm run build
```

## Godotデータの再取り込み

元プロジェクトが `..\SIRNekoChatMod\Sister in Ruina` にある場合:

```powershell
npm run import:godot
```

別の場所にある場合はパスを渡します。

```powershell
node scripts\import-godot-data.mjs "D:\path\to\Sister in Ruina"
```

Godot のカードを、デッキ編集で選べるカード、戦闘中に生成されるカード、戦闘で使用できないアイテムに分けて取り込みます。戦闘専用の生成カードは図鑑やデッキ編集に表示されません。戦闘で使用できないアイテムは図鑑で確認できます。

## 構成

- タイトル画面
- 本体初期値による参照戦闘（HP 40、Lust 80、Mana 3、手札5枚、上限6枚）
- 原作第1章の遭遇選択（戦闘 01〜23）
- Godot画像を利用したカード、敵、戦闘背景、UI
- デッキ編集画面（ローカルストレージに保存）
- カードのデータ確認画面

## 実装構成

- `src\game\types.ts`: カード、敵、戦闘状態の型
- `src\game\engine.ts`: 山札、手札、効果、敵ターンの状態遷移
- `src\data\reference.ts`: 初期デッキと参照戦闘
- `src\data\catalog.generated.ts`: Godotから生成されたカードDB
- `scripts\import-godot-data.mjs`: Godotデータの変換と素材コピー

## 遭遇 Mod

「Mod」画面の「サンプルを保存」で、コウモリ、トビウオ、オリジナルの鐘殻ガニの3遭遇と画像を含む ZIP を入手できます。「Mod を読み込む」で登録し、「有効」にすると遭遇一覧に追加されます。戦闘には現在編集中のデッキを使用します。ZIP と有効状態はブラウザーに保存されます。

- ZIP の直下に `manifest.json` と `encounters.json` を置きます。`manifest.json` の必須項目は `formatVersion: 2`、`id`、`name` です。`version`、`author`、`description` は任意です。新しい Mod には固有の `id` を指定してください。
- `encounters.json` のルートに `enemies` と `encounters` を置きます。
- `enemies` に敵の能力値・初期状態・行動を定義します。`encounters[].enemies` の各要素は、同じ Mod の敵 ID を `enemy` で参照し、`position` や `initialActionIndex` で配置・初手を指定します。
- 行動には攻撃、淫欲、防御、状態付与、逃走を使えます。初期状態や行動からは内蔵の状態 ID を参照できます。
- 独自の画像は ZIP の `assets/` に PNG・JPEG・WebP として入れ、`image` または `background` に `assets/my-enemy.webp` のような ZIP 内の相対パスを指定します。画像のパスには英数字、ハイフン、アンダースコアを使用できます。内蔵画像は `/assets/game/` で始まるパスでも指定できます。
- ZIP の上限は 24 MiB、読み込むファイルの展開時合計は 48 MiB、JSON 各ファイルは 512 KiB です。
- 敵の行動の `sound` には、アプリに収録済みの効果音（例: `/assets/game/music src/monster sfx/guard.ogg`）を指定できます。`soundAtWindup: true` で行動の予備動作に合わせて再生します。ZIP に入れた独自音声は現行形式では読み込みません。

AI 向けの制作手順は [Mod Authoring Guide (English)](docs/mod-authoring.md) を参照してください。
