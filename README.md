# Japanese Font Golf

日本語6,974字を収録したWOFF2の容量を、3つの部門で比較します。GitHub Actionsが作品を自動で検査・計測します。

[**リーダーボードで好きな文章を試す**](https://kantoyamamoto.github.io/japanese-font-golf/) ・ [提出方法](#提出方法) ・ [ルール](RULES.md) ・ [計測履歴](https://github.com/KantoYamamoto/japanese-font-golf/actions)

## 計測結果

容量は1 KBを1,000バイトとして表示します。

### ドット可逆圧縮部門

東雲12ドットの全画素と送り幅を保ちます。圧縮率の基準は、非圧縮のドットデータ（124.677 KB）です。

[![ドット可逆圧縮部門の順位、書体見本、ファイルサイズと圧縮率](https://kantoyamamoto.github.io/japanese-font-golf/lossless.svg)](https://kantoyamamoto.github.io/japanese-font-golf/#lossless)

### アウトライン可逆圧縮部門

BIZ UDゴシックの輪郭と送り幅を保ちます。圧縮率の基準は、横書き用の6,974字を収録した[基準版WOFF2](reference/Base.woff2)（1,015.436 KB）です。

[![アウトライン可逆圧縮部門の順位、書体見本、ファイルサイズと圧縮率](https://kantoyamamoto.github.io/japanese-font-golf/outline.svg)](https://kantoyamamoto.github.io/japanese-font-golf/#outline)

### 自由設計部門

元の書体や字形は自由です。作品名順に掲載し、順位は付けません。単字認識の正答率は文脈を考慮しない参考値です。

[![自由設計部門の書体見本、ファイルサイズと単字認識の正答率](https://kantoyamamoto.github.io/japanese-font-golf/freestyle.svg)](https://kantoyamamoto.github.io/japanese-font-golf/#freestyle)

[最新の計測結果と各作品のダウンロード](https://kantoyamamoto.github.io/japanese-font-golf/)

## 提出方法

| 部門 | 提出先と作品紹介 |
| --- | --- |
| ドット可逆圧縮 | [`entries/lossless/`](entries/lossless/) |
| アウトライン可逆圧縮 | [`entries/outline/`](entries/outline/) |
| 自由設計 | [`entries/freestyle/`](entries/freestyle/) |

1. リポジトリをフォークし、参加する部門のフォルダに1 MiB以下の `.woff2` を1ファイルだけ追加します。
2. ほかのファイルは変更せず、このリポジトリの `main` にプルリクエストを送ります。管理者が差分を確認して計測を承認します。
3. [Actions](https://github.com/KantoYamamoto/japanese-font-golf/actions) で該当する実行を開き、**Summary** で結果を確認します。マージ後にリーダーボードと見本が更新されます。

## 書体の比較

表を選ぶとリーダーボードが開きます。最初は「朝6時、芝に光る露。」の見本画像を表示します。「この書体を読み込む」または「全書体を読み込む」を選ぶと、好きな文章を12・24・36・48・96・180pxで比較できます。「永」や「の」を180pxで表示すると、ドットと曲線の違いが分かります。

初期2作品の[詳細見本のHTML](https://raw.githubusercontent.com/KantoYamamoto/japanese-font-golf/main/index.html) を保存してブラウザで開くと、1文字ずつドットの違いを拡大表示できます。

- [そのまま12](entries/lossless/README.md) は、東雲の字形を保ち、4×2ドットの部品を文字間で共有します。
- [つめつめ12](entries/freestyle/README.md) は、部品を共有しやすいように漢字の角や線の端を調整します。

[ローカルでの計測と再生成](RULES.md#ローカルでの計測) ・ [東雲フォントの作者一覧](reference/AUTHORS.txt) ・ [東雲フォントのライセンス](reference/LICENSE.txt) ・ [BIZ UDゴシックのライセンス](reference/OFL.txt)
