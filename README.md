# Japanese Font Golf

日本語6,974字を収録したWOFF2のファイルサイズを比較します。提出された作品は、実行の承認後にGitHub Actionsが自動で計測します。

[**リーダーボードで好きな文章を試す**](https://kantoyamamoto.github.io/japanese-font-golf/) ・ [提出方法](#提出方法) ・ [ルール](RULES.md) ・ [計測履歴](https://github.com/KantoYamamoto/japanese-font-golf/actions)

## 計測結果

### 可逆圧縮部門

圧縮率は、WOFF2のサイズを非圧縮の白黒ドットデータ（124,677 bytes）で割った値です。

[![可逆圧縮部門の順位、書体見本、ファイルサイズと圧縮率](https://kantoyamamoto.github.io/japanese-font-golf/lossless.svg)](https://kantoyamamoto.github.io/japanese-font-golf/#lossless)

### 自由設計部門

元の書体は自由です。正答率は文脈を考慮しない参考値です。順位は付けず、作品名順に掲載します。

[![自由設計部門の書体見本、ファイルサイズと単字認識の正答率](https://kantoyamamoto.github.io/japanese-font-golf/freestyle.svg)](https://kantoyamamoto.github.io/japanese-font-golf/#freestyle)

[最新の計測結果と各作品のダウンロード](https://kantoyamamoto.github.io/japanese-font-golf/)

## 提出方法

1. リポジトリをフォークし、可逆圧縮は [`entries/lossless/`](entries/lossless/)、自由設計は [`entries/freestyle/`](entries/freestyle/) に1 MiB以下の `.woff2` を1ファイルだけ追加します。
2. ほかのファイルは変更せず、このリポジトリの `main` にプルリクエストを送ります。管理者が差分を確認して計測を承認します。
3. [Actions](https://github.com/KantoYamamoto/japanese-font-golf/actions) で該当する実行を開き、**Summary** で結果を確認します。マージ後に上の表が自動で更新されます。

## 書体の比較

表を選ぶとリーダーボードが開きます。最初は「朝6時、芝に光る露。」の見本画像を表示します。「この書体を読み込む」または「全書体を読み込む」を選ぶと、好きな文章を12・24・36・48pxで比較できます。

初期2作品の[詳細見本のHTML](https://raw.githubusercontent.com/KantoYamamoto/japanese-font-golf/main/index.html) を保存してブラウザで開くと、1文字ずつドットの違いを拡大表示できます。

- [そのまま12](entries/lossless/README.md) は、東雲の字形を保ち、4×2ドットの部品を文字間で共有します。
- [つめつめ12](entries/freestyle/README.md) は、部品を共有しやすいように漢字の角や線の端を調整します。

各作品の圧縮方法と生成コードは、[可逆圧縮部門](entries/lossless/)と[自由設計部門](entries/freestyle/)の作品紹介に掲載しています。

[ローカルでの計測と再生成](RULES.md#ローカルでの計測) ・ [東雲フォントの作者一覧](reference/AUTHORS.txt) ・ [東雲フォントのライセンス](reference/LICENSE.txt)
