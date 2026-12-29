# 単字認識器 v1

自由設計部門の書体を、共通の条件で比較するための参考値です。文脈や読み手の経験、書体の好みは扱いません。学習に使った書体に近い字形が有利になる場合があります。

## 判定方法

1. 提出されたWOFF2を12pxで1文字ずつ描画します。送り幅に応じて半角と全角の候補を分けます。白紙の画像は幅6pxなら半角スペース、12pxなら全角スペースと判定します。
2. 字形の大きさをそろえ、輪郭の方向と文字枠内の位置を数値化します。[固定モデル](ocr-v1.npz) で候補ごとのスコアを求め、最も高い1字を予測します。最高点が同じ候補が複数あれば不正解とします。
3. 予測後に正解の文字コードと照合し、正解数を6,974で割ります。正解の文字コードや前後の文字は認識器に入力しません。

例えば全角の「Ａ」とギリシャ文字の「Α」が同じ形なら、文脈のない認識器では区別できません。人が読める文字でも誤判定が生じます。

## 学習に使用した書体

4書体の各6,974字から共通の特徴を学習しました。東雲からは対象の文字コード一覧だけを使っています。東雲の字形とエントリー作品は学習に含めていません。

| 書体 | 描画サイズ | 入手先 |
| --- | ---: | --- |
| JF Dot K12 | 12px | [自家製ドットフォント 20150527](https://ftp.jaist.ac.jp/pub/sourceforge.jp/users/8/8542/jfdotfont-20150527.zip) |
| JF Dot M+ 12 | 12px | 同上 |
| BIZ UDゴシック Regular | 24px | [Morisawa](https://github.com/googlefonts/morisawa-biz-ud-gothic/tree/18934af56b9c003ca58c54bffbf226848cb11032) |
| DotGothic16 Regular | 16px | [Fontworks](https://github.com/fontworks-fonts/DotGothic16) |

## 再現手順

通常の計測は同梱モデルのSHA-256を確認して実行します。モデルや学習用フォントのダウンロードは不要です。

モデルを再生成する場合は、[Python環境を準備](../RULES.md#ローカルでの計測) した後、リポジトリのルートから次を実行します。生成先は検証用の `.preview/` です。

```sh
mkdir -p .preview
curl -fL https://ftp.jaist.ac.jp/pub/sourceforge.jp/users/8/8542/jfdotfont-20150527.zip -o .preview/jfdotfont.zip
curl -fL https://raw.githubusercontent.com/googlefonts/morisawa-biz-ud-gothic/18934af56b9c003ca58c54bffbf226848cb11032/fonts/ttf/BIZUDGothic-Regular.ttf -o .preview/BIZUDGothic-Regular.ttf
curl -fL https://raw.githubusercontent.com/google/fonts/d50d12f162efc7bde4ce60f64b03949c56c9f317/ofl/dotgothic16/DotGothic16-Regular.ttf -o .preview/DotGothic16-Regular.ttf
.venv/bin/python tools/train_ocr.py .preview .preview/ocr-v1.npz
```

[学習コード](../tools/train_ocr.py) は4書体のハッシュを確認し、同じ文字の書体間のばらつきを使って特徴量を補正します。各文字の平均から線形分類器を作り、重みを8ビットに量子化します。実行環境で再学習の結果に差が出ても、公開の計測には常に同じ[認識コード](../tools/recognize.py) と同梱モデルを使います。
