# AI提案をレビューして適用する安全設計

Acorde ComposerのAI／OMR結果は、Scoreへ直接書き込みません。外部入力は未信頼データとして扱い、検証済みの`ScoreCommand` proposalに変換してからレビューします。

## 処理境界

1. provider設定のlicense、network policy、入力サイズ、redactionを確認する。
2. providerの応答をbounded JSONとして受け取る。
3. proposalのschema、操作数、index、payloadを検証する。
4. diffを表示し、accept / reject / correctを選べる状態にする。
5. accept時だけatomic command batchとしてScoreへ適用する。
6. timeout、異常終了、未承認providerではScoreを変更せずdiagnosticsを残す。

外部のAI／OMRプログラムを起動する機能は1.0.0で廃止しました。現在のアプリにあるのは組み込みのdemo提案と確認画面です。provider設定と応答を検証する処理は残っていますが、接続先のproviderはなく、`lib/`のテストだけで確認しています。

## 利用者が確認すること

- 提案対象の範囲が意図した選択範囲か
- 変更内容がdiffで説明されているか
- 未対応要素や低信頼結果が自動適用されていないか
- Reject後に元のScoreが変化していないか

今後AI providerを組み込む場合は、入力データの送信先、保存方針、license、ネットワーク同意を別途確認してください。
