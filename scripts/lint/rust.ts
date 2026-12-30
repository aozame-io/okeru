/**
 * Rust の lint（clippy と rustc）の決まり。@aozame/dev-tools がいつも見るもの（警告・`clippy::pedantic`・`unsafe` の説明・
 * 理由の無い例外の禁止）に足す分で、dev-tools.config.ts と scripts/clippy.ts が読む。数や例外の設定は、根の clippy.toml。
 *
 * 足すときも外すときも、1 行の理由を書く。コードの側で外すのは `#[expect(clippy::…, reason = "…")]` だけ
 * （`#[allow]` と、理由の無いものは落ちる。要らなくなった `#[expect]` も落ちる）。
 *
 * わざと入れていないもの:
 * - ループの禁止（TypeScript にはある）。`for_each` に書き替えると `?` や `break` が使えず、clippy も逆に `for` を勧める
 * - `let_underscore_must_use`。`let _ = …` は「失敗しても続ける」と読める形で、書かずに捨てたものは rustc が落とす
 * - `arithmetic_side_effects`・`as_conversions`。数が欠ける変換は pedantic が見ている。残りは、ほとんどが OS の関数に渡すポインター
 * - `shadow_*`。前の値を使い終えて同じ名前にするのは、Rust のふつうの書き方
 * - `multiple_unsafe_ops_per_block`。1 つの理由で安全な続きの呼び出しに、同じ説明を何度も書くことになる
 * - `infinite_loop`・`missing_const_for_fn`。終わらない `loop` はスレッドの中だけで、`const` は OS ごとの空の関数にだけ当たった
 * - `inline_trait_bounds`・`impl_trait_in_params`。片方に寄せると、もう片方でしか書けないもの（呼ぶ側が型を選ぶなど）が残る
 * - `option_if_let_else`。`map_or_else` は、2 つの枝が長いと `match` より読みにくい
 * - `iter_over_hash_type`・`needless_collect`・`trivial_casts`・`empty_enum_variants_with_brackets` など。今のコードに当てたら、
 *   誤りは 1 つも無く、わざとそう書いた所だけが当たった（全部に同じ合図を送る・スレッドを全部始めてから待つ・JSON の形を決める `{}`）
 */
export const LINTS = [
  // ---- 落ちない（窓が落ちると、開いているページも保存前の入力も消える） ----
  // `unwrap`・`expect` を禁止。`?`・`let … else`・`unwrap_or…` で、無いときにどうするかを決める（試験の中では使える）
  'clippy::unwrap_used',
  'clippy::expect_used',
  'clippy::get_unwrap',
  // `?` で返せる関数の中で `unwrap` しない
  'clippy::unwrap_in_result',
  // 自分から落ちる書き方と、書きかけの印を禁止
  'clippy::panic',
  'clippy::panic_in_result_fn',
  'clippy::unreachable',
  'clippy::todo',
  'clippy::unimplemented',
  // `a[i]`・`a[i..]` は、外れると落ちる。`get`・`split_at_checked`・`strip_prefix` などで書く
  'clippy::indexing_slicing',
  'clippy::missing_asserts_for_indexing',
  // 文字列を番地で切ると、文字の途中で落ちる
  'clippy::string_slice',
  // 後片付けをせずに終わらない（`main` から戻る）
  'clippy::exit',
  // 片付けが要るものを、忘れたことにしない（ずっと持つなら、理由を書く）
  'clippy::mem_forget',

  // ---- 取りこぼさない ----
  // enum の `match` で `_` を使わない。種類を足したとき、黙って `_` に入らず、どの `match` も決め直させる
  'clippy::wildcard_enum_match_arm',
  // `.ok();` で失敗を捨てない。捨てるなら `let _ = …` と書く
  'clippy::unused_result_ok',
  // `if let` や `match` の条件で取ったロックは、終わりまで外れない（固まる元）。先に変数に受ける
  'clippy::significant_drop_in_scrutinee',
  // 足すだけで、読まれない入れ物
  'clippy::collection_is_never_read',
  // 左右の書き間違いらしい式
  'clippy::suspicious_operation_groupings',
  // 片付けの中身が空の `Drop`
  'clippy::empty_drop',
  // 絶対のパスを `push` して、前の分が消える
  'clippy::path_buf_push_overwrite',
  // `debug_assert!` の中で値を変えない（配る版では動かない）
  'clippy::debug_assert_with_mut_call',
  // 長さ 0 の入れ物に読み込んで、何も読めない
  'clippy::read_zero_byte_vec',
  // `contains` のあとに `insert`（`insert` の答えで足りる）
  'clippy::set_contains_or_insert',
  // `{name}` と書いたのに、`format!` でない文字列
  'clippy::literal_string_with_formatting_args',
  // 大きすぎるものをスタックに置かない（別のスレッドでは落ちる）
  'clippy::large_stack_frames',

  // ---- デバッグの残り ----
  'clippy::dbg_macro',
  // `println!` を禁止。端末に出すのは `eprintln!`（ログにも入る）。標準出力は、ヘルパーが画面と話すのに使う
  'clippy::print_stdout',
  // 理由を書かない `assert!(x.is_ok())` は、落ちても何の失敗か分からない
  'clippy::assertions_on_result_states',

  // ---- 型と、公開するもの ----
  // 使う人のヘルパーに入るクレート（packages/webview/rust）の公開の名前には、説明と `Debug` を付ける
  'missing_docs',
  'missing_debug_implementations',
  // `PartialEq` だけの型。`Eq` も付けられるなら付ける
  'clippy::derive_partial_eq_without_eq',
  // 書き替えないのに `&mut` を求めない
  'clippy::needless_pass_by_ref_mut',
  // 関数のポインターを数にしない
  'clippy::fn_to_numeric_cast_any',
  // `as _` で、何になるかを隠さない
  'clippy::as_underscore',
  'clippy::as_pointer_underscore',
  // 数 1 つや真偽 1 つに `Mutex` を使わない（Atomic で足りる）
  'clippy::mutex_atomic',
  'clippy::mutex_integer',
  // 自分だけの `Rc<Mutex<…>>`
  'clippy::rc_mutex',
  // `Error` を実装しない型に `Error` と名付けない
  'clippy::error_impl_error',

  // ---- むだなもの ----
  'clippy::redundant_clone',
  // 使わないかもしれない値を、先に作らない（`unwrap_or(f())` は `unwrap_or_else(f)`）
  'clippy::or_fun_call',
  'clippy::unused_peekable',
  'clippy::unused_rounding',
  'clippy::useless_let_if_seq',
  'clippy::branches_sharing_code',
  'clippy::unnecessary_struct_initialization',
  'clippy::trait_duplication_in_bounds',
  'clippy::type_repetition_in_bounds',
  'clippy::redundant_type_annotations',
  // ファイルを開いて全部読むだけなら `fs::read`・`fs::read_to_string`
  'clippy::verbose_file_reads',
  'trivial_numeric_casts',
  'unused_qualifications',
  'unused_lifetimes',
  'unused_import_braces',
  'unused_macro_rules',
  'redundant_imports',
  'redundant_lifetimes',

  // ---- 書き方をそろえる ----
  // 自分の型は `Self` と書く
  'clippy::use_self',
  // 型の寿命を省いたことを隠さない（`Formatter<'_>`）
  'elided_lifetimes_in_paths',
  // `x.to_string()` でなく `x.to_owned()`（文字列から文字列を作るとき）
  'clippy::str_to_string',
  'clippy::string_add',
  'clippy::string_lit_as_bytes',
  'clippy::string_lit_chars_any',
  // `return Err(…)` を `Err(…)?` と書かない
  'clippy::try_err',
  // `if x == A` で済むものを `if let` と書かない
  'clippy::equatable_if_let',
  'clippy::while_float',
  // `a << b + c` のように、順番を覚えていないと読めない式には括弧を付ける
  'clippy::precedence_bits',
  'clippy::mixed_read_write_in_expression',
  // 要らない `r#"…"#`
  'clippy::needless_raw_strings',
  'clippy::nonstandard_macro_braces',
  // `unsafe { f() };` のように、`;` はブロックの外に置く
  'clippy::semicolon_outside_block',
  // `// SAFETY:` は `unsafe` を使う所だけ。`unsafe fn` を呼ぶ人への約束は、説明の `# Safety` に書く
  'clippy::unnecessary_safety_comment',
  // モジュールの元は `a/mod.rs` でなく `a.rs`
  'clippy::mod_module_files',
  // 試験は `#[cfg(test)]` のモジュールの中に置く
  'clippy::tests_outside_test_module',
  // 名前は ASCII で書く（見分けのつかない別の文字を防ぐ）
  'non_ascii_idents',
  'meta_variable_misuse',

  // ---- 書き方が 2 つあるものを、1 つに寄せる（clippy に無い分は scripts/lint/rust/rules の ast-grep） ----
  // 3 つ以上つながる `std::sync::atomic::AtomicU8` は、頭で `use` して短く書く
  'clippy::absolute_paths',
  // メソッドのためだけに入れるトレイトは `use std::io::Read as _`（名前を使わないことが分かる）
  'clippy::unused_trait_names',
  // `Arc` と `Rc` は `Arc::clone(&a)`。中身を写すのか、指すものを増やすのかが見て分かる
  'clippy::clone_on_ref_ptr',
  // ファイルの頭は `mod`・`use` の順（順は clippy.toml）
  'clippy::arbitrary_source_item_ordering',
  // clippy.toml の一覧にある関数を使わない（代わりに何を使うかも、そこに書く）
  'clippy::disallowed_methods',
  // トレイトの関数の引数は、元と同じ名前にする
  'clippy::renamed_function_params',
  // `pub(in super)` でなく `pub(super)`
  'clippy::pub_without_shorthand',
  // `1u8` でなく `1_u8`
  'clippy::unseparated_literal_suffix',
  // 使わない中身は `a: _` と並べず `..`
  'clippy::unneeded_field_pattern',
  // 条件つきの `Some` は `then`・`then_some`
  'clippy::if_then_some_else_none',
  // `&*a[..]` のような切り方
  'clippy::deref_by_slicing',
  // `match` の中の `ref a` でなく `&a`
  'clippy::ref_patterns',
  // `find(…).is_some()` は `any(…)`
  'clippy::search_is_some',
  // 1 つだけ・空のものを `[a].into_iter()` で作らず `iter::once`・`iter::empty`
  'clippy::iter_on_single_items',
  'clippy::iter_on_empty_collections',
  // 全部取り出すなら `drain(..)` でなく `into_iter()`、`clear()`
  'clippy::iter_with_drain',
  'clippy::clear_with_drain',
  // パスは `PathBuf::from(a)` に `push` せず `a.join(b)`
  'clippy::pathbuf_init_then_push',
  'clippy::single_option_map',
  'clippy::unnecessary_self_imports',
  'clippy::unnecessary_rest_pattern',
  'clippy::rest_pat_in_fully_bound_structs',
  // 試験の名前に `test_` を付けない
  'clippy::redundant_test_prefix',
  'clippy::doc_link_code',

  // ---- 新しい書き方 ----
  // `|| async {}` でなく `async || {}`
  'closure_returning_async_block',
  // `&mut a as *mut _` や `addr_of!` でなく `&raw mut a`
  'raw_borrows_via_references',
  // これから使えなくなると決まったもの
  'deprecated_in_future',
  // 要らない寿命と、書かなくても分かる条件
  'single_use_lifetimes',
  'explicit_outlives_requirements',

  // ---- 間違えやすいもの ----
  // `-1.abs()` は `-(1.abs())`
  'ambiguous_negative_literals',
  // 0 を確かめたあとは `NonZero` で受ける
  'clippy::non_zero_suggestions',
  // `^` を何乗のつもりで書かない
  'clippy::suspicious_xor_used_as_pow',
  // 入らない桁の小数
  'clippy::lossy_float_literal',
  'clippy::imprecise_flops',
  // 読むだけのポインターを、書けるものに変えない
  'clippy::as_ptr_cast_mut',
  'clippy::needless_type_cast',
  // 落ちることがある `From`（`TryFrom` にする）
  'clippy::fallible_impl_from',
  // `Any` にするとき、入れ物のほうを渡してしまう
  'clippy::coerce_container_to_any',
  // 並びの決まらない型どうしの `transmute` と、起こりえない値への参照
  'clippy::transmute_undefined_repr',
  'clippy::uninhabited_references',
  'clippy::trailing_empty_array',
  'clippy::volatile_composites',
  // 配ったアプリのログに、番地を出さない
  'clippy::pointer_format',
  // 安全な関数に `# Safety` を書かない
  'clippy::unnecessary_safety_doc',

  // ---- Cargo.toml ----
  // 版を `*` にしない。機能の名前に `no-`・`with-` を付けない
  'clippy::wildcard_dependencies',
  'clippy::negative_feature_names',
  'clippy::redundant_feature_names',
  'macro_use_extern_crate',
  'unit_bindings',
];
