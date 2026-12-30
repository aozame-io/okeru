//! What one side asks of the other.
use proc_macro2::TokenStream as Tokens;
use quote::{format_ident, quote};
use syn::parse::{Parse, ParseStream};
use syn::{Attribute, Error, FnArg, Pat, Result, ReturnType, TraitItemFn};

use super::{IS_PAGE, Shape, camel, docs, is_result, shape, told};

pub(super) struct TraitItemFnWithVisibility {
    visibility: syn::Visibility,
    function: TraitItemFn,
}

impl Parse for TraitItemFnWithVisibility {
    fn parse(input: ParseStream<'_>) -> Result<Self> {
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

/// Who has the body of a function.
#[derive(Clone, Copy, PartialEq)]
pub(super) enum Whose {
    Page,
    Helper,
}

pub(super) fn asked(with: &TraitItemFnWithVisibility, whose: Whose) -> Result<Tokens> {
    let TraitItemFnWithVisibility {
        visibility,
        function,
    } = with;
    match whose {
        Whose::Helper if !IS_PAGE => {
            return Err(Error::new_spanned(
                &function.sig,
                "only the Rust of the page calls the helper this way. If this is it, give `okeru` features = [\"page\"] in its Cargo.toml",
            ));
        }
        Whose::Page if IS_PAGE => {
            return Err(Error::new_spanned(
                &function.sig,
                "only the helper asks the page. In the Rust of the page, `#[okeru::helper]` is a function of the helper, and \
                 `#[okeru::function]` one that the helper asks for",
            ));
        }
        Whose::Helper | Whose::Page => {}
    }
    if let Some(body) = &function.default {
        return Err(Error::new_spanned(
            body,
            "the other side has the body of this function. End it with `;` here",
        ));
    }
    if let Some(word) = &function.sig.asyncness {
        return Err(Error::new_spanned(
            word,
            "write it without `async`, whatever the function itself is",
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
                "write only what is inside the `Result`. The call gives a `Result` by itself, for the other side may be gone",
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
            FnArg::Typed(input) => {
                if let Pat::Ident(name) = &*input.pat {
                    name.ident.clone()
                } else {
                    format_ident!("value{at}")
                }
            }
            FnArg::Receiver(_) => format_ident!("value{at}"),
        })
        .collect();
    let rust = told::function("asked", &script, &function.sig);
    if IS_PAGE {
        let told = told::section(&rust);
        return Ok(quote! {
            #(#attrs)*
            #visibility async fn #name(#(#values: #types),*) -> okeru::Result<#gives> {
                okeru::__::ask(#script, &(#(#values,)*)).await
            }
            const _: () = { #told };
        });
    }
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
                    rust: #rust,
                    shape: |types| okeru::__::Shape {
                        takes: vec![#((#names, types.name::<#types>())),*],
                        gives: types.name::<#gives>(),
                    },
                }
            }
        };
    })
}
