# アウトライン可逆圧縮部門

WOFF2と、圧縮データ・復元コードを1ファイルに収めたWASMを[同じ基準](../../RULES.md#アウトライン可逆圧縮部門)で計測します。

## MinamoMNM（独自形式）

[みなも](#みなも)の6,974字を **676.995 KB** のWASMにまとめました。復元コード、文字対応表、ライセンスを含む容量です。基準版から33.33%、みなものWOFF2から31.68%削減しています。

点の移動方向や曲線の制御点が似ている区間を、すでに復元した輪郭の中から探します。線の長さや傾きから次の点を予測し、予測と実際の位置の差も記録します。全543,087点を元の順序と座標で復元します。

[生成コード](../../tools/minamo_mnm/) ・ [復元方法と再生成手順](../../tools/minamo_mnm/README.md)

## みなも

[BIZ UDゴシック Regular 1.051](https://github.com/googlefonts/morisawa-biz-ud-gothic/tree/18934af56b9c003ca58c54bffbf226848cb11032) の6,974字を使い、輪郭と送り幅を保ったまま、[基準版](../../reference/Base.woff2) の1,015.436 KBから24.568 KB（2.42%）削減しました。

### 圧縮方法

- 字形をUnicode順に並べ、文字コードと字形の対応表を[最大64字ずつ](../../tools/block_cmap.py)に分けました。各区間で1から始まる小さな番号を繰り返し使えます。
- 全字で左余白が輪郭の左端の座標と一致するので、WOFF2の標準機能を使って左余白を輪郭から復元します。

[WOFF2（990.868 KB）](Minamo.woff2) ・ [生成コード](../../tools/build_minamo.py) ・ [計測結果](../../README.md#計測結果)

### 再生成

[計測環境](../../RULES.md#ローカルでの計測) を準備し、リポジトリのルートで実行します。

```sh
mkdir -p .preview
curl -fL https://raw.githubusercontent.com/googlefonts/morisawa-biz-ud-gothic/18934af56b9c003ca58c54bffbf226848cb11032/fonts/ttf/BIZUDGothic-Regular.ttf -o .preview/BIZUDGothic-Regular.ttf
.venv/bin/python tools/build_minamo.py .preview/BIZUDGothic-Regular.ttf
.venv/bin/python tools/check.py outline .preview/Minamo.woff2
```

生成コードは原本のSHA-256を確認し、出力する2書体の輪郭と送り幅を原本と照合します。基準版とみなもはどちらも横書き用で、縦書きや字組みの情報、ヒンティング命令は除いています。出力先は `.preview/` です。`--output-dir` で変更できます。

### ライセンス

基準版、みなも、MinamoMNMはBIZ UDゴシックを改変した書体です。これらの書体に [SIL Open Font License 1.1](../../reference/OFL.txt) が適用されます。

Copyright 2022 [The BIZ UDGothic Project Authors](https://github.com/googlefonts/morisawa-biz-ud-gothic)
