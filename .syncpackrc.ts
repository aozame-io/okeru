/**
 * 依存の指定が揃っているかを見る（`mise run lint:deps`）。決まりは @aozame/dev-tools（版は直指定、
 * dependencies は `^`、peerDependencies は範囲）。上げるのは Dependabot の週 1 の PR（.github/dependabot.yml。小さい更新は自動でマージされる）。
 */
export { default } from '@aozame/dev-tools/syncpack';
