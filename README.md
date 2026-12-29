# Japanese Font Golf

日本語6,974字を収録したWOFF2のファイルサイズを比較します。プルリクエストを送ると、GitHub Actionsが自動で計測します。

[**リーダーボードで好きな文章を試す**](https://kantoyamamoto.github.io/japanese-font-golf/) ・ [提出方法](#提出方法) ・ [ルール](RULES.md) ・ [計測履歴](https://github.com/KantoYamamoto/japanese-font-golf/actions)

## 計測結果

<!-- scores:start -->

### 可逆圧縮部門

圧縮率は、WOFF2のサイズを非圧縮の白黒ドットデータ（124,677 B）で割った値です。

| 順位 | 作品 | 書体見本 | WOFF2 | 圧縮率 |
| ---: | --- | --- | ---: | ---: |
| 1 | [`Sonomama12`](entries/lossless/Sonomama12.woff2) | [![朝6時、芝に光る露。](specimens/lossless/Sonomama12.svg)](https://kantoyamamoto.github.io/japanese-font-golf/) | 107,136 B | 85.93%（14.07%減） |

### 自由設計部門

元の書体は自由です。正答率は文脈を考慮しない参考値です。順位は付けず、作品名順に掲載します。

| 作品 | 書体見本 | WOFF2 | 単字認識の正答率（参考） |
| --- | --- | ---: | ---: |
| [`Komorebi12`](entries/freestyle/Komorebi12.woff2) | [![朝6時、芝に光る露。](specimens/freestyle/Komorebi12.svg)](https://kantoyamamoto.github.io/japanese-font-golf/) | 45,572 B | 40.34%（2,813 / 6,974字） |
| [`Tsumetsume12`](entries/freestyle/Tsumetsume12.woff2) | [![朝6時、芝に光る露。](specimens/freestyle/Tsumetsume12.svg)](https://kantoyamamoto.github.io/japanese-font-golf/) | 105,536 B | 85.25%（5,945 / 6,974字） |

<!-- scores:end -->

## 提出方法

1. リポジトリをフォークし、可逆圧縮は [`entries/lossless/`](entries/lossless/)、自由設計は [`entries/freestyle/`](entries/freestyle/) に `.woff2` を1ファイル追加します。
2. このリポジトリの `main` にプルリクエストを送ります。
3. [Actions](https://github.com/KantoYamamoto/japanese-font-golf/actions) で該当する実行を開き、**Summary** で結果を確認します。マージ後に上の表が自動で更新されます。

## 書体の比較

表の見本は各作品で「朝6時、芝に光る露。」を描画したものです。見本を選ぶとリーダーボードが開きます。入力した文章はすべての作品に反映され、12・24・36・48pxで比較できます。

初期2作品の[詳細見本のHTML](https://raw.githubusercontent.com/KantoYamamoto/japanese-font-golf/main/index.html) を保存してブラウザで開くと、1文字ずつドットの違いを拡大表示できます。

- [そのまま12](entries/lossless/README.md) は、東雲の字形を保ち、4×2ドットの部品を文字間で共有します。
- [つめつめ12](entries/freestyle/README.md) は、部品を共有しやすいように漢字の角や線の端を調整します。

[ローカルでの計測と再生成](RULES.md#ローカルでの計測) ・ [東雲フォントの作者一覧](reference/AUTHORS.txt) ・ [東雲フォントのライセンス](reference/LICENSE.txt)
