# いまのルール ⛳

## 共通のお題

- [この6,974字](reference/shinonome12.txt) ぴったりを収録。JIS X 0208の全角6,879字と、スペースから `~` までの半角ASCII 95字。
- 12pxで描いたとき、全角は12×12、半角は6×12の白黒ドット。送り幅はそれぞれ12pxと6px。上から10ドットのところがベースライン。
- ブラウザで使えるWOFF2を1本。文字と字形の対応表も含めて、ファイル丸ごとのバイト数を測るよ。外付けの字形や専用デコーダーは使わずにいこう。

## 可逆圧縮部門

12pxで描いた6,974字のドットと送り幅が東雲と全部一致したらクリア。**1バイトでも小さいほうが勝ち！**

部品を共有するもよし、並べ方で圧縮を効かせるもよし。

## 自由設計部門

読める範囲で、圧縮しやすい形を探そう。東雲をアレンジしても、イチから描いてもOK。

**採点は後で考えよう。** 容量、東雲から変わった字数やドット数、漢字の字形の重複は、今のところ参考記録。「未」と「末」が1ドット違っても、見分けやすいかは読んでみないとわからないよね。

## 提出してみる

フォークしたリポジトリに、たとえば `entries/lossless/MyFont.woff2` か `entries/freestyle/MyFont.woff2` を追加。作品名には日本語、英数字、空白、ハイフン、アンダースコア、ピリオドが使えるよ。ほかの作品と被らない名前をつけてね。

`KantoYamamoto/japanese-font-golf` の `main` にPRを出したら、あとは自動。どうやって削ったか、PRにひとこと添えてくれるとうれしい！

PRの **Checks** から実行の詳細を開くか、[Actions](https://github.com/KantoYamamoto/japanese-font-golf/actions) で自分の実行を選んで **Summary** に進むと結果が見られるよ。マージ後に[作品一覧](README.md#エントリー一覧)も自動更新。

## 手元で測る

[環境準備](README.md#手元で作り直す) を済ませたら、部門に合わせてどちらかを実行。ファイル名は自分のものに変えてね。

```sh
.venv/bin/python tools/check.py lossless entries/lossless/MyFont.woff2
.venv/bin/python tools/check.py freestyle entries/freestyle/MyFont.woff2
```

WOFF2を展開してFreeTypeで1字ずつ描き、収録文字、幅、枠からのはみ出し、中間色をチェック。可逆では原本とずれた最初の文字、自由では差分の集計とJIS第1・第2水準の漢字6,355字の重複を表示するよ。仕上げにブラウザでも読んでみよう。

## 原本をのぞいてみる

[原本](reference/shinonome12.txt) は1行にUnicodeの符号位置と16進のドット列。左上から右へ、行ごとに上から下へ、黒が1。上位ビットから隙間なしで詰めています。

元データから作るなら、[固定版のZIP](https://codeload.github.com/code4fukui/shinonome-font/zip/053b21e0a11ef5799c1ea3cefc374763add80617) を保存して `.venv/bin/python tools/extract.py ダウンロードしたファイル.zip` を実行。`reference/` の3ファイルを更新します。ふだんは同梱分だけで遊べるよ。
