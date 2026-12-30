//! `#[okeru::function]`, `#[okeru::page]` and `#[okeru::value]`. All that they add stays inside the compiler.
use proc_macro::TokenStream;
use proc_macro2::TokenStream as Tokens;
use quote::{format_ident, quote};
use syn::punctuated::Punctuated;
use syn::{
    Attribute, Error, Expr, ExprLit, FnArg, Item, ItemFn, Lit, Meta, Pat, Result, ReturnType,
    Signature, Token, TraitItemFn, Type, parse_macro_input,
};

/// The page can call this function. Each call runs on a thread of its own, so it may take its time.
#[proc_macro_attribute]
pub fn function(options: TokenStream, item: TokenStream) -> TokenStream {
    let function = parse_macro_input!(item as ItemFn);
    none(options)
        .and_then(|()| called(&function))
        // The function itself stays, so that the compiler does not also complain that it is missing
        .unwrap_or_else(|error| {
            let error = error.to_compile_error();
            quote!(#function #error)
        })
        .into()
}

/// A function that the page has. It is written without a body, and gets the `Page` to ask as its first argument.
#[proc_macro_attribute]
pub fn page(options: TokenStream, item: TokenStream) -> TokenStream {
    let function = parse_macro_input!(item as TraitItemFnWithVisibility);
    none(options)
        .and_then(|()| asked(&function))
        .unwrap_or_else(|error| error.to_compile_error())
        .into()
}

/// A struct or an enum that functions take or give. In TypeScript its fields are written `likeThis`.
#[proc_macro_attribute]
pub fn value(options: TokenStream, item: TokenStream) -> TokenStream {
    let item = parse_macro_input!(item as Item);
    none(options)
        .and_then(|()| known(&item))
        .unwrap_or_else(|error| error.to_compile_error())
        .into()
}

fn none(options: TokenStream) -> Result<()> {
    let options = Tokens::from(options);
    if options.is_empty() {
        return Ok(());
    }
    Err(Error::new_spanned(options, "this takes no options"))
}

struct TraitItemFnWithVisibility {
    visibility: syn::Visibility,
    function: TraitItemFn,
}
impl syn::parse::Parse for TraitItemFnWithVisibility {
    fn parse(input: syn::parse::ParseStream) -> Result<Self> {
        let attrs = input.call(Attribute::parse_outer)?;
        let visibility = input.parse()?;
        let mut function: TraitItemFn = input.parse()?;
        function.attrs.splice(0..0, attrs);
        Ok(Self {
            visibility,
            function,
        })
    }
}

/// `resize_all` as TypeScript writes it.
fn camel(name: &str) -> String {
    let name = name.strip_prefix("r#").unwrap_or(name);
    let mut is_next = false;
    let mut all = String::new();
    for letter in name.chars() {
        if letter == '_' {
            is_next = !all.is_empty();
        } else if is_next {
            all.extend(letter.to_uppercase());
            is_next = false;
        } else {
            all.push(letter);
        }
    }
    all
}

fn docs(attrs: &[Attribute]) -> String {
    let line = |attr: &Attribute| match &attr.meta {
        Meta::NameValue(pair) if pair.path.is_ident("doc") => match &pair.value {
            Expr::Lit(ExprLit {
                lit: Lit::Str(text),
                ..
            }) => Some(text.value().trim().to_owned()),
            _ => None,
        },
        _ => None,
    };
    attrs.iter().filter_map(line).collect::<Vec<_>>().join("\n")
}

struct Shape {
    names: Vec<String>,
    types: Vec<Type>,
}
/// What both kinds of functions have to be like.
fn shape(signature: &Signature) -> Result<Shape> {
    let refuse = |what: &dyn quote::ToTokens, why: &str| Err(Error::new_spanned(what, why));
    if let Some(word) = &signature.asyncness {
        return refuse(
            word,
            "write it without `async`. Each call has a thread of its own, and may wait there",
        );
    }
    if !signature.generics.params.is_empty() {
        return refuse(
            &signature.generics,
            "the page cannot say which type it means. Write the function without generics",
        );
    }
    let mut shape = Shape {
        names: vec![],
        types: vec![],
    };
    for (at, input) in signature.inputs.iter().enumerate() {
        let FnArg::Typed(input) = input else {
            return refuse(input, "the page has no `self` to give");
        };
        if let Type::Reference(kind) = &*input.ty {
            return refuse(
                kind,
                "what comes from the other side belongs to the function. Take it without `&`, such as `String` instead of `&str`",
            );
        }
        shape.names.push(match &*input.pat {
            Pat::Ident(name) => camel(&name.ident.to_string()),
            _ => format!("value{}", at + 1),
        });
        shape.types.push((*input.ty).clone());
    }
    Ok(shape)
}

fn called(function: &ItemFn) -> Result<Tokens> {
    let Shape { names, types } = shape(&function.sig)?;
    let name = &function.sig.ident;
    let script = camel(&name.to_string());
    let docs = docs(&function.attrs);
    let values: Vec<_> = (0..types.len())
        .map(|at| format_ident!("value{at}"))
        .collect();
    let (gives, wrap) = match &function.sig.output {
        ReturnType::Default => (quote!(()), quote!(okeru::__::sure)),
        ReturnType::Type(_, kind) if is_result(kind) => (
            quote!(<#kind as okeru::__::Fallible>::Value),
            quote!(okeru::__::perhaps),
        ),
        ReturnType::Type(_, kind) => (quote!(#kind), quote!(okeru::__::sure)),
    };
    Ok(quote! {
        // What comes from the page belongs to the function, also where it only looks at it
        #[allow(clippy::needless_pass_by_value, reason = "it comes from the page")]
        #function
        const _: () = {
            okeru::__::inventory::submit! {
                okeru::__::Function {
                    name: #script,
                    docs: #docs,
                    run: |arguments| {
                        #(let #values = arguments.take::<#types>(#names)?;)*
                        arguments.end()?;
                        #wrap(#name(#(#values),*), arguments)
                    },
                    shape: |types| okeru::__::Shape {
                        takes: okeru::__::takes([#((#names, types.argument::<#types>())),*]),
                        gives: types.name::<#gives>(),
                    },
                }
            }
        };
    })
}

fn asked(with: &TraitItemFnWithVisibility) -> Result<Tokens> {
    let TraitItemFnWithVisibility {
        visibility,
        function,
    } = with;
    if let Some(body) = &function.default {
        return Err(Error::new_spanned(
            body,
            "the page has the body of this function. End it with `;` here",
        ));
    }
    let Shape { names, types } = shape(&function.sig)?;
    let name = &function.sig.ident;
    let script = camel(&name.to_string());
    let (attrs, docs) = (&function.attrs, docs(&function.attrs));
    let gives = match &function.sig.output {
        ReturnType::Default => quote!(()),
        ReturnType::Type(_, kind) if is_result(kind) => {
            return Err(Error::new_spanned(
                kind,
                "write only what the page gives. The call gives a `Result` by itself, for the page may be gone",
            ));
        }
        ReturnType::Type(_, kind) => quote!(#kind),
    };
    let values: Vec<_> = function
        .sig
        .inputs
        .iter()
        .enumerate()
        .map(|(at, input)| match input {
            FnArg::Typed(input) => match &*input.pat {
                Pat::Ident(name) => name.ident.clone(),
                _ => format_ident!("value{at}"),
            },
            FnArg::Receiver(_) => format_ident!("value{at}"),
        })
        .collect();
    Ok(quote! {
        #(#attrs)*
        #visibility fn #name(page: &okeru::Page, #(#values: #types),*) -> okeru::Result<#gives> {
            page.ask(#script, &(#(#values,)*))
        }
        const _: () = {
            okeru::__::inventory::submit! {
                okeru::__::Asked {
                    name: #script,
                    docs: #docs,
                    shape: |types| okeru::__::Shape {
                        takes: vec![#((#names, types.name::<#types>())),*],
                        gives: types.name::<#gives>(),
                    },
                }
            }
        };
    })
}

fn is_result(kind: &Type) -> bool {
    matches!(kind, Type::Path(kind) if kind.path.segments.last().is_some_and(|last| last.ident == "Result"))
}

fn known(item: &Item) -> Result<Tokens> {
    let attrs = match item {
        Item::Struct(item) => &item.attrs,
        Item::Enum(item) => &item.attrs,
        _ => {
            return Err(Error::new_spanned(item, "this is for a struct or an enum"));
        }
    };
    // Whoever writes names of their own means it
    let mut has_names = false;
    for attr in attrs.iter().filter(|attr| attr.path().is_ident("serde")) {
        let all = attr.parse_args_with(Punctuated::<Meta, Token![,]>::parse_terminated)?;
        has_names |= all.iter().any(|meta| meta.path().is_ident("rename_all"));
    }
    let names = (!has_names).then(|| {
        let fields =
            matches!(item, Item::Enum(_)).then(|| quote!(, rename_all_fields = "camelCase"));
        quote!(#[serde(rename_all = "camelCase" #fields)])
    });
    Ok(quote! {
        #[derive(okeru::__::serde::Serialize, okeru::__::serde::Deserialize, okeru::__::ts_rs::TS)]
        #[serde(crate = "okeru::__::serde")]
        #[ts(crate = "okeru::__::ts_rs")]
        #names
        #item
    })
}
