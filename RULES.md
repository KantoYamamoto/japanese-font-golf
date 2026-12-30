# 提出ルール

| 部門 | 字形の条件 | 提出例 |
| --- | --- | --- |
| [ドット可逆圧縮](entries/lossless/) | 東雲12ドットの全画素と送り幅を維持 | `entries/lossless/MyFont.woff2` |
| [アウトライン可逆圧縮](entries/outline/) | BIZ UDゴシックの輪郭と送り幅を維持 | `entries/outline/MyFont.woff2` または `entries/outline/MyFont.wasm` |
| [自由設計](entries/freestyle/) | 元の書体や字形は自由。新規設計も可 | `entries/freestyle/MyFont.woff2` |

容量は1 KBを1,000バイトとして小数第3位まで表示します。順位と圧縮率は実際のバイト数で計算します。

2つの可逆圧縮部門は、部門ごとに提出ファイルの容量が小さい順に並べます。同じサイズは同順位です。自由設計部門は作品名順で、順位を付けません。

## 共通条件

- [文字一覧](reference/shinonome12.txt) の各行の先頭にあるUnicodeの符号位置と同じ6,974字を収録します。JIS X 0208の6,879字と、半角ASCII 95字（スペースから `~` まで）です。
- ファイルは1 MiB（1,048,576 bytes）以下です。文字と字形の対応表を含むファイル全体のバイト数を測ります。
- 全部門でブラウザが直接読み込めるWOFF2を受け付けます。アウトライン可逆圧縮部門では、[独自形式](#独自形式の提出方法)も同じ順位表に載ります。
- [提出方法](README.md#提出方法) に沿って、1件のPRにつき新しい作品を1ファイルだけ追加します。ほかのファイルは変更しません。
- 拡張子を除いたファイル名が作品名になります。日本語、英数字、空白、ハイフン、アンダースコア、ピリオドを使用できます。同じ部門の既存作品と重ならない名前を選んでください。

## 自動計測の内容

フォークからの提出は、管理者が差分を確認して実行を承認した後、提出先の採点コードで計測します。ネットワークから隔離した環境で、1作品あたり60秒、メモリのアドレス空間は1 GiBを上限とします。

### ドット可逆圧縮部門と自由設計部門

FreeTypeで1文字ずつ12pxの白黒2値で描画します。全角は12×12ドット、半角は6×12ドットで、送り幅はそれぞれ12pxと6pxです。ベースラインは上端から10pxの位置です。枠からはみ出す画素や中間色があれば不合格です。

ドット可逆圧縮部門では、[東雲12ドット](reference/shinonome12.txt)と全字の画素と送り幅が一致することも確認します。

### アウトライン可逆圧縮部門

[基準版WOFF2](reference/Base.woff2) を使います。12pxの白黒2値という条件はありません。提出されたWOFF2と、独自形式から復元したフォントのどちらも、次の項目を[採点コード](tools/outline.py)で比較します。

- 全6,974字の輪郭点の座標と順序、輪郭の区切りと外接矩形、曲線の制御点を示すフラグ
- 文字ごとの横方向の送り幅と左余白。記号の「¢」「£」「¬」「−」は基準版の半角幅を保ちます。
- 1 emあたりの座標単位と横書きの行の高さに関わる値

グリフの格納順や部品の共有方法は変更できます。複合グリフは部品を展開して照合します。部品側の送り幅を優先する `USE_MY_METRICS` は使用できません。すべての文字対応表（`cmap`）で同じUnicode文字を同じグリフに対応させてください。

ビットマップ、カラー、可変フォント、字形置換や位置調整、ヒンティングなど、別の描画を指定するデータは使用できません。

### 独自形式の提出方法

圧縮データ、辞書、復元コードなど、フォントの復元に必要なものを **1つのWebAssemblyファイル（`.wasm`）** にまとめます。圧縮アルゴリズムは自由です。順位はWASM全体のバイト数で決まります。復元したフォントの容量は加算しません。

[採点プログラム](tools/decoder.py) は外部からデータを渡さずに、次の3つのエクスポートを使います。

| 名前 | 型 | 役割 |
| --- | --- | --- |
| `memory` | WebAssemblyの線形メモリ | 復元したフォントを格納 |
| `decode` | `() -> i32` | フォントを復元し、メモリ内の先頭位置を返す |
| `size` | `() -> i32` | 復元後のフォントのバイト数を返す |

1. インポートのないWasm32モジュールを新しく用意します。WASI、外部ファイル、ネットワーク、基準フォントは使えません。
2. `decode()`、`size()` の順に1回ずつ呼び出します。指定範囲には8 MiB以下の静的なTrueTypeフォント（TTFまたはWOFF2）を格納してください。
3. 取り出したフォントは通常のWOFF2と同じ条件で照合します。復元エラーや1字でも不一致があれば失格です。

実行環境は [Wasmtime](https://github.com/bytecodealliance/wasmtime-py) です。線形メモリは1個、最大128 MiB、テーブルは1個、最大65,536要素です。実行量の上限は初期化を含めて250,000,000,000 fuelです。スレッド、拡張SIMD（Relaxed SIMD）は使えません。全作品共通の時間・メモリ上限も適用します。

公開ページではWASMを実行せず、試し書きには同じ輪郭と送り幅を持つ基準版を使います。「WASMを保存」で提出ファイルをダウンロードできます。

### 圧縮率

圧縮率は **提出ファイル全体のバイト数 ÷ 部門の基準サイズ × 100** です。小さいほど容量を削減できています。

| 部門 | 基準サイズ | 内訳 |
| --- | ---: | --- |
| ドット可逆圧縮 | 124.677 KB | 1画素1ビットの白黒データ。全角6,879字 × 18 bytes ＋ 半角95字 × 9 bytes |
| アウトライン可逆圧縮 | 1,015.436 KB | BIZ UDゴシックの基準版WOFF2全体 |

### 単字認識の正答率

自由設計部門では、固定の[認識器 v1](reference/OCR.md)が正しく識別した文字数を6,974で割ります。半角・全角の空白も含め、1文字ずつ画像と送り幅だけで判定します。

**正答率は参考値です。** 文章の前後関係や読み手の慣れは反映されません。正答率による順位付けや合否判定は行わず、作品名順に表示します。

## ローカルでの計測

Python 3.11を使用します。リポジトリのルートで以下を実行します。

```sh
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python tools/score.py
```

1作品だけ計測する場合は、該当する部門のコマンドでファイル名を指定します。

```sh
.venv/bin/python tools/check.py lossless entries/lossless/MyFont.woff2
.venv/bin/python tools/check.py outline entries/outline/MyFont.woff2
.venv/bin/python tools/check.py freestyle entries/freestyle/MyFont.woff2
```

独自形式の計測と同時に復元したフォントを保存するには、`--restore` で新しいファイル名を指定します。出力形式に合わせて `.ttf` または `.woff2` を使います。計測のみの場合は `--restore` 以降を省略できます。

```sh
.venv/bin/python tools/check.py outline entries/outline/MyFont.wasm --restore MyFont.ttf
```

リーダーボードを手元で確認するには、`.venv/bin/python tools/score.py --site .preview` を実行し、`.preview/index.html` をブラウザで開きます。マージ後に公開ページとREADME用の集計表を同時に生成します。READMEの画像はキャッシュのため反映が遅れる場合があります。

外部から受け取ったフォントは、信頼できる採点コードと隔離された環境で扱ってください。ローカルのPython環境とCIでFreeTypeのバージョンが異なる場合は、[CIと同じ環境での計測](.github/ci/README.md)もできます。

## 初期作品の再生成

`build.py` は「そのまま12」「つめつめ12」のWOFF2とTTF、見本の `index.html` を上書きします。`tools/check.py` は両形式の描画結果を照合します。

```sh
.venv/bin/python build.py
.venv/bin/python tools/check.py
```

## 基準データ

### アウトライン

[基準版](reference/Base.woff2) は [BIZ UDゴシック Regular 1.051](https://github.com/googlefonts/morisawa-biz-ud-gothic/tree/18934af56b9c003ca58c54bffbf226848cb11032) の横書き用サブセットです。縦書き、字組み、ヒンティングの情報は取り除いています。[再生成手順](entries/outline/README.md) と [SIL Open Font License 1.1](reference/OFL.txt) を参照してください。基準版を利用して提出する際は、著作権表示とライセンス情報を保持してください。

Copyright 2022 The BIZ UDGothic Project Authors (https://github.com/googlefonts/morisawa-biz-ud-gothic)

### ドット

[東雲フォント](https://github.com/code4fukui/shinonome-font/tree/053b21e0a11ef5799c1ea3cefc374763add80617) の `12/kanjic` と `12/latin1` を使用しています。各行はUnicodeの符号位置と16進数のドット列です。左上から行ごとに上位ビットから詰め、黒を1で表します。

基準データを再生成する場合は、[元のZIP](https://codeload.github.com/code4fukui/shinonome-font/zip/053b21e0a11ef5799c1ea3cefc374763add80617) を `shinonome.zip` として保存し、`.venv/bin/python tools/extract.py shinonome.zip` を実行します。通常の計測には同梱のデータを使用します。
