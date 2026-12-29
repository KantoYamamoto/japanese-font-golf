# Japanese Font Golf ⛳

**日本語6,974字を、どこまで小さなフォントに詰め込める？**

使うのはブラウザでそのまま読めるWOFF2。1バイト削れたらガッツポーズ！

## エントリーする

1. このリポジトリをフォークして、出たい部門のフォルダに `.woff2` を1本追加。
   - **可逆圧縮** → [entries/lossless/](entries/lossless/)　東雲の12ドットを全部そのままに。小さい順に並べるよ。
   - **自由設計** → [entries/freestyle/](entries/freestyle/)　読める範囲で字形から工夫しよう。今は計測だけで、採点はお楽しみに。
2. `main` 宛てにプルリクエスト（PR）を出すと、GitHub Actions が自動で計測。
3. PRの **Checks** から実行の詳細を開いて **Summary** を見よう。マージ後は下の表も自動で更新されるよ。

[お題とルール](RULES.md) ・ [これまでの計測](https://github.com/KantoYamamoto/japanese-font-golf/actions)

## エントリー一覧

<!-- scores:start -->

### 可逆圧縮部門

| 順位 | 作品 | WOFF2 | 12pxでの照合 |
| ---: | --- | ---: | --- |
| 1 | [`Sonomama12`](entries/lossless/Sonomama12.woff2) | 107,136 B | 6,974字一致 |

### 自由設計部門

まだ採点なし。ファイル名順に参考値を掲載中。

| 作品 | WOFF2 | 変更した文字 | 変更したドット | 漢字の字形重複 |
| --- | ---: | ---: | ---: | ---: |
| [`Tsumetsume12`](entries/freestyle/Tsumetsume12.woff2) | 105,536 B | 4,919字 | 9,019 | 0組 |

<!-- scores:end -->

## 最初の2作品で遊ぶ

[**見本のHTMLをダウンロード**](https://raw.githubusercontent.com/KantoYamamoto/japanese-font-golf/main/index.html) して、保存した `index.html` をダブルクリック。コードが表示されたら、リンクを右クリックして「リンク先を保存」を選んでね。2書体とも入っているのでオフラインで遊べるよ。

- [そのまま12](entries/lossless/README.md) は、4×2ドットの部品をいろんな字で使い回す。[WOFF2](entries/lossless/Sonomama12.woff2) ・ [TTF](entries/lossless/Sonomama12.ttf)
- [つめつめ12](entries/freestyle/README.md) は、同じ部品をもっと使えるように漢字の角や線の端を少し変える。[WOFF2](entries/freestyle/Tsumetsume12.woff2) ・ [TTF](entries/freestyle/Tsumetsume12.ttf)

「ゴルフ場」の例文で **白・朝・球** を順に押すと、違いが1、2、3ドットと増えていくよ。「似た字」に切り替えて、12pxでも未と末、鳥と烏が見分けられるか試してみよう。

## 手元で作り直す

Python 3.11で動作確認済み。リポジトリのトップで実行してね。

```sh
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python build.py
.venv/bin/python tools/check.py
```

`build.py` は最初の2作品のWOFF2・TTFと見本の `index.html` を上書きするよ。自作フォントの[計測だけ](RULES.md#手元で測る)なら最初の2行で準備完了。全作品をまとめて測るなら `.venv/bin/python tools/score.py` でどうぞ。

## お題の出どころ

[東雲フォント](https://github.com/code4fukui/shinonome-font/tree/053b21e0a11ef5799c1ea3cefc374763add80617) の `12/kanjic` と `12/latin1` から [原本](reference/shinonome12.txt) を作りました。[作者一覧](reference/AUTHORS.txt) と [東雲のライセンス](reference/LICENSE.txt) も同梱。素敵なドットをありがとう！
