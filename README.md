# SiR Web Battle Simulator

Sister in Ruina の戦闘を参考にした、カード・敵・遭遇のアイデア検証用 React + TypeScript プロジェクトです。ローカルの Godot プロジェクトからカードデータと画像を取り込み、本体の初期デッキと Chapter 1 Battle 01 を参照戦闘として再現します。

## 起動

```powershell
npm install
npm run dev
```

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

現在は全92カードを登録し、共通効果として推定できたカードのみを再生可能にします。未対応のカードはデータ・カード図鑑・デッキ編集画面では表示されますが、戦闘では「未実装」と明示されます。

## 構成

- タイトル画面
- 本体初期値による参照戦闘（HP 40、Lust 80、Mana 3、手札5枚、上限6枚）
- Wayward + Mercenary の参照遭遇
- Godot画像を利用したカード、敵、戦闘背景、UI
- デッキ編集画面（ローカルストレージに保存）
- 全92カードのデータ確認画面

## 実装構成

- `src\game\types.ts`: カード、敵、戦闘状態の型
- `src\game\engine.ts`: 山札、手札、効果、敵ターンの状態遷移
- `src\data\reference.ts`: 初期デッキと参照戦闘
- `src\data\catalog.generated.ts`: Godotから生成されたカードDB
- `scripts\import-godot-data.mjs`: Godotデータの変換と素材コピー
