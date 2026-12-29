# 提出ルール

| 部門 | 字形の条件 | 計測結果 |
| --- | --- | --- |
| [可逆圧縮](entries/lossless/) | 東雲12ドットの全画素と送り幅を維持 | WOFF2のバイト数が小さい順。同じサイズは同順位 |
| [自由設計](entries/freestyle/) | 元の書体は自由。新規設計も可 | ファイルサイズと単字認識の正答率を掲載。順位なし |

## 共通条件

- [基準データ](reference/shinonome12.txt) と同じ6,974字を収録します。内訳はJIS X 0208の全角6,879字と、半角ASCII 95字（スペースから `~` まで）です。
- 12pxでの描画は白黒2値です。全角は12×12ドット、半角は6×12ドットで、送り幅はそれぞれ12pxと6pxです。ベースラインは上端から10pxの位置です。
- ブラウザで単独で使える1 MiB（1,048,576バイト）以下のWOFF2を提出します。文字と字形の対応表を含むファイル全体のバイト数を測ります。

## 提出先

[提出方法](README.md#提出方法) に沿って、各部門のフォルダに作品を追加します。ファイル名から拡張子を除いた部分が作品名になります。同じ部門の既存作品と重ならない名前を使用してください。

| 部門 | ファイルの例 |
| --- | --- |
| 可逆圧縮 | `entries/lossless/MyFont.woff2` |
| 自由設計 | `entries/freestyle/MyFont.woff2` |

1件の提出用PRで追加できるのは、新しい通常ファイル1件です。既存作品の変更や削除、他のファイルの追加は含めないでください。

作品名には日本語、英数字、空白、ハイフン、アンダースコア、ピリオドが使えます。

## 自動計測の内容

フォークからの提出は、管理者が実行を承認した後に差分全体を確認し、提出先の採点コードで計測します。ネットワークから隔離した環境で、1作品あたり60秒、メモリのアドレス空間は1 GiBを上限とします。

WOFF2を展開し、FreeTypeで1文字ずつ描画します。収録文字、送り幅、枠からのはみ出し、中間色の有無を確認します。

### 圧縮率

可逆圧縮部門では、12pxでの字形と送り幅が全字一致した作品だけを掲載します。不一致がある場合は、最初の該当文字を検査ログに表示します。

**圧縮率 = WOFF2全体のバイト数 ÷ 124,677 bytes × 100**。数値が小さいほど小容量です。

基準は、全角6,879字と半角95字の白黒画像を1画素1ビットで隙間なく詰めた容量です。全角は1字18 bytes、半角は9 bytesで、合計は `6,879 × 18 + 95 × 9 = 124,677 bytes` です。基準には文字コード表やヘッダーを含めず、提出ファイルには両方を含めます。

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
.venv/bin/python tools/check.py freestyle entries/freestyle/MyFont.woff2
```

リーダーボードを手元で確認するには、`.venv/bin/python tools/score.py --site .preview` を実行し、`.preview/index.html` をブラウザで開きます。提出するのはWOFF2だけです。マージ後に公開ページとREADME用の集計表を同時に生成します。READMEの画像はキャッシュのため反映が遅れる場合があります。

外部から受け取ったフォントは、信頼できる採点コードと隔離された環境で扱ってください。ローカルのPython環境とCIでFreeTypeのバージョンが異なる場合は、[CIと同じ環境での計測](.github/ci/README.md)もできます。

## 初期作品の再生成

`build.py` は「そのまま12」「つめつめ12」のWOFF2とTTF、見本の `index.html` を上書きします。`tools/check.py` は両形式の描画結果を照合します。

```sh
.venv/bin/python build.py
.venv/bin/python tools/check.py
```

## 基準データ

[東雲フォント](https://github.com/code4fukui/shinonome-font/tree/053b21e0a11ef5799c1ea3cefc374763add80617) の `12/kanjic` と `12/latin1` を使用しています。各行はUnicodeの符号位置と16進数のドット列です。左上から行ごとに上位ビットから詰め、黒を1で表します。

基準データを再生成する場合は、[元のZIP](https://codeload.github.com/code4fukui/shinonome-font/zip/053b21e0a11ef5799c1ea3cefc374763add80617) を `shinonome.zip` として保存し、`.venv/bin/python tools/extract.py shinonome.zip` を実行します。通常の計測には同梱のデータを使用します。
