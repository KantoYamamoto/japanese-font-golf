# 組み込み可逆圧縮部門

Unicodeで指定した1字を、作業RAM 4 KiB以内で復元します。東雲12ドットの6,974字を対象に、復元コードとデータを合わせたFlashの容量を競います。

[リーダーボード](https://kantoyamamoto.github.io/japanese-font-golf/#embedded) ・ [提出仕様](../../RULES.md#組み込み可逆圧縮部門)

## 1字だけ復元する

[計測環境](../../RULES.md#ローカルでの計測)を準備し、リポジトリのルートで実行します。末尾の「月」は好きな1文字に変えられます。

```sh
.venv/bin/python tools/embedded.py entries/embedded/Koyomi12.bin 月
```

提出ファイルから1字分のドット絵を復元し、送り幅と実行命令数を表示します。このコマンドは正解の画像を読み込みません。全字を照合して採点するには次のコマンドを使います。

```sh
.venv/bin/python tools/check.py embedded entries/embedded/Koyomi12.bin
```

## Koyomi12（こよみ12）

Flashは **92.571 KB** です。Unicode対応表と索引で1字分の位置を求め、その字の画素だけを復元します。圧縮には周囲の画素から次の画素を予測する二値算術符号を使います。

[容量の内訳と再生成方法](../../tools/koyomi12/) ・ [復元関数](../../tools/koyomi12/decode.c)

BINは採点用のメモリ配置に合わせた関数とデータです。起動処理を含まないため、マイコンのファームウェアとしてそのまま書き込むことはできません。
