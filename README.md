# Japanese Font Golf

日本語6,974字を収録したフォントの容量を、4つの部門で比較します。GitHub Actionsが作品を自動で検査・計測します。

[**リーダーボードで好きな文章を試す**](https://kantoyamamoto.github.io/japanese-font-golf/) ・ [提出方法](#提出方法) ・ [ルール](RULES.md) ・ [計測履歴](https://github.com/KantoYamamoto/japanese-font-golf/actions)

[**ゆらぎかなで試し書き**](https://kantoyamamoto.github.io/japanese-font-golf/handwriting/) ・ [使い方と筆跡のしくみ](handwriting/lab/) ・ [旧版で硬筆・毛筆・速書きを比較](https://kantoyamamoto.github.io/japanese-font-golf/handwriting/compare.html#compare-all)

## 計測結果

容量は1 KBを1,000バイトとして表示します。

### ドット可逆圧縮部門

東雲12ドットの全画素と送り幅を保ちます。圧縮率の基準は、非圧縮のドットデータ（124.677 KB）です。

[![ドット可逆圧縮部門の順位、書体見本、ファイルサイズと圧縮率](https://kantoyamamoto.github.io/japanese-font-golf/lossless.svg)](https://kantoyamamoto.github.io/japanese-font-golf/#lossless)

### アウトライン可逆圧縮部門

BIZ UDゴシックの輪郭と送り幅を保ち、WOFF2と[独自形式（WASM）](RULES.md#独自形式の提出方法)を同じ順位表で比較します。独自形式は復元コードを含むファイル全体を計測します。圧縮率の基準は[基準版WOFF2](reference/Base.woff2)（1,015.436 KB）です。

[![アウトライン可逆圧縮部門の順位、書体見本、ファイルサイズと圧縮率](https://kantoyamamoto.github.io/japanese-font-golf/outline.svg)](https://kantoyamamoto.github.io/japanese-font-golf/#outline)

### 組み込み可逆圧縮部門

作業RAMを4 KiB（4,096バイト）以内に収め、Unicodeで指定した東雲12ドットの1字を復元します。全画素と送り幅を保ち、復元コードや索引を含むFlashの合計容量を競います。平均命令数は参考値です。

[![組み込み可逆圧縮部門の順位、書体見本、Flash合計と平均命令数](https://kantoyamamoto.github.io/japanese-font-golf/embedded.svg)](https://kantoyamamoto.github.io/japanese-font-golf/#embedded)

[組み込みの提出仕様](RULES.md#組み込み可逆圧縮部門) ・ [1字だけ復元する方法](entries/embedded/)

### 自由設計部門

元の書体や字形は自由です。作品名順に掲載し、順位は付けません。単字認識の正答率は文脈を考慮しない参考値です。

[![自由設計部門の書体見本、ファイルサイズと単字認識の正答率](https://kantoyamamoto.github.io/japanese-font-golf/freestyle.svg)](https://kantoyamamoto.github.io/japanese-font-golf/#freestyle)

[最新の計測結果と各作品のダウンロード](https://kantoyamamoto.github.io/japanese-font-golf/)

## 提出方法

| 部門 | 提出先と作品紹介 | 形式 |
| --- | --- | --- |
| ドット可逆圧縮 | [`entries/lossless/`](entries/lossless/) | WOFF2 |
| アウトライン可逆圧縮 | [`entries/outline/`](entries/outline/) | WOFF2 または WASM |
| 組み込み可逆圧縮 | [`entries/embedded/`](entries/embedded/) | BIN（Cortex-M0向け） |
| 自由設計 | [`entries/freestyle/`](entries/freestyle/) | WOFF2 |

1. リポジトリをフォークし、参加する部門のフォルダに1 MiB以下のファイルを1件だけ追加します。
2. ほかのファイルは変更せず、このリポジトリの `main` にプルリクエストを送ります。組み込み部門では、指定した1字だけを取り出す方法を説明欄に書いてください。
3. 管理者が差分を確認して計測を承認したら、[Actions](https://github.com/KantoYamamoto/japanese-font-golf/actions) の **Summary** で結果を確認できます。マージ後にリーダーボードと見本が更新されます。

## 書体の比較

表を選ぶとリーダーボードが開きます。最初は「朝6時、芝に光る露。」の見本画像を表示します。「この書体を読み込む」または「全書体を読み込む」を選ぶと、好きな文章を12・24・36・48・96・180pxで比較できます。「永」や「の」を180pxで表示すると、ドットと曲線の違いが分かります。

WASMの試し書きには輪郭と送り幅が一致する基準版、BINには全画素と送り幅が一致する「そのまま12」を使います。どちらも提出されたコードはブラウザで実行しません。[手元での復元と計測](RULES.md#ローカルでの計測)もできます。

初期2作品の[詳細見本のHTML](https://raw.githubusercontent.com/KantoYamamoto/japanese-font-golf/main/index.html) を保存してブラウザで開くと、1文字ずつドットの違いを拡大表示できます。

- [そのまま12](entries/lossless/README.md) は、東雲の字形を保ち、4×2ドットの部品を文字間で共有します。
- [つめつめ12](entries/freestyle/README.md) は、部品を共有しやすいように漢字の角や線の端を調整します。

[ローカルでの計測と再生成](RULES.md#ローカルでの計測) ・ [東雲フォントの作者一覧](reference/AUTHORS.txt) ・ [東雲フォントのライセンス](reference/LICENSE.txt) ・ [BIZ UDゴシックのライセンス](reference/OFL.txt)
