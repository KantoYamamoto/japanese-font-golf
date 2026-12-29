# 提出ルール

| 部門 | 字形の条件 | 計測結果 |
| --- | --- | --- |
| [可逆圧縮](entries/lossless/) | 東雲12ドットの全画素と送り幅を維持 | WOFF2のバイト数が小さい順。同じサイズは同順位 |
| [自由設計](entries/freestyle/) | 読みやすさを保ちながら字形を変更、または新規に設計 | ファイルサイズと字形の変化を参考値として掲載。採点方法は未定 |

## 共通条件

- [基準データ](reference/shinonome12.txt) と同じ6,974字を収録します。内訳はJIS X 0208の全角6,879字と、半角ASCII 95字（スペースから `~` まで）です。
- 12pxでの描画は白黒2値です。全角は12×12ドット、半角は6×12ドットで、送り幅はそれぞれ12pxと6pxです。ベースラインは上端から10pxの位置です。
- ブラウザで単独で使えるWOFF2を提出します。文字と字形の対応表を含むファイル全体のバイト数を測ります。

## 提出先

[提出方法](README.md#提出方法) に沿って、各部門のフォルダに作品を追加します。ファイル名から拡張子を除いた部分が作品名になります。同じ部門の既存作品と重ならない名前を使用してください。

| 部門 | ファイルの例 |
| --- | --- |
| 可逆圧縮 | `entries/lossless/MyFont.woff2` |
| 自由設計 | `entries/freestyle/MyFont.woff2` |

作品名には日本語、英数字、空白、ハイフン、アンダースコア、ピリオドが使えます。

## 自動計測の内容

WOFF2を展開し、FreeTypeで1文字ずつ描画します。収録文字、送り幅、枠からのはみ出し、中間色の有無を確認します。

可逆圧縮部門では、基準データと異なる最初の文字をエラーとして表示します。自由設計部門では、基準データから変わった文字数とドット数、JIS第1・第2水準の漢字6,355字で同じ形になったグループ数を集計します。読みやすさは自動判定の対象外です。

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

リーダーボードを手元で確認するには、`.venv/bin/python tools/score.py --site .preview` を実行し、`.preview/index.html` をブラウザで開きます。提出するのはWOFF2だけです。READMEの見本と公開ページはマージ後に自動生成されます。

## 初期作品の再生成

`build.py` は「そのまま12」「つめつめ12」のWOFF2とTTF、見本の `index.html` を上書きします。`tools/check.py` は両形式の描画結果を照合します。

```sh
.venv/bin/python build.py
.venv/bin/python tools/check.py
```

## 基準データ

[東雲フォント](https://github.com/code4fukui/shinonome-font/tree/053b21e0a11ef5799c1ea3cefc374763add80617) の `12/kanjic` と `12/latin1` を使用しています。各行はUnicodeの符号位置と16進数のドット列です。左上から行ごとに上位ビットから詰め、黒を1で表します。

基準データを再生成する場合は、[元のZIP](https://codeload.github.com/code4fukui/shinonome-font/zip/053b21e0a11ef5799c1ea3cefc374763add80617) を `shinonome.zip` として保存し、`.venv/bin/python tools/extract.py shinonome.zip` を実行します。通常の計測には同梱のデータを使用します。
