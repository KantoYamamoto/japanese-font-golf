# MinamoMNM

圧縮データと復元処理を1つのWebAssemblyモジュールに収める、[アウトライン可逆圧縮部門](../../RULES.md#独自形式の提出方法)の作例です。元のWOFF2と同じ輪郭、送り幅、文字対応を持つTTFを復元します。

| 内訳 | 容量 |
| --- | ---: |
| 輪郭の圧縮データ | 654.843 KB |
| 文字対応、送り幅、書体の情報、ヘッダー | 4.047 KB |
| 復元コード、WASMの構造、ライセンスなど | 18.105 KB |
| **提出ファイル全体** | **676.995 KB** |

## 復元して使う

[計測環境](../../RULES.md#ローカルでの計測)を準備し、リポジトリのルートで実行します。すでにある出力ファイルは上書きしません。

```sh
mkdir -p .preview
.venv/bin/python tools/check.py outline entries/outline/MinamoMNM.wasm --restore .preview/Minamo.ttf
```

`decode()` は64 MiBのメモリ内に2,977,692バイトのTTFを組み立て、先頭位置を返します。`size()` はバイト数を返します。復元中は原本、辞書ファイル、外部関数を使いません。採点プログラムは復元後に基準版と照合します。

## 圧縮の仕組み

[MNIST Lab](https://github.com/KantoYamamoto/mnist-lab/blob/4b62c929876f2ee03c8f1c4b1b9d57fcdd171f9d/model_size/technical.md) の、少量の情報から形を再構成する考え方を応用しました。

1. [文字情報の抽出](pack.py)で、各点への移動方向と曲線の制御点を表すフラグをまとめます。文字対応はUnicode順のビット列で記録します。
2. [区間の探索](src/search.cpp)で、移動方向とフラグが一致する5〜250点の区間を探します。参照先の指定と座標の予測誤差にかかる合計ビット数を見積もり、動的計画法で区間を選びます。
3. [圧縮と復元で共通の予測処理](src/model.h)が、線の伸縮率、曲線の接線、同じ文字の線の揃い方から次の座標を予測します。1,000単位の位置を2,048単位に換算した付近に点が集まりやすい性質も使います。算術符号で実際の座標を指定するため、丸め誤差は残りません。
4. [復元器](src/decoder.cpp)は復元した点と書体情報から、文字対応表、輪郭、送り幅を含むTTFを生成します。

## 提出ファイルを再生成する

この作例は[Minamo.woff2](../../entries/outline/Minamo.woff2)専用です。リトルエンディアンのCPU、Python 3.11、Apple Clang 21（C++17、`#embed`、wasm32対応）で確認しました。使用するコンパイラによっては生成するWASMのサイズや構造が変わります。

```sh
.venv/bin/python tools/minamo_mnm/pack.py entries/outline/Minamo.woff2 .preview/Minamo.mnm
.venv/bin/python tools/minamo_mnm/build.py .preview/Minamo.mnm --output .preview/MinamoMNM.wasm
.venv/bin/python tools/check.py outline .preview/MinamoMNM.wasm
```

`build.py` は中間ファイルと復元後のTTFをそれぞれSHA-256で照合します。採点対象は生成したWASMの1ファイルです。

書体には [SIL Open Font License 1.1](../../reference/OFL.txt) が適用されます。

Copyright 2022 The BIZ UDGothic Project Authors (https://github.com/googlefonts/morisawa-biz-ud-gothic)
