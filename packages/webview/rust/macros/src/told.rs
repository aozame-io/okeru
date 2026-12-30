//! How a function or a type is written, as a line of JSON. The helper tells its lines, and the Rust of the page has its own in the file, so
//! that the build can say where the two do not fit (`src/fits.ts`). Only the compiler knows more, and it sees one side at a time.
use std::iter;

use proc_macro2::{Literal, TokenStream as Tokens, TokenTree};
use quote::{ToTokens, quote};
use syn::visit_mut::VisitMut;
use syn::{
    Attribute, FnArg, GenericArgument, Item, PathArguments, ReturnType, Signature, Type, visit_mut,
};

fn text(from: &impl ToTokens) -> String {
    let mut all = String::new();
    write(from.to_token_stream(), &mut all);
    all
}

/// One space between all, whatever the version of the compiler would do.
fn write(tokens: Tokens, into: &mut String) {
    for one in tokens {
        if !into.is_empty() {
            into.push(' ');
        }
        if let TokenTree::Group(group) = &one {
            let (open, close) = match group.delimiter() {
                proc_macro2::Delimiter::Parenthesis => ("(", " )"),
                proc_macro2::Delimiter::Brace => ("{", " }"),
                proc_macro2::Delimiter::Bracket => ("[", " ]"),
                proc_macro2::Delimiter::None => ("", ""),
            };
            into.push_str(open);
            write(group.stream(), into);
            into.push_str(close);
        } else {
            into.push_str(&one.to_string());
        }
    }
}

/// `okeru::Bytes` is `Bytes`, and nobody has to write what only the compiler or a person reads in the same way.
struct Plain;

impl VisitMut for Plain {
    fn visit_path_mut(&mut self, path: &mut syn::Path) {
        if let Some(last) = path.segments.pop() {
            path.leading_colon = None;
            path.segments = iter::once(last.into_value()).collect();
        }
        visit_mut::visit_path_mut(self, path);
    }

    fn visit_attributes_mut(&mut self, all: &mut Vec<Attribute>) {
        all.retain(|one| one.path().is_ident("serde"));
    }

    fn visit_field_mut(&mut self, field: &mut syn::Field) {
        field.vis = syn::Visibility::Inherited;
        visit_mut::visit_field_mut(self, field);
    }
}

fn plain(kind: &Type) -> String {
    let mut kind = kind.clone();
    Plain.visit_type_mut(&mut kind);
    text(&kind)
}

/// What is in a `Result`, and anything else as it is.
fn given(output: &ReturnType) -> String {
    let ReturnType::Type(_, kind) = output else {
        return "( )".to_owned();
    };
    if crate::is_result(kind)
        && let Type::Path(path) = &**kind
        && let Some(last) = path.path.segments.last()
        && let PathArguments::AngleBracketed(all) = &last.arguments
        && let Some(GenericArgument::Type(first)) = all.args.first()
    {
        return plain(first);
    }
    plain(kind)
}

fn quoted(text: &str) -> String {
    let mut all = String::from('"');
    for letter in text.chars() {
        match letter {
            '"' | '\\' => all.extend(['\\', letter]),
            letter if letter < ' ' => all.push(' '),
            letter => all.push(letter),
        }
    }
    all.push('"');
    all
}

pub fn function(is: &str, name: &str, signature: &Signature) -> String {
    let takes: Vec<_> = signature
        .inputs
        .iter()
        .filter_map(|input| match input {
            FnArg::Typed(input) => Some(plain(&input.ty)),
            FnArg::Receiver(_) => None,
        })
        // The helper gives it to itself
        .filter(|kind| kind != "Page")
        .map(|kind| quoted(&kind))
        .collect();
    format!(
        "{{\"is\":\"{is}\",\"name\":{},\"takes\":[{}],\"gives\":{}}}",
        quoted(name),
        takes.join(","),
        quoted(&given(&signature.output)),
    )
}

#[expect(
    clippy::wildcard_enum_match_arm,
    reason = "`known` has refused the others"
)]
pub fn value(item: &Item) -> String {
    let mut item = item.clone();
    Plain.visit_item_mut(&mut item);
    let (name, text) = match &mut item {
        Item::Struct(item) => {
            item.vis = syn::Visibility::Inherited;
            (item.ident.to_string(), text(item))
        }
        Item::Enum(item) => {
            item.vis = syn::Visibility::Inherited;
            (item.ident.to_string(), text(item))
        }
        _ => return String::new(),
    };
    format!(
        "{{\"is\":\"value\",\"name\":{},\"text\":{}}}",
        quoted(&name),
        quoted(&text)
    )
}

/// Beside the code in a file for the page.
pub fn section(line: &str) -> Tokens {
    let line = format!("{line}\n");
    let (length, bytes) = (line.len(), Literal::byte_string(line.as_bytes()));
    quote! {
        // Nothing else that this may be checked for has such a place
        #[cfg(target_family = "wasm")]
        #[used]
        #[unsafe(link_section = "okeru")]
        static TOLD: [u8; #length] = *#bytes;
    }
}
