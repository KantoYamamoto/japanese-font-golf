# 自由設計部門

## つめつめ12

自由設計部門の作品です。[そのまま12](../lossless/) と同じ4×2ドットの部品を使い、部品を共有しやすいように漢字の形を調整しました。

### 字形の調整方法

1. 漢字6,355字に含まれる部品の出現回数を数えます。
2. 角の1ドットを足すか取り除く、または4ドット以上続く直線の端を1ドット短くします。
3. 変更後の部品が元の部品の2倍以上の頻度で現れる場合に、出現回数の比が大きい順に変更を試します。

変更は1文字につき最大3ドットです。隣り合うドットや同じ部品を重ねて変更せず、他の文字と同じ形になる変更も除外します。かなや英数字は変更していません。

WOFF2は「そのまま12」より1,600 bytes小さくなりました。

[WOFF2（105,536 bytes）](Tsumetsume12.woff2) ・ [TTF](Tsumetsume12.ttf) ・ [字形の生成コード](design.py) ・ [計測結果](../../README.md#計測結果)

## こもれび12

[美咲ゴシック第2](https://littlelimit.net/misaki.htm) をもとにした、小ぶりなドット書体です。12×12ドットの枠の中央に8×8ドットの字面を置き、漢字とかなの多くを7×7ドットで描きます。半角英数字は、数字や小文字を見分けやすくするため、主に5×7ドットで描き直しました。

文字を縦1×8ドットの列に分けて、同じ模様の列を共有します。文字コードと字形の対応表も、最大64字ずつに区切って各区間で1から番号を振り直し、圧縮しやすくしました。

[WOFF2（45,572 bytes）](Komorebi12.woff2) ・ [生成コード](../../tools/build_komorebi.py) ・ [美咲フォントのライセンス](misaki-license.txt)

### 再生成

[計測環境](../../RULES.md#ローカルでの計測) を準備し、[美咲フォントのBDF版](https://littlelimit.net/arc/misaki/misaki_bdf_2021-05-05.zip) をリポジトリのルートに保存して実行します。

```sh
.venv/bin/python tools/build_komorebi.py misaki_bdf_2021-05-05.zip
.venv/bin/python tools/check.py freestyle entries/freestyle/Komorebi12.woff2
```

## すずね12

[こもれび12](#こもれび12)の小ぶりな漢字に、ひと回り大きいかなと東雲の半角英数字を合わせました。ファイルはこもれび12より216 bytes小さくなりました。

### 字形の選び方

[mnist-153のTrio](https://github.com/KantoYamamoto/mnist-153/blob/main/NOTES.ja.md#trio)で複数の候補をまとめて評価する考え方を、かなの縦横の調整に応用しました。美咲ゴシック第2と美咲明朝の7×7ドットのかなに、縦横1列ずつ加えます。列を追加する位置は各方向6通りで、2書体合わせて1字あたり最大72通りの候補ができます。

線のつながりを保つ候補から、東雲を8×8ドットに縮小したときの濃淡に近い形を選びます。「も・に・ら・る」は、曲線や結びを見分けやすいように個別に描き直しました。

書体全体で同じ縦列を共有し、最下段が空白の部品を先に集めます。番号の並べ方は、候補ごとにWOFF2全体の容量を比べて決めました。

[WOFF2（45,356 bytes）](Suzune12.woff2) ・ [生成コード](../../tools/build_suzune.py) ・ [美咲フォントのライセンス](misaki-license.txt) ・ [東雲フォントのライセンス](../../reference/LICENSE.txt)

### 再生成

[計測環境](../../RULES.md#ローカルでの計測) を準備し、[美咲フォントのBDF版](https://littlelimit.net/arc/misaki/misaki_bdf_2021-05-05.zip) をリポジトリのルートに保存して実行します。

```sh
.venv/bin/python tools/build_suzune.py misaki_bdf_2021-05-05.zip
.venv/bin/python tools/check.py freestyle entries/freestyle/Suzune12.woff2
```
