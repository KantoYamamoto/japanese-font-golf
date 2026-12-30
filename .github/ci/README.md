# 採点環境の管理

フォークの PR では、実行を承認する前に「Files changed」で変更全体を確認します。特に `.github/workflows/` の変更に注意してください。提出は[部門に対応したファイル](../../README.md#提出方法)の追加1件に限ります。組み込み部門では、指定の1字だけを復元する手順も PR の説明で確認します。採点コードやルールの変更は管理者が内容を確認し、このリポジトリ内のブランチから保守用 PR を作ります。保護ルールの必須チェック名「WOFF2 を自動計測」は全部門共通です。

## CI と同じ環境で計測する

Linux x86-64 と Docker を使います。信頼済みのリポジトリのルートで以下を実行します。イメージの構築時にはパッケージの取得にネットワークを使います。計測時にはネットワークとリポジトリへの書き込みを禁止します。

```sh
docker build -t font-golf -f .github/ci/Dockerfile .
export RUNNER_TEMP="$(mktemp -d)"
export GITHUB_STEP_SUMMARY="$RUNNER_TEMP/summary.md"
bash .github/ci/score.sh
cat "$GITHUB_STEP_SUMMARY"
```

独自形式は採点ワーカー内でホスト機能を提供せずに復元し、通常のアウトライン検証に通します。[実行上限と入出力](../../RULES.md#独自形式の提出方法)を参照してください。

公開用の HTML と部門別の SVG は `$RUNNER_TEMP/leaderboard/` に生成されます。実際の公開は main の計測が成功したときだけです。

組み込み部門ではイメージ構築時に採点側の [Thumbシミュレータ](../../tools/thumb.c) をコンパイルします。提出されたBINはシミュレータが標準入力から読み込みます。採点ホストや公開ページで直接実行しません。

## 依存関係を更新する

1. ルートの `requirements.txt` を変更したら、`python3 .github/ci/lock.py` で Linux 用のハッシュを更新します。Dependabot が作った PR でも同じ手順で変更差分と配布元を確認し、`requirements.lock` を一緒にコミットします。
2. Pillow は CI でソースからビルドし、指定した FreeType を静的リンクします。FreeType の更新時は Dockerfile の URL、配布元の SHA-256、読み込み確認用のバージョンを更新します。ビルド用 Python パッケージの版とハッシュは `build-requirements.txt` にあります。
3. 既存作品の計測結果と見本を更新前と比較します。フォントの描画に影響する変更は、競技の結果に影響しないことを確認してから取り込みます。
